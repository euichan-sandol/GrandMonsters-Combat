import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createPrivatePlaytestGateway, MAX_TESTERS_LIMIT } from "../server/private-playtest-gateway.mjs";
import { HOST } from "../server/index.mjs";

const passcode = "capacity-test-passcode-123456";
function post(port, path, body, origin) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, path, method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } },
      res => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject); req.end(data);
  });
}
const dist = () => { const d = mkdtempSync(join(tmpdir(), "gm-cap-")); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "index.html"), "<!doctype html><html><head></head><body></body></html>"); return d; };

test("the invite limit defaults to four, can be raised to ten, and never above the village size", async () => {
  assert.equal(MAX_TESTERS_LIMIT, 10);
  for (const bad of [0, 11, 2.5]) await assert.rejects(() => createPrivatePlaytestGateway({ origin: "http://127.0.0.1:1", upstreamPort: 1, dist: dist(), passcode, maxTesters: bad }), /testers are required/);
  for (const [limit, port] of [[4, 2582], [10, 2583]]) {
    const origin = "http://127.0.0.1:" + port;
    const gateway = await createPrivatePlaytestGateway({ origin, upstreamPort: 1, dist: dist(), passcode, ...(limit === 10 ? { maxTesters: 10 } : {}) });
    gateway.server.listen(port, HOST); await once(gateway.server, "listening");
    try {
      const codes = [];
      for (let i = 0; i < limit + 1; i++) codes.push(await post(port, "/invite", { code: passcode }, origin));
      assert.deepEqual(codes, [...Array(limit).fill(204), 403], `limit ${limit}`);
      assert.equal(await post(port, "/invite", { code: "wrong-wrong-wrong-wrong-12345" }, origin), 401, "a wrong code is still refused");
    } finally { gateway.server.closeAllConnections?.(); await new Promise(r => gateway.server.close(r)); }
  }
});

