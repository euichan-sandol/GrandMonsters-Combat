// Offline: builds LICENSES.md from package-lock.json (no network, no installs).
// Usage: node tools/gen-licenses.mjs
import { readFileSync, writeFileSync } from "node:fs";

const DATE = "2026-12-20";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const direct = { ...pkg.dependencies, ...pkg.devDependencies };

const nameOf = (path) => path.replace(/^.*node_modules\//, "");
const entries = Object.entries(lock.packages)
  .filter(([k]) => k)
  .map(([k, v]) => ({
    name: nameOf(k),
    version: v.version,
    license: v.license || "UNKNOWN",
    resolved: v.resolved || "",
    dev: !!v.dev,
    optional: !!v.optional,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const isMpl = (l) => /MPL/i.test(l);
const mpl = entries.filter((e) => isMpl(e.license));

const out = [];
out.push("# LICENSES");
out.push("");
out.push(`Source: official npm registry (https://registry.npmjs.org), received ${DATE}.`);
out.push("Generated from `package-lock.json` by `tools/gen-licenses.mjs`; lockfile pins exact versions and integrity hashes.");
out.push("Node v24.24.0. Install: `npm install --ignore-scripts --no-audit --no-fund`.");
out.push("");
out.push("## Direct dependencies");
out.push("");
out.push("| Package | Version | License | Source | Received |");
out.push("|---|---|---|---|---|");
for (const name of Object.keys(direct).sort()) {
  const e = entries.find((x) => x.name === name);
  out.push(`| ${name} | ${e.version} | ${e.license} | ${e.resolved} | ${DATE} |`);
}
out.push("");
out.push("## Approval pending");
out.push("");
out.push("The following transitive packages are **MPL-2.0**, which is outside the guide's allow-list. **Approval pending** — do not run Vite (which pulls `lightningcss`) until the license is confirmed.");
out.push("");
for (const e of mpl) out.push(`- ${e.name}@${e.version} (${e.license})${e.optional ? " — optional platform binary" : ""}`);
out.push("");
out.push("Note: `0BSD` is recorded as BSD-family (permissive).");
out.push("");
out.push("## License summary (all packages in lockfile)");
out.push("");
const counts = {};
for (const e of entries) counts[e.license] = (counts[e.license] || 0) + 1;
for (const [l, n] of Object.entries(counts).sort()) out.push(`- ${l}: ${n}`);
out.push("");
out.push(`## All packages (${entries.length})`);
out.push("");
out.push("| Package | Version | License | Scope |");
out.push("|---|---|---|---|");
for (const e of entries) {
  const scope = [e.dev ? "dev" : "prod", e.optional ? "optional" : ""].filter(Boolean).join(", ");
  out.push(`| ${e.name} | ${e.version} | ${e.license} | ${scope} |`);
}
out.push("");
writeFileSync("LICENSES.md", out.join("\n"));
console.log(`LICENSES.md written: ${entries.length} packages, ${mpl.length} MPL-2.0 pending`);
