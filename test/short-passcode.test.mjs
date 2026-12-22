import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { request } from "node:http";
import { test } from "node:test";
import { createPrivatePlaytestGateway } from "../server/private-playtest-gateway.mjs";

const dist = () => { const d = mkdtempSync(join(tmpdir(), "gm-short-")); writeFileSync(join(d, "index.html"), "<!doctype html><html><head></head><body>x</body></html>"); return d; };
const post = (port, code) => new Promise((resolve, reject) => {
  const body = JSON.stringify({ code });
  const req = request({ host: "127.0.0.1", port, path: "/invite", method: "POST", headers: { host: "127.0.0.1:" + port, origin: "https://127.0.0.1:" + port, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => { res.resume(); resolve(res.statusCode); });
  req.on("error", reject); req.end(body);
});

test("four-digit passcode is opt-in, accepted, and a flood of wrong guesses locks sign-in", async () => {
  const strict = (code) => createPrivatePlaytestGateway({ origin: "https://127.0.0.1:2590", upstreamPort: 1, dist: dist(), passcode: code });
  await assert.rejects(strict("4821"), /16-128/, "four digits are refused unless the option is set");
  const port = 2591; let clock = 1_000_000;
  const gw = await createPrivatePlaytestGateway({ origin: "https://127.0.0.1:" + port, upstreamPort: 1, dist: dist(), passcode: "4821", shortPasscode: true, maxTesters: 2, now: () => clock });
  gw.server.listen(port, "127.0.0.1"); await once(gw.server, "listening");
  try {
    await assert.rejects(createPrivatePlaytestGateway({ origin: "https://127.0.0.1:2592", upstreamPort: 1, dist: dist(), passcode: "48210", shortPasscode: true }), /four-digit/);
    assert.equal(await post(port, "4821"), 204);
    let last = 0;
    for (let i = 0; i < 15; i++) { clock += 6000; last = await post(port, String(1000 + i)); } // 12 per minute allowed: spaced out so only the failure lock can stop it
    assert.equal(last, 401);
    clock += 6000; assert.equal(await post(port, "4821"), 429, "locked even for the right code while a guessing flood is active");
    clock += 900_000 + 1000; assert.equal(await post(port, "4821"), 204, "the lock ends by itself");
  } finally { gw.server.close(); }
});
