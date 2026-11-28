#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function findBrowser() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  if (existsSync(cache)) {
    const shells = readdirSync(cache).filter((name) => name.startsWith("chromium_headless_shell-")).sort().reverse();
    for (const shell of shells) {
      for (const platform of readdirSync(join(cache, shell))) {
        const binary = join(cache, shell, platform, "chrome-headless-shell");
        if (existsSync(binary)) return binary;
      }
    }
  }
  const apps = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];
  const app = apps.find(existsSync);
  if (app) return app;
  throw new Error("No Chromium found. Set CHROME_BIN to a Chrome or Chromium binary.");
}

function sizeOf(html, file) {
  const match = html.match(/<meta\s+name="diagram-size"\s+content="(\d+)x(\d+)"/);
  if (!match) throw new Error(`${file} needs <meta name="diagram-size" content="WIDTHxHEIGHT">.`);
  return { width: match[1], height: match[2] };
}

const requested = process.argv.slice(2);
const files = requested.length > 0
  ? requested.map((file) => resolve(file))
  : readdirSync(here).filter((name) => name.endsWith(".html")).map((name) => join(here, name));

const browser = findBrowser();
for (const file of files) {
  const { width, height } = sizeOf(readFileSync(file, "utf8"), file);
  const output = file.replace(/\.html$/, ".png");
  execFileSync(browser, [
    "--headless",
    "--hide-scrollbars",
    "--force-device-scale-factor=2",
    `--window-size=${width},${height}`,
    `--screenshot=${output}`,
    pathToFileURL(file).href,
  ], { stdio: "ignore" });
  console.log(`${output} (${width}x${height} @2x)`);
}
