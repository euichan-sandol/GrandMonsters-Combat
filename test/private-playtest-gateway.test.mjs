import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer as createHttpsServer, request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import { chromium } from "playwright";
import { Client } from "@colyseus/sdk";
import { createServer, HOST } from "../server/index.mjs";
import { createPrivatePlaytestGateway } from "../server/private-playtest-gateway.mjs";

test("private gateway limits four invitees and serves game over HTTPS/WSS", async () => {
  const temp = mkdtempSync(join(tmpdir(), "gm-private-test-"));
  const openssl = process.env.GM_TEST_OPENSSL ?? "C:/Program Files/Git/usr/bin/openssl.exe";
  execFileSync(openssl, ["req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", join(temp, "key.pem"), "-out", join(temp, "cert.pem"),
    "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
  const dist = join(temp, "dist");
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build",
    "--config", "vite.config.mjs", "--outDir", dist, "--emptyOutDir"],
  { stdio: "pipe", timeout: 30_000 });
  const game = createServer({ dbPath: ":memory:", privatePlaytest: true });
  await game.listen(0, HOST);
  const port = 2581;
  const origin = "https://127.0.0.1:" + port;
  const passcode = "test-only-shared-passcode-123456";
  const listener = createHttpsServer({
    key: readFileSync(join(temp, "key.pem")),
    cert: readFileSync(join(temp, "cert.pem"))
  });
  const gateway = await createPrivatePlaytestGateway({
    origin, upstreamPort: game.transport.server.address().port,
    dist, passcode, listener
  });
  let browser;
  try {
    gateway.server.listen(port, HOST);
    await once(gateway.server, "listening");
    const raw = await fetch("http://127.0.0.1:" + game.transport.server.address().port + "/__healthcheck");
    assert.equal(raw.status, 200);
    browser = await chromium.launch({
      executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
      headless: true
    });
    const contexts = [];
    const first = await browser.newContext({ ignoreHTTPSErrors: true });
    contexts.push(first);
    const page = await first.newPage();
    const loginResponse = await page.goto(origin);
    assert.equal(loginResponse.status(), 401);
    assert.equal((await first.request.get(origin + "/assets/actors/goblin.png")).status(), 401);
    assert.equal((await first.request.post(origin + "/matchmake/joinOrCreate/village", {
      data: {}, headers: { Origin: origin }
    })).status(), 401);
    const unauthenticatedWebSocket = await new Promise((resolve, reject) => {
      const req = request(origin + "/trial/room?sessionId=fixture", {
        rejectUnauthorized: false,
        headers: { Origin: origin, Connection: "Upgrade", Upgrade: "websocket",
          "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": randomBytes(16).toString("base64") }
      }, res => { res.resume(); resolve(res.statusCode); });
      req.once("upgrade", (_response, socket) => { socket.destroy(); reject(new Error("unauthorized socket upgraded")); });
      req.once("error", reject);
      req.end();
    });
    assert.equal(unauthenticatedWebSocket, 401);
    const bad = await first.request.post(origin + "/invite", {
      data: { code: "wrong" }, headers: { Origin: origin }
    });
    assert.equal(bad.status(), 401);
    await page.locator("#code").fill(passcode);
    await page.getByRole("button", { name: "입장" }).click();
    await page.getByText("닉네임을 정하고 입장하세요.", { exact: true }).waitFor();
    const sockets = [];
    page.on("websocket", ws => sockets.push(new URL(ws.url())));
    await page.locator("#titleStart").click(); // the title screen comes first
    await page.locator("#title").waitFor({ state: "hidden" });
    await page.locator("#nickname").fill("PrivateTrial");
    await page.locator("#species").selectOption("2");
    await page.locator("#join").click();
    await page.locator("#join").waitFor({ state: "hidden" });
    assert.ok(sockets.length > 0);
    assert.ok(sockets.every(url => url.protocol === "wss:" && url.host === new URL(origin).host));
    assert.equal(await page.evaluate(() => typeof window.__GM_DEBUG__), "undefined");
    const internal = new Client("ws://127.0.0.1:" + game.transport.server.address().port);
    const occupants = [];
    try {
      for (let i = 0; i < 3; i++) occupants.push(await internal.joinOrCreate("village", {
        nickname: "CapTrial" + i, species: i
      }));
      await assert.rejects(internal.joinOrCreate("village", { nickname: "CapTrialOver", species: 3 }));
    } finally {
      await Promise.all(occupants.map(room => room.leave()));
    }
    for (const path of ["/admin_debug", "/admin", "/debug", "/monitor", "/__healthcheck", "/?debug=1"]) {
      assert.equal((await first.request.get(origin + path)).status(), 404, path);
    }
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true });
      contexts.push(context);
      const response = await context.request.post(origin + "/invite", {
        data: { code: passcode }, headers: { Origin: origin }
      });
      assert.equal(response.status(), 204);
      assert.equal((await context.request.get(origin)).status(), 200);
    }
    const fifth = await browser.newContext({ ignoreHTTPSErrors: true });
    contexts.push(fifth);
    assert.equal((await fifth.request.post(origin + "/invite", {
      data: { code: passcode }, headers: { Origin: origin }
    })).status(), 403);
    assert.equal((await fifth.request.get(origin)).status(), 401);
    assert.equal((await first.request.get(origin)).status(), 200);
    await page.close();
    const reconnect = await first.newPage();
    const resumed = [];
    reconnect.on("websocket", ws => resumed.push(new URL(ws.url())));
    await reconnect.goto(origin);
    await reconnect.locator("#join").waitFor({ state: "hidden", timeout: 15_000 });
    assert.ok(resumed.some(url => url.protocol === "wss:"));
    await gateway.close();
    await assert.rejects(first.request.get(origin));
    await Promise.all(contexts.map(context => context.close()));
  } finally {
    if (browser) await browser.close();
    if (gateway.server.listening) await gateway.close();
    await game.gracefullyShutdown(false);
  }
});
