/**
 * Opens the production build (dist/) the way a phone does, in the Chrome engine
 * (Android) and the Safari engine (iPhone), and checks what only a real build on a
 * phone-sized touch screen can show. Run `npm run build` first; the login page is
 * enough, so no backend is needed.
 */
/* global document, window, Image -- used inside page.evaluate */
/* eslint-disable no-console -- the console is this script's report */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium, devices, webkit } from "playwright";

const DIST = path.resolve("dist");
/** Compressed JavaScript a phone downloads before the login page works. */
const STARTUP_BUDGET_KB = 780;
const CONTENT_TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** Added to sw.js to stand for a new release. */
let releaseMark = "";

const server = http.createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const file = path.join(
    DIST,
    decodeURIComponent(
      // The hosting also serves a folder's page without the last slash.
      pathname.replace(/^\/installs$/, "$&/").replace(/\/$/, "/index.html"),
    ),
  );
  if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type":
      CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
  });
  response.end(
    pathname === "/sw.js"
      ? fs.readFileSync(file, "utf8") + releaseMark
      : fs.readFileSync(file),
  );
});
await new Promise((resolve) => server.listen(0, resolve));
const origin = `http://localhost:${server.address().port}/`;

const failures = [];
const check = (name, isOk, detail = "") => {
  console.log(`${isOk ? "ok  " : "FAIL"} ${name}${detail && ` (${detail})`}`);
  if (!isOk) failures.push(name);
};

const openPhone = async (browser, device, options = {}) => {
  const context = await browser.newContext({ ...device, ...options });
  // Nothing leaves this machine: the backend answers "already set up".
  await context.route(
    (url) => url.hostname !== "localhost",
    (route) =>
      route.fulfill({
        json: [{ is_initialized: 1 }],
        headers: { "access-control-allow-origin": "*" },
      }),
  );
  return context;
};

const checkLoginPage = async (name, browser, device) => {
  const context = await openPhone(browser, device, { serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  let scriptBytes = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!request.url().endsWith(".js")) return;
    const file = path.join(DIST, new URL(request.url()).pathname);
    if (fs.existsSync(file))
      scriptBytes += zlib.gzipSync(fs.readFileSync(file)).length;
  });

  await page.goto(origin);
  const email = page.locator("input").first();
  await email.waitFor({ timeout: 30_000 });
  const startupKb = Math.round(scriptBytes / 1024);
  check(
    `${name}: startup JavaScript stays under ${STARTUP_BUDGET_KB} KB`,
    startupKb > 0 && startupKb <= STARTUP_BUDGET_KB,
    `${startupKb} KB`,
  );

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  check(`${name}: login page fits the screen`, overflow <= 0);

  await email.fill("draft@example.com");
  // The installed app has the whole screen: a phone held sideways is wider than
  // the desktop breakpoint, while a browser tab may not be.
  const { width, height } = device.screen;
  await page.setViewportSize({ width: height, height: width });
  await page.waitForFunction(
    (landscapeWidth) => window.innerWidth === landscapeWidth,
    height,
  );
  // A layout swap replaces the form a moment later; give it time to show.
  await page
    .waitForFunction(
      () => document.querySelector("input")?.value !== "draft@example.com",
      undefined,
      { timeout: 2_000 },
    )
    .catch(() => undefined);
  check(
    `${name}: typed text survives turning the phone`,
    (await page.locator("input").first().inputValue()) === "draft@example.com",
  );
  check(`${name}: no page errors`, errors.length === 0, errors.join("; "));
  await context.close();
};

