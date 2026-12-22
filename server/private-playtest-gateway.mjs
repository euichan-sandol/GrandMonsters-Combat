import { createServer, request } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const MATCH = /^\/matchmake\/(?:joinOrCreate\/(?:village|field|raid)|reconnect\/[\w-]{1,64})$/;
const SOCKET = /^\/[\w-]{1,64}\/[\w-]{1,64}$/;
const ASSET = /^\/assets\/(?:[\w-]+\/)*[\w.-]+$/;
const MIME = {
  ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2",
  ".ico": "image/x-icon", ".jpg": "image/jpeg", ".ogg": "audio/ogg"
};
const COOKIE = "gm_invite";
const SESSION_MS = 2 * 60 * 60 * 1000;
const LOGIN_HTML = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>비공개 게임 초대</title><style>body{background:#172033;color:#fff;font:18px system-ui;max-width:28rem;margin:15vh auto;padding:1rem}input,button{font:inherit;padding:.7rem;width:100%;margin:.4rem 0}button{background:#f4d35e}</style><h1>비공개 게임 초대</h1><p>초대받은 암호를 입력하세요. 최대 4명까지 접속할 수 있습니다.</p><form id="form"><input id="code" type="password" required autocomplete="off" aria-label="초대 암호"><button>입장</button></form><p id="message" role="status"></p><script>document.getElementById('form').onsubmit=async e=>{e.preventDefault();const code=document.getElementById('code').value;document.getElementById('code').value='';const res=await fetch('/invite',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});if(res.ok)location.replace('/');else document.getElementById('message').textContent=res.status===403?'초대 인원이 가득 찼습니다.':'암호를 확인하세요.'}</script></html>`;

function minuteLimit(max, now) {
  let start = now();
  let count = 0;
  return () => {
    const time = now();
    if (time - start >= 60_000) {
      start = time;
      count = 0;
    }
    if (count >= max) return false;
    count++;
    return true;
  };
}

function reply(res, status, headers) {
  res.writeHead(status, headers);
  res.end();
}

// The default stays at four invited sessions; the operator can raise it (GM_PRIVATE_MAX_TESTERS) up to the village size of ten.
export const MAX_TESTERS_LIMIT = 10;

export async function createPrivatePlaytestGateway({ origin, upstreamPort, dist, passcode, maxTesters = 4, shortPasscode = false, now = Date.now, listener = createServer({ requestTimeout: 10_000 }) }) {
  const address = new URL(origin);
  // Normal mode needs a 16-128 character passcode. `shortPasscode` is an explicit opt-in for a four-digit trial code; it comes with a
  // stricter failure lockout (below) because only 10,000 codes exist.
  const passcodeOk = typeof passcode === "string" && (shortPasscode ? /^\d{4}$/.test(passcode) : passcode.length >= 16 && passcode.length <= 128);
  if (!passcodeOk || !Number.isInteger(maxTesters) || maxTesters < 1 || maxTesters > MAX_TESTERS_LIMIT) {
    throw new Error((shortPasscode ? "A four-digit passcode" : "A 16-128 character passcode") + " and 1-" + MAX_TESTERS_LIMIT + " testers are required");
  }
  const expected = createHash("sha256").update(passcode).digest();
  const sessions = new Map();
  const loginAllowed = minuteLimit(12, now);
  // Wrong guesses are counted across everyone (the proxy hides client IPs). Too many in ten minutes locks sign-in for fifteen minutes;
  // people who are already signed in are not affected.
  const FAIL_LIMIT = shortPasscode ? 15 : 60;
  let fails = [], lockedUntil = 0;
  const locked = () => now() < lockedUntil;
  const recordFail = () => { const t = now(); fails = fails.filter(x => t - x < 600_000); fails.push(t); if (fails.length >= FAIL_LIMIT) { lockedUntil = t + 900_000; fails = []; } };
  function authorized(req) {
    for (const [id, expiry] of sessions) if (expiry <= now()) sessions.delete(id);
    const id = /(?:^|;\s*)gm_invite=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];
    return id && sessions.has(id);
  }
  const html = (await readFile(resolve(dist, "index.html"), "utf8"))
    .replace("<head>", '<head><meta name="gm-private-mode" content="1">');
  if (!html.includes('name="gm-private-mode"')) throw new Error("Private index is missing its mode marker");

  // A shared trial budget works behind the proxy without trusting client IP headers.
  const matchAllowed = minuteLimit(60, now);
  const createAllowed = minuteLimit(15, now);
  const upgradeAllowed = minuteLimit(90, now);
  const sockets = new Set();

  const gateway = listener;
  gateway.on("request", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    if (req.headers.host !== address.host) return reply(res, 421);
    const [path, query] = (req.url ?? "").split("?", 2);
    if (query !== undefined) return reply(res, 404);

    if (req.method === "POST" && path === "/invite") {
      if (req.headers.origin !== address.origin) return reply(res, 403);
      if (locked()) return reply(res, 429, { "Retry-After": "900" });
      if (!loginAllowed()) return reply(res, 429, { "Retry-After": "60" });
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "") ||
          req.headers["transfer-encoding"] || !/^\d+$/.test(req.headers["content-length"] ?? "") ||
          Number(req.headers["content-length"]) > 256) return reply(res, 400);
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const candidate = JSON.parse(Buffer.concat(chunks)).code;
        const digest = createHash("sha256").update(typeof candidate === "string" ? candidate : "").digest();
        if (!timingSafeEqual(digest, expected)) { recordFail(); return reply(res, 401); }
        fails = [];
        if (authorized(req)) return reply(res, 204);
        if (sessions.size >= maxTesters) return reply(res, 403);
        const id = randomBytes(32).toString("base64url");
        sessions.set(id, now() + SESSION_MS);
        return reply(res, 204, { "Set-Cookie": `${COOKIE}=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200${address.protocol === "https:" ? "; Secure" : ""}` });
      } catch {
        return reply(res, 400);
      }
    }

    if (req.method === "GET" && (path === "/" || path === "/index.html") && !authorized(req)) {
      res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(LOGIN_HTML);
    }
    if ((MATCH.test(path) || ASSET.test(path) || path === "/" || path === "/index.html") && !authorized(req))
      return reply(res, 401);

    if (req.method === "POST" && MATCH.test(path)) {
      if (req.headers.origin !== address.origin) return reply(res, 403);
      if (!matchAllowed()) return reply(res, 429, { "Retry-After": "60" });
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "") ||
          req.headers["transfer-encoding"] || !/^\d+$/.test(req.headers["content-length"] ?? "")) {
        return reply(res, 400);
      }
      if (Number(req.headers["content-length"]) > 4096) return reply(res, 413);
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        const options = JSON.parse(body);
        if (!options || typeof options !== "object" || Array.isArray(options)) return reply(res, 400);
        if (path === "/matchmake/joinOrCreate/village" && options.token === undefined && !createAllowed()) {
          return reply(res, 429, { "Retry-After": "60" });
        }
        const proxy = request({
          host: "127.0.0.1", port: upstreamPort, path, method: "POST",
          headers: { "Content-Type": "application/json", "Content-Length": body.length },
          timeout: 5000
        }, async upstream => {
          res.writeHead(upstream.statusCode, { "Content-Type": "application/json" });
          await pipeline(upstream, res).catch(() => res.destroy());
        });
        proxy.on("timeout", () => proxy.destroy());
        proxy.on("error", () => { if (!res.headersSent) reply(res, 502); else res.destroy(); });
        res.on("close", () => { if (!res.writableFinished) proxy.destroy(); });
        proxy.end(body);
      } catch {
        if (!res.headersSent) reply(res, 400);
      }
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 404);
    if (path === "/" || path === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(req.method === "HEAD" ? undefined : html);
    }
    const type = MIME[extname(path)];
    if (!ASSET.test(path) || !type || path.split("/").some(part => part.startsWith("."))) return reply(res, 404);
    let data;
    try {
      data = await readFile(resolve(dist, "." + path));
    } catch {
      return reply(res, 404);
    }
    res.writeHead(200, { "Content-Type": type });
    res.end(req.method === "HEAD" ? undefined : data);
  });

  gateway.on("connection", socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  gateway.on("upgrade", (req, socket, head) => {
    const reject = (code, reason) => socket.end(
      "HTTP/1.1 " + code + " " + reason + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
    );
    if (req.headers.host !== address.host || req.headers.origin !== address.origin) return reject(403, "Forbidden");
    const [path, query = ""] = (req.url ?? "").split("?", 2);
    const params = new URLSearchParams(query);
    if (!SOCKET.test(path) || !/^[\w-]{1,128}$/.test(params.get("sessionId") ?? "") ||
        [...params].some(([key, value]) => !["sessionId", "reconnectionToken"].includes(key) ||
          params.getAll(key).length !== 1 || !/^[\w-]{1,128}$/.test(value))) {
      return reject(404, "Not Found");
    }
    if (!authorized(req)) return reject(401, "Unauthorized");
    if (!upgradeAllowed()) return reject(429, "Too Many Requests");

    const proxy = request({
      host: "127.0.0.1", port: upstreamPort, path: path + "?" + params.toString(),
      timeout: 5000,
      headers: {
        Connection: "Upgrade", Upgrade: "websocket",
        "Sec-WebSocket-Key": req.headers["sec-websocket-key"] ?? "",
        "Sec-WebSocket-Version": req.headers["sec-websocket-version"] ?? ""
      }
    });
    socket.on("error", () => proxy.destroy());
    socket.on("close", () => proxy.destroy());
    proxy.on("timeout", () => proxy.destroy());
    proxy.on("error", () => socket.destroy());
    proxy.on("response", upstream => { upstream.resume(); reject(502, "Bad Gateway"); });
    proxy.on("upgrade", (upstream, peer, upstreamHead) => {
      peer.setTimeout(0);
      peer.on("error", () => socket.destroy());
      peer.on("close", () => socket.destroy());
      socket.on("close", () => peer.destroy());
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
        upstream.headers["sec-websocket-accept"] + "\r\n\r\n");
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) peer.write(head);
      socket.pipe(peer).pipe(socket);
    });
    proxy.end();
  });
  return {
    server: gateway,
    close() {
      return new Promise((done, fail) => {
        gateway.close(error => error ? fail(error) : done());
        for (const socket of sockets) socket.destroy();
        sessions.clear();
      });
    }
  };
}
