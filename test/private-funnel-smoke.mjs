import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request } from "node:https";
import { isIPv4 } from "node:net";
import { chromium } from "playwright";

const origin = new URL(process.env.GM_PRIVATE_ORIGIN ?? "");
const relay = process.env.GM_FUNNEL_PUBLIC_IP;
const passcode = process.env.GM_PRIVATE_PASSCODE;
if (origin.protocol !== "https:" || !origin.hostname.endsWith(".ts.net") ||
    !isIPv4(relay ?? "") || !passcode) throw new Error("External probe settings missing");
const lookup = (_host, options, callback) => options.all
  ? callback(null, [{ address: relay, family: 4 }])
  : callback(null, relay, 4);

function probe(path, { method = "GET", body, cookie, upgrade = false } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const headers = { Origin: origin.origin };
    if (cookie) headers.Cookie = cookie;
    if (data) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = data.length; }
    if (upgrade) Object.assign(headers, {
      Connection: "Upgrade", Upgrade: "websocket",
      "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64")
    });
    const req = request(new URL(path, origin), {
      lookup, method, headers, timeout: 8000, agent: false
    }, res => {
      const result = { status: res.statusCode, cookie: res.headers["set-cookie"]?.[0]?.split(";")[0],
        publicRelay: res.socket.remoteAddress === relay };
      res.resume();
      res.once("end", () => resolve(result));
    });
    req.once("upgrade", (_response, socket) => { socket.destroy(); reject(new Error("unexpected upgrade")); });
    req.once("error", reject);
    req.once("timeout", () => req.destroy(new Error("public relay timeout")));
    req.end(data);
  });
}

if (process.argv.includes("--closed")) {
  const root = await probe("/").catch(() => null);
  const websocket = await probe("/trial/room?sessionId=fixture", { upgrade: true }).catch(() => null);
  assert.ok(!root || root.status >= 400);
  assert.ok(!websocket || websocket.status >= 400);
  console.log(JSON.stringify({ httpClosed: true, websocketClosed: true }));
} else {
  const first = await probe("/");
  assert.equal(first.status, 401);
  assert.equal(first.publicRelay, true);
  const unauthorizedWs = await probe("/trial/room?sessionId=fixture", { upgrade: true });
  assert.equal(unauthorizedWs.status, 401);
  for (const path of ["/admin_debug", "/admin", "/debug", "/monitor", "/__healthcheck", "/?debug=1"]) {
    assert.equal((await probe(path)).status, 404, path);
  }
  assert.equal((await probe("/invite", { method: "POST", body: { code: "wrong" } })).status, 401);
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
    args: ["--no-proxy-server", "--host-resolver-rules=MAP " + origin.hostname + " " + relay]
  });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const webSockets = [];
    const httpUrls = [];
    const logs = [];
    page.on("websocket", socket => webSockets.push(new URL(socket.url())));
    page.on("request", req => httpUrls.push(req.url()));
    page.on("console", msg => logs.push(msg.text()));
    const loginPage = await page.goto(origin.href);
    assert.equal(loginPage.status(), 401);
    await page.locator("#code").fill(passcode);
    await page.getByRole("button", { name: "입장" }).click();
    await page.getByText("닉네임을 정하고 입장하세요.", { exact: true }).waitFor();
    await page.locator("#nickname").fill("PrivateFunnel");
    await page.locator("#species").selectOption("2");
    await page.locator("#join").click();
    await page.locator("#join").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => typeof window.__GM_DEBUG__), "undefined");
    assert.ok(webSockets.length && webSockets.every(url => url.protocol === "wss:" && url.host === origin.host));
    const token = await page.evaluate(() => {
      for (const value of Object.values(localStorage)) {
        try { const item = JSON.parse(value)?.list?.find(x => x.name === "PrivateFunnel"); if (item) return item.token; }
        catch {}
      }
      return null;
    });
    assert.ok(token);
    assert.ok(httpUrls.every(url => !url.includes(token)));
    assert.ok(webSockets.every(url => !url.href.includes(token)));
    assert.ok(logs.every(line => !line.includes(token)));
    const sessionCookie = (await context.cookies(origin.href)).find(x => x.name === "gm_invite");
    assert.ok(sessionCookie?.httpOnly && sessionCookie.secure && sessionCookie.sameSite === "Strict");
    for (const path of ["/admin_debug", "/admin", "/debug", "/monitor", "/__healthcheck"]) {
      assert.equal((await page.request.get(new URL(path, origin).href)).status(), 404, path);
    }
    for (let i = 0; i < 3; i++) {
      const result = await probe("/invite", { method: "POST", body: { code: passcode } });
      assert.equal(result.status, 204);
      assert.equal((await probe("/", { cookie: result.cookie })).status, 200);
    }
    assert.equal((await probe("/invite", { method: "POST", body: { code: passcode } })).status, 403);
    await page.close();
    const returning = await context.newPage();
    const rejoined = [];
    returning.on("websocket", ws => rejoined.push(new URL(ws.url())));
    await returning.goto(origin.href);
    await returning.locator("#join").waitFor({ state: "hidden", timeout: 15_000 });
    assert.ok(rejoined.some(url => url.protocol === "wss:"));
    await context.close();
    console.log(JSON.stringify({
      publicRelay: true, unauthorizedHttp: 401, unauthorizedWebSocket: 401,
      adminDebugAndHealthcheck: 404, fourInvites: true, fifthBlocked: 403,
      httpsWss: true, reconnect: true, loginTokenInUrlsOrConsole: false
    }));
  } finally { await browser.close(); }
}
