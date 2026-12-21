// Screenshots client/map-compare.html (code-drawn map vs free-tileset map) into GM_MAP_OUT (default test-results/map-compare.png).
// Expects Vite on 127.0.0.1:5173.
import { chromium } from "playwright";
const out = process.env.GM_MAP_OUT ?? "test-results/map-compare.png";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 1290, height: 1500 } });
await page.goto("http://127.0.0.1:5173/map-compare.html" + (process.env.GM_MAP_QUERY ?? ""));
await page.waitForSelector("body[data-ready]", { timeout: 20000 });
await page.screenshot({ path: out, fullPage: true });
await browser.close(); console.log("wrote", out);