/** Losing the registration also loses the push subscription. */
const checkServiceWorker = async (browser, device) => {
  const context = await openPhone(browser, device);
  const first = await context.newPage();
  await first.goto(origin);
  await first.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.navigationPreload.setHeaderValue("same-registration");
  });

  // A launch closed before it finished loading.
  await context.route("**/never-loads.png", () => undefined);
  const interrupted = await context.newPage();
  await first.close();
  await interrupted.addInitScript(() => {
    new Image().src = "/never-loads.png";
  });
  await interrupted.goto(origin, { waitUntil: "domcontentloaded" });
  await interrupted.close();

  const last = await context.newPage();
  await last.goto(origin);
  const mark = await last.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return (await registration.navigationPreload.getState()).headerValue;
  });
  check(
    "Android: push registration survives an interrupted launch",
    mark === "same-registration",
  );
  await context.close();
};

/** A release waits for a tap on Update, and keeps the push registration. */
const checkUpdate = async (browser, device) => {
  const context = await openPhone(browser, device);
  const page = await context.newPage();
  await page.goto(origin);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.navigationPreload.setHeaderValue("same-registration");
  });
  await page.reload();
  const button = page.getByRole("button", { name: "Update", exact: true });
  await page.locator("input").first().waitFor();
  check(
    "Update: not offered without a new version",
    !(await button.isVisible()),
  );

  releaseMark = "\n// next release";
  await page.evaluate(async () => {
    window.beforeUpdate = true;
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await button.waitFor({ timeout: 30_000 });
  check(
    "Update: the page is not reloaded by itself",
    await page.evaluate(() => window.beforeUpdate === true),
  );
  await button.click();
  await page.waitForFunction(() => window.beforeUpdate === undefined);
  await page.locator("input").first().waitFor();
  const { isWaiting, mark } = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const state = await registration.navigationPreload.getState();
    return { isWaiting: !!registration.waiting, mark: state.headerValue };
  });
  check("Update: the new version is running", !isWaiting);
  check("Update: the push registration survives", mark === "same-registration");
  releaseMark = "";
  await context.close();
};

/** The link people get to install Connect: /installs, without signing in. */
const checkInstallPage = async (name, browser, device, steps) => {
  const context = await openPhone(browser, device);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  // Someone who opened Connect before must also get this page, not the app.
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  errors.length = 0;
  await page.goto(`${origin}installs`);
  check(
    `${name}: /installs shows this phone's steps only`,
    (await page.getByText(steps).isVisible()) &&
      (await page.locator("details[open]").count()) === 1,
  );
  const { overflow, startUrl } = await page.evaluate(async () => {
    const link = document.querySelector("link[rel=manifest]").href;
    const manifest = await (await fetch(link)).json();
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      startUrl: new URL(manifest.start_url, link).href,
    };
  });
  check(`${name}: /installs fits the screen`, overflow <= 0);
  check(`${name}: /installs installs Connect itself`, startUrl === origin);

  if (name === "Android") {
    const button = page.locator("details[open] button");
    check("Android: no dead Install button", !(await button.isVisible()));
    await page.evaluate(() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true });
      offer.prompt = async () => {
        window.isAsked = true;
      };
      window.dispatchEvent(offer);
    });
    await button.click();
    check(
      "Android: Install opens the browser's install dialog",
      await page.evaluate(() => window.isAsked === true),
    );
  }
  check(
    `${name}: /installs has no errors`,
    errors.length === 0,
    errors.join("; "),
  );
  await context.close();
};

const android = devices["Pixel 5"];
const iphone = devices["iPhone 13"];
const [chrome, safari] = await Promise.all([
  chromium.launch({ channel: "chromium-headless-shell" }),
  webkit.launch(),
]);
try {
  await checkLoginPage("Android", chrome, android);
  await checkServiceWorker(chrome, android);
  await checkUpdate(chrome, android);
  await checkInstallPage("Android", chrome, android, "In Chrome:");
  await checkLoginPage("iPhone", safari, iphone);
  await checkInstallPage("iPhone", safari, iphone, "In Safari:");
} finally {
  await Promise.all([chrome.close(), safari.close()]);
  server.closeAllConnections();
  server.close();
}
if (failures.length > 0) process.exitCode = 1;
