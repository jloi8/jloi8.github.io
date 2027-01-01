import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const playwrightPath = process.env.PLAYWRIGHT_PATH || "playwright";
let webkit;
let devices;
try {
  ({ webkit, devices } = require(playwrightPath));
} catch {
  console.log("SKIP  Playwright is not installed; keyboard layout checks were not run");
  process.exit(0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.env.SNOWLINE_URL || "http://127.0.0.1:8765/snowline/";
const artifacts = process.env.SNOWLINE_ARTIFACTS || "/opt/cursor/artifacts";
mkdirSync(artifacts, { recursive: true });

let passed = 0;
let failed = 0;

function assert(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
    return;
  }
  failed += 1;
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function mockViewport(page, width, height) {
  await page.addInitScript(
    ({ width, height }) => {
      const listeners = { resize: [], scroll: [] };
      const fake = {
        width,
        height,
        offsetTop: 0,
        offsetLeft: 0,
        pageTop: 0,
        pageLeft: 0,
        scale: 1,
        addEventListener(type, fn) {
          listeners[type]?.push(fn);
        },
        removeEventListener(type, fn) {
          listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
        },
      };
      Object.defineProperty(window, "visualViewport", { configurable: true, value: fake });
      window.__setKeyboardViewport = (nextHeight, offsetTop = 0) => {
        fake.height = nextHeight;
        fake.offsetTop = offsetTop;
        fake.width = width;
        listeners.resize.forEach((fn) => fn());
        listeners.scroll.forEach((fn) => fn());
      };
    },
    { width, height },
  );
}

function visibleBox(box, viewport) {
  if (!box) return false;
  return box.y >= viewport.top - 1 && box.y + box.height <= viewport.bottom + 1 && box.height > 8 && box.width > 8;
}

async function runProfile(browser, width, height, label) {
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    viewport: { width, height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.route("https://itunes.apple.com/**", (route) => route.abort());
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !/itunes|Failed to load resource|interactive-widget/i.test(msg.text())) errors.push(msg.text());
  });
  await mockViewport(page, width, height);
  await page.goto(`${base}?qa=1&date=2026-12-25&shot=play`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#guess-input");
  await page.evaluate(() => localStorage.setItem("snowline_ftue_v1", "1"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#guess-input");

  const before = await page.evaluate(() => ({
    scrollY: window.scrollY,
    clue: document.getElementById("clue-now")?.getBoundingClientRect(),
    value: document.getElementById("value-meter")?.getBoundingClientRect(),
    input: document.getElementById("guess-input")?.getBoundingClientRect(),
  }));
  assert(`${label} play screen shows clue value and input`, Boolean(before.clue && before.value && before.input));

  await page.evaluate(() => document.getElementById("guess-input").focus());
  const keyboardHeight = Math.round(height * 0.52);
  const offsetTop = 48;
  await page.evaluate(
    ({ keyboardHeight, offsetTop }) => window.__setKeyboardViewport(keyboardHeight, offsetTop),
    { keyboardHeight, offsetTop },
  );
  await page.waitForTimeout(80);

  const after = await page.evaluate(() => {
    const vv = window.visualViewport;
    return {
      scrollY: window.scrollY,
      keyboard: document.body.classList.contains("keyboard-up"),
      appTop: document.getElementById("app").getBoundingClientRect().top,
      clue: document.getElementById("clue-now")?.getBoundingClientRect(),
      value: document.getElementById("value-meter")?.getBoundingClientRect(),
      input: document.getElementById("guess-input")?.getBoundingClientRect(),
      vvTop: vv.offsetTop,
      vvBottom: vv.offsetTop + vv.height,
    };
  });
  const view = { top: after.vvTop, bottom: after.vvBottom };
  assert(`${label} keyboard pins app to visualViewport`, after.keyboard && Math.abs(after.appTop - after.vvTop) < 2, JSON.stringify(after));
  assert(`${label} lyric clue stays visible above keyboard`, visibleBox(after.clue, view), JSON.stringify(after.clue));
  assert(`${label} song value stays visible above keyboard`, visibleBox(after.value, view), JSON.stringify(after.value));
  assert(`${label} answer input stays visible above keyboard`, visibleBox(after.input, view), JSON.stringify(after.input));
  assert(`${label} page does not jump to the bottom`, after.scrollY === 0);

  await page.evaluate(() => {
    const input = document.getElementById("guess-input");
    input.value = "bl";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForSelector(".song-option");
  const list = await page.evaluate(() => {
    const node = document.getElementById("song-list");
    const vv = window.visualViewport;
    return {
      hidden: node.classList.contains("hidden"),
      box: node.getBoundingClientRect(),
      vvTop: vv.offsetTop,
      vvBottom: vv.offsetTop + vv.height,
    };
  });
  assert(`${label} autocomplete stays visible above keyboard`, !list.hidden && visibleBox(list.box, { top: list.vvTop, bottom: list.vvBottom }), JSON.stringify(list));
  await page.evaluate(() => document.querySelector(".song-option")?.click());
  const picked = await page.inputValue("#guess-input");
  assert(`${label} autocomplete option is tappable`, picked.length > 2);

  if (width === 390) {
    await page.screenshot({ path: join(artifacts, "snowline-keyboard-390.png") });
  }

  await page.evaluate((full) => window.__setKeyboardViewport(full, 0), height);
  await page.locator("#guess-input").evaluate((node) => node.blur());
  await page.waitForTimeout(80);
  const closed = await page.evaluate(() => ({
    keyboard: document.body.classList.contains("keyboard-up"),
    scrollY: window.scrollY,
    input: document.getElementById("guess-input")?.getBoundingClientRect(),
  }));
  assert(`${label} closing keyboard restores layout`, !closed.keyboard && closed.scrollY === 0 && closed.input?.height > 8);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#guess-input");
  await page.evaluate(() => document.getElementById("guess-input").focus());
  await page.evaluate(
    ({ keyboardHeight, offsetTop }) => window.__setKeyboardViewport(keyboardHeight, offsetTop),
    { keyboardHeight, offsetTop },
  );
  const restored = await page.evaluate(() => {
    const vv = window.visualViewport;
    const clue = document.getElementById("clue-now")?.getBoundingClientRect();
    return {
      clueVisible: clue && clue.y >= vv.offsetTop && clue.bottom <= vv.offsetTop + vv.height,
      scrollY: window.scrollY,
    };
  });
  assert(`${label} keyboard layout survives refresh`, restored.clueVisible && restored.scrollY === 0);

  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
  });
  const resumed = await page.evaluate(() => document.getElementById("guess-input")?.getBoundingClientRect());
  assert(`${label} returning to Safari keeps the input measurable`, resumed?.height > 8);
  assert(`${label} no console errors`, errors.length === 0, errors.join(" | "));
  await context.close();
}

const browser = await webkit.launch();
try {
  await runProfile(browser, 375, 812, "375");
  await runProfile(browser, 375, 667, "375-safari-bar");
  await runProfile(browser, 390, 844, "390");
  await runProfile(browser, 390, 664, "390-safari-bar");
  await runProfile(browser, 430, 932, "430");
  await runProfile(browser, 430, 739, "430-safari-bar");
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
void root;
