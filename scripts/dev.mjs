// `npm run dev`: starts the Colyseus server and the Vite dev server together.
// Both bind 127.0.0.1 only. Ctrl+C (or either child exiting) stops both.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));

const children = [
  spawn(process.execPath, ["server/index.mjs"], { cwd: root, stdio: "inherit" }),
  spawn(process.execPath, [viteBin, "--config", "vite.config.mjs"], { cwd: root, stdio: "inherit" }),
];

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (c.exitCode === null && !c.killed) c.kill();
  process.exitCode = code;
}

for (const c of children) {
  c.on("exit", (code) => stopAll(code ?? 0));
  c.on("error", (err) => {
    console.error("[dev] failed to start child:", err.message);
    stopAll(1);
  });
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
