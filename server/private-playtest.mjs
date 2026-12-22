import { fileURLToPath } from "node:url";
import { createPrivatePlaytestGateway } from "./private-playtest-gateway.mjs";

const origin = new URL(process.env.GM_PRIVATE_ORIGIN ?? "");
const dbPath = process.env.GM_PRIVATE_DB;
const passcode = process.env.GM_PRIVATE_PASSCODE;
const port = Number(process.env.GM_PRIVATE_PORT ?? "4174");
const maxTesters = Number(process.env.GM_PRIVATE_MAX_TESTERS ?? "4");
const shortPasscode = process.env.GM_PRIVATE_SHORT_PASSCODE === "1"; // explicit opt-in: four-digit passcode with a stricter lockout
if (process.env.GM_PRIVATE_PLAYTEST !== "1" || origin.protocol !== "https:" ||
    !origin.hostname.endsWith(".ts.net") || origin.href !== origin.origin + "/" || !dbPath ||
    !Number.isInteger(port) || port < 1 || port > 65535 ||
    !Number.isInteger(maxTesters) || maxTesters < 1 || maxTesters > 10 ||
    typeof passcode !== "string" || !(shortPasscode ? /^\d{4}$/.test(passcode) : passcode.length >= 16 && passcode.length <= 128)) {
  throw new Error("Private playtest requires HTTPS Funnel origin, isolated database, 16+ character passcode and explicit enable flag");
}
if (process.env.DEBUG || process.env.NODE_DEBUG || process.env.NODE_DEBUG_NATIVE) {
  throw new Error("Disable runtime debug logging before starting the private playtest");
}

const { createServer, HOST } = await import("./index.mjs");
const dist = fileURLToPath(new URL("../dist", import.meta.url));
const game = createServer({ dbPath, privatePlaytest: true, maxPlayers: maxTesters });
await game.listen(0, HOST);
let gateway;
let closing;
function shutdown() {
  closing ??= (async () => {
    if (gateway?.server.listening) await gateway.close();
    await game.gracefullyShutdown(false);
  })();
  return closing;
}
try {
  gateway = await createPrivatePlaytestGateway({
    origin: origin.origin, upstreamPort: game.transport.server.address().port,
    dist, passcode, maxTesters, shortPasscode
  });
  await new Promise((ready, fail) => {
    gateway.server.once("error", fail);
    gateway.server.listen(port, HOST, ready);
  });
} catch {
  await shutdown();
  throw new Error("Unable to start private playtest gateway");
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, shutdown);
console.log("Private playtest gateway listening on loopback port " + port);
