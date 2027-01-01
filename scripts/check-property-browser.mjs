// Optional. Run against scripts/dev-mock.mjs only. Requires Chrome and a disposable npm prefix:
//   npm install --prefix "$temp" --no-save --ignore-scripts playwright-core
//   node scripts/check-property-browser.mjs "$temp" [dev-mock port]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(resolve(process.argv[2], "package.json"))("playwright-core");
const origin = "http://localhost:" + Number(process.argv[3] || 3333);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
async function login(member, lang) {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(30000);
  page.on("pageerror", e => errors.push(e.message));
  // Map tiles are not needed for pin interaction. Keep every request local.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.hostname === "localhost" || url.protocol === "blob:" ? route.continue() : route.abort();
  });
  await page.goto(origin + "/" + lang + "/login?next=" + encodeURIComponent("/" + lang + "/my-property"));
  await page.locator("#login-email").fill(member + ".demo@example.com");
  await page.locator("#login-password").fill("demo-pass-1234");
  await page.locator("form.mk-panel [type=submit]").click();
  await page.locator(".mp-row").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("dir"), lang === "fa" ? "rtl" : "ltr");
  return page;
}
async function checkWidth(page, stage, widths = [320]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(excess <= 1, stage + " overflows at " + width + "px by " + excess);
  }
}

