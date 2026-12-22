import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// A new id on every dev-server start and every build: appended to external art URLs so a replaced file with the same name is never
// served from the browser cache.
const BUILD_ID = Date.now().toString(36);

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  root: fileURLToPath(new URL("./client", import.meta.url)),
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: false },
});