try {
  const owner = await login("maryam", "fa");
  await checkWidth(owner, "Persian list", [375, 640, 768, 900, 320]);
  await owner.locator(".menu-toggle:visible").click();
  await owner.locator('.acct--drawer a[href="/fa/my-property"]').waitFor();
  await owner.keyboard.press("Escape");
  await owner.locator(".acct--drawer").waitFor({ state: "hidden" });
  const seeded = "باغ گردو";
  const original = owner.locator(".mp-row").filter({ hasText: seeded });
  // A failed refresh started before opening the editor must not close a draft.
  const pending = Promise.withResolvers();
  await owner.route("**/api/my/property", async route => pending.resolve(route), { times: 1 });
  await owner.locator(".mp-refresh").click();
  const refresh = await pending.promise;
  await owner.locator(".mp-section .btn--primary:visible").first().click();
  const title = owner.locator('.mp-book [name="title"]');
  const draft = "باغ " + "x".repeat(95);
  await title.fill(draft);
  await refresh.fulfill({ status: 502, json: { error: "store_failed" } });
  await owner.locator(".mp-book .prop-media .btn").click();
  await owner.locator(".prop-media [role=alert]").waitFor(); // blocked tiles, controls still work
  await owner.locator(".sm-map.leaflet-container").click({ position: { x: 104, y: 144 } });
  await owner.locator(".sm-m--mine").waitFor();
  assert.equal(await title.inputValue(), draft);
  await checkWidth(owner, "editor");
  await owner.locator(".mp-book textarea[name=details]").fill("توضیحات\nLong line\n" + "a".repeat(300));
  await owner.locator(".mp-book .mk-actions [type=submit]").click();
  await owner.locator(".mp-book .mp-bar h2").filter({ hasText: draft }).waitFor();
  const pickerFocus = Promise.withResolvers();
  await owner.route("**/api/my/property", async route => pickerFocus.resolve(route), { times: 1 });
  await owner.evaluate(() => window.dispatchEvent(new Event("focus")));
  const pickerRefresh = await pickerFocus.promise;
  const uploading = Promise.withResolvers();
  await owner.route("**/api/my/property", async route => {
    if (!route.request().headers()["content-type"]?.startsWith("multipart/")) return route.continue();
    uploading.resolve(route);
  });
  await owner.locator(".prop-media input[type=file]").setInputFiles(fileURLToPath(new URL("../public/photos/opening.jpg", import.meta.url)));
  const upload = await uploading.promise;
  await pickerRefresh.fulfill({ status: 502, json: { error: "store_failed" } });
  for (const selector of [".mp-back", ".mp-bar .btn--ghost", ".btn--quiet-danger"]) {
    assert.ok(await owner.locator(".mp-book " + selector).isDisabled(), "pending upload " + selector);
  }
  await owner.unroute("**/api/my/property");
  await upload.continue();
  await owner.waitForFunction(() => document.querySelector(".mp-book .pf__img")?.naturalWidth > 0);
  await checkWidth(owner, "pinned property");
  assert.equal(await owner.locator(".mp-book .pf__img").evaluate(el => getComputedStyle(el).objectFit), "contain");
  await owner.locator(".prop-export summary").click();
  await owner.locator(".prop-export .btn--primary").click();
  await owner.locator('.prop-paper[data-ready=true] img').waitFor();
  await checkWidth(owner, "preview");
  await owner.emulateMedia({ media: "print" });
  assert.equal(await owner.locator(".prop-paper article:visible").count(), 1);
  assert.equal(await owner.locator(".prop-paper img:visible").count(), 1);
  assert.equal(await owner.locator(".mp-book:visible").count(), 0);
  const pdf = await owner.pdf({ format: "A4" });
  assert.ok(pdf.length > 10000);
  await owner.emulateMedia({ media: "screen" });
  await owner.locator(".prop-paper__actions .btn--ghost").click();
  await owner.locator(".mp-book .btn--quiet-danger").click();
  await checkWidth(owner, "delete dialog");
  await owner.locator("dialog[open] .btn--primary").click();
  await original.waitFor();
  assert.equal(await owner.locator(".mp-row").filter({ hasText: draft }).count(), 0);
  console.log("PASS RTL phone editor, late refresh, map pin, photo, PDF and deletion");

  const viewer = await login("reza", "en");
  await checkWidth(viewer, "English list", [390, 640, 900, 320]);
  // A damaged photo may still have HTTP status 200. Check the decode error and retry.
  await viewer.route("**/api/my/property", async route => {
    if (route.request().postDataJSON().action !== "image") return route.continue();
    await viewer.unroute("**/api/my/property");
    await route.fulfill({ status: 200, contentType: "image/jpeg", body: "incomplete" });
  });
  await viewer.locator(".mp-row").filter({ hasText: seeded }).click();
  await viewer.locator(".prop-media__placeholder button").click();
  await viewer.waitForFunction(() => document.querySelector(".mp-book .pf__img")?.naturalWidth > 0);
  await checkWidth(viewer, "shared property");
  assert.equal(await viewer.locator(".prop-export:visible, .mp-book form:visible, .mp-book input[type=file]").count(), 0);
  await viewer.locator(".mp-book .pz__btn").click();
  await viewer.locator(".pz-dlg[open]").waitFor();
  await viewer.emulateMedia({ media: "print" });
  assert.equal(await viewer.locator(".pz-dlg img:visible, .mp-book:visible").count(), 0);
  await viewer.emulateMedia({ media: "screen" });
  await original.click();
  const remove = owner.locator(".mp-book .mp-link").filter({ hasText: "reza_soh" });
  await remove.click();
  await remove.waitFor({ state: "detached" });
  await viewer.evaluate(() => window.dispatchEvent(new Event("focus")));
  await viewer.getByText("This property is unavailable.").waitFor();
  assert.equal(await viewer.locator(".mp-book .pf__img, .pz-dlg").count(), 0);
  await owner.locator(".mp-book .mp-inline input").fill("reza_soh");
  await owner.locator(".mp-book .mp-inline button").click();
  await remove.waitFor();
  await viewer.locator(".mp-back").click();
  await viewer.locator(".mp-row").filter({ hasText: seeded }).waitFor();
  await viewer.locator(".ut-bar .acct__who").click();
  await viewer.locator(".mp-profile .mp-name").waitFor();
  assert.equal(await viewer.locator(".mp-profile .mp-name").textContent(), "@reza_soh");
  await viewer.locator(".mp-profile a").click();
  await viewer.locator(".mp-row").filter({ hasText: seeded }).waitFor();
  // A failed grant check removes visible details and provides a working retry.
  await viewer.locator(".mp-row").filter({ hasText: seeded }).click();
  await viewer.locator(".mp-note").first().waitFor();
  await viewer.route("**/api/my/property", async route => {
    if (route.request().postDataJSON().action !== "shared") return route.continue();
    await viewer.unroute("**/api/my/property");
    await route.fulfill({ status: 502, json: { error: "store_failed" } });
  });
  await viewer.evaluate(() => window.dispatchEvent(new Event("focus")));
  await viewer.getByText("Could not load the data.", { exact: false }).waitFor();
  assert.equal(await viewer.locator(".mp-note, .mp-book .pf__img").count(), 0);
  await viewer.locator(".mp-page [role=alert] .btn").click();
  await viewer.locator(".mp-note").first().waitFor();
  await viewer.locator(".menu-toggle:visible").click();
  // Next's dev badge overlays this corner on a 320px screen.
  await viewer.locator(".acct--drawer .acct__out").press("Enter");
  await viewer.locator(".mp-page .gate-card").waitFor();
  assert.equal(await viewer.locator(".mp-book, .pz-dlg, .prop-paper").count(), 0);
  assert.deepEqual(errors, []);
  console.log("PASS English phone recipient view, revocation and re-sharing");
} finally {
  await browser.close();
}
