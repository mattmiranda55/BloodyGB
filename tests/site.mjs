// Use the website in a real browser: node tests/site.mjs [folder for screenshots] [bloodygb, bloodyvb or bloodylinux]
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, extname, normalize } from "node:path";
import assert from "node:assert/strict";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const root = new URL("../site/", import.meta.url).pathname, [, , shots, only] = process.argv;
if (shots) await mkdir(shots, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain" };
// .wasm deliberately gets no useful type, like on a badly configured host.
const server = createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/sub\//, ""), file = path === "" || path.endsWith("/") ? path + "index.html" : path;
  try {
    const body = await readFile(join(root, file));
    r.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-length": body.length }); r.end(q.method === "HEAD" ? undefined : body);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${server.address().port}/sub/`; // a subfolder: every path must be relative

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const problems = [];
async function visit(options, path = "bloodygb/") {
  const context = await browser.newContext(options), page = await context.newPage();
  page.on("pageerror", (e) => problems.push("page error: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  await page.goto(url + path);
  await page.waitForFunction(() => document.querySelector("#start-label").textContent.match(/^(PLAY|BOOT)$/));
  return page;
}
const snap = async (page, name, o = {}) => { if (shots) await page.screenshot({ path: join(shots, name + ".png"), ...o }); };
const picture = (page) => page.evaluate(() => { // a coarse fingerprint of what is on the canvas
  const c = document.createElement("canvas"); c.width = 40; c.height = 36;
  const x = c.getContext("2d"); x.drawImage(document.querySelector("#screen"), 0, 0, 40, 36);
  return String.fromCharCode(...x.getImageData(0, 0, 40, 36).data.map((v) => 65 + (v >> 5)));
});
const frames = (page) => page.evaluate(() => bloody.machine.frames);
const step = async (name, f) => { const t = Date.now(); await f(); console.log(`ok   ${name} (${Date.now() - t} ms)`); };

try {
  await step("front page: every machine has a working link and picture", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }), page = await context.newPage();
    page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    await page.goto(url, { waitUntil: "networkidle" }); await snap(page, "0-front", { fullPage: true });
    for (const card of await page.$$(".card")) {
      assert.ok(await card.$eval("img", (i) => i.naturalWidth > 0));
      assert.equal((await context.request.get(await card.evaluate((a) => a.href))).status(), 200);
    }
    await context.close();
  });
  if (!only || only === "bloodygb") await gameBoy();
  if (!only || only === "bloodyvb") await virtualBoy();
  if (!only || only === "bloodylinux") await linux();
  assert.deepEqual(problems, []);
  console.log("all good");
} catch (e) {
  console.error("FAILED:", e.message, "\n", problems.join("\n")); process.exitCode = 1;
} finally { await browser.close(); server.close(); }

/** A one-file ZIP. */
function zip(name, data) {
  const { deflateRawSync } = createRequire(import.meta.url)("node:zlib"), d = deflateRawSync(data), n = Buffer.from(name);
  const local = Buffer.alloc(30), dir = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(d.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(d.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(n.length, 28);
  const at = 30 + n.length + d.length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([local, n, d, dir, n, end]);
}

async function gameBoy() {
  const page = await visit({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await step("starts with a picture behind the button", async () => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(new Set(await picture(page)).size > 4);
    await snap(page, "1-start", { fullPage: true });
  });
  await step("plays, and the picture moves", async () => {
    await page.click("#start"); await page.waitForTimeout(2500);
    const a = await picture(page); await page.waitForTimeout(2500);
    assert.ok(a !== await picture(page), "the picture stayed the same");
    await snap(page, "2-playing");
  });
  await step("pause stops it", async () => {
    await page.keyboard.press("KeyP"); await page.waitForTimeout(100);
    const a = await picture(page); await page.waitForTimeout(400);
    assert.ok(a === await picture(page), "the picture changed");
    await page.keyboard.press("KeyP");
  });
  await step("buttons reach the game", async () => {
    await page.click("#t-memory");
    for (const k of ["Enter", "Enter", "KeyX"]) { await page.keyboard.down(k); await page.waitForTimeout(150); await page.keyboard.up(k); await page.waitForTimeout(900); }
    await snap(page, "3-memory");
    assert.match(await page.textContent("#hex"), /^C000 /);
    await page.fill("#at", "FF80"); assert.match(await page.textContent("#hex"), /^FF00 |^FF80 /);
    await page.keyboard.press("Tab");
  });
  await step("save state, play on, load it back", async () => {
    await page.click("#t-saves");
    await page.keyboard.press("KeyP");
    const a = await picture(page);
    await page.click("[aria-label='save to slot 2']");
    await page.waitForFunction(() => !document.querySelector("[aria-label='load slot 2']").disabled);
    await page.keyboard.press("KeyP"); await page.waitForTimeout(700); await page.keyboard.press("KeyP");
    await page.click("[aria-label='load slot 2']"); await page.waitForTimeout(150);
    assert.ok(a === await picture(page), "the picture changed");
    await snap(page, "4-saves");
    await page.keyboard.press("KeyP");
  });
  await step("fast forward and rewind", async () => {
    await page.evaluate(() => document.activeElement.blur());
    const start = await frames(page);
    await page.keyboard.down("Space"); await page.waitForTimeout(500); await page.keyboard.up("Space");
    const a = await frames(page);
    await page.keyboard.down("Backspace"); await page.waitForTimeout(600); const b = await frames(page); await page.keyboard.up("Backspace");
    assert.ok(a > start + 300, `fast forward ran only ${a - start} frames`); assert.ok(b < a - 60, `rewinding went from frame ${a} to ${b}`);
  });
  await step("graphics viewer and looks", async () => {
    await page.click("#t-tiles"); await page.waitForTimeout(250); await snap(page, "5-graphics");
    await page.click("#t-game");
    for (const [i, v] of [["look", "plain"], ["model", "1"], ["look", "dots"]]) await page.selectOption("#" + i, v);
    await page.waitForTimeout(4000); await snap(page, "6-game-boy");
    await page.selectOption("#model", "0");
  });
  await step("benchmark", async () => {
    await page.click("#bench"); await page.waitForFunction(() => /×/.test(document.querySelector("#bench-out").textContent));
    console.log("     " + await page.textContent("#bench-out") + " " + await page.textContent("#bench-note"));
  });
  await step("opens a game file, a zipped one, and turns away junk", async () => {
    const rom = readFileSync(join(root, "bloodygb/games/tobu-tobu-girl-deluxe.gb"));
    await page.setInputFiles("#file", { name: "My Game.gb", mimeType: "", buffer: rom });
    await page.waitForFunction(() => document.querySelector("#name").textContent === "My Game");
    await page.setInputFiles("#file", { name: "z.zip", mimeType: "", buffer: zip("folder/Zipped.gbc", rom) });
    await page.waitForFunction(() => document.querySelector("#name").textContent === "Zipped");
    await page.setInputFiles("#file", { name: "junk.gb", mimeType: "", buffer: Buffer.from("hello") });
    await page.waitForFunction(() => /too small/.test(document.querySelector("#toast").textContent));
    assert.ok(problems.some((p) => /too small/.test(p))); problems.length = 0;
    assert.equal(await page.textContent("#name"), "Zipped");
  });
  await step("remembers games and states after a reload", async () => {
    await page.reload(); await page.waitForFunction(() => document.querySelector("#start-label").textContent === "PLAY");
    await page.waitForSelector("#shelf li"); assert.match(await page.textContent("#shelf"), /Zipped/);
    await page.click("#shelf li button"); await page.click("#t-saves");
    await page.waitForFunction(() => document.querySelector("[aria-label='load slot 2']")?.disabled === false);
  });
  await step("on a phone: fits, and touch buttons work", async () => {
    const phone = await visit({ ...devices["iPhone 14"], defaultBrowserType: undefined });
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls sideways");
    await snap(phone, "7-phone", { fullPage: true });
    await phone.tap("#start"); await phone.waitForTimeout(1500);
    const box = await (await phone.$("[data-b='7']")).boundingBox();
    const fire = (type, x, y) => phone.dispatchEvent("#pad", type, { pointerId: 5, clientX: x, clientY: y, bubbles: true });
    await fire("pointerdown", box.x + 5, box.y + 5);
    assert.ok(await phone.$eval("[data-b='7']", (e) => e.classList.contains("on")));
    await fire("pointerup", box.x + 5, box.y + 5);
    assert.ok(!await phone.$eval("[data-b='7']", (e) => e.classList.contains("on")));
    await snap(phone, "8-phone-playing"); await phone.context().close();
  });
  await page.context().close();
}

async function virtualBoy() {
  await step("Virtual Boy: plays, both eyes, second pad, viewers", async () => {
    const vb = await visit({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, "bloodyvb/");
    await vb.evaluate(() => document.fonts.ready); await snap(vb, "9-vb-start", { fullPage: true });
    assert.ok(new Set(await picture(vb)).size > 4);
    const left = await picture(vb); await vb.selectOption("#eye", "right"); assert.notEqual(left, await picture(vb));
    await vb.selectOption("#eye", "glasses"); assert.notEqual(left, await picture(vb)); await snap(vb, "10-vb-glasses");
    await vb.selectOption("#eye", "left"); assert.equal(left, await picture(vb));
    await vb.click("#start"); await vb.waitForTimeout(1500); const a = await frames(vb); await vb.waitForTimeout(1000);
    const ran = await frames(vb) - a; assert.ok(ran > 35 && ran < 65, `${ran} frames in a second`);
    await vb.keyboard.down("Space"); await vb.waitForTimeout(300); await vb.keyboard.up("Space");
    const before = await picture(vb); await vb.keyboard.down("Enter"); await vb.waitForTimeout(250); await vb.keyboard.up("Enter"); await vb.waitForTimeout(1500);
    assert.notEqual(before, await picture(vb), "start did nothing");
    await vb.keyboard.press("Digit1"); await vb.waitForTimeout(200); await vb.click("#t-saves"); assert.equal(await vb.$eval("[aria-label='load slot 1']", (e) => e.disabled), false);
    await vb.click("#t-tiles"); await vb.waitForTimeout(250); assert.match(await vb.textContent("#worlds"), /flat|affine|objects/);
    await vb.click("#t-memory"); await vb.waitForTimeout(250); assert.match(await vb.textContent("#hex"), /^05000000 /); await snap(vb, "11-vb-memory"); await vb.context().close();
    const phone = await visit({ ...devices["iPhone 14"], defaultBrowserType: undefined }, "bloodyvb/");
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls sideways");
    const pad = await (await phone.$$(".dpad"))[1].boundingBox();
    await phone.tap("#start"); await phone.dispatchEvent("#pad", "pointerdown", { pointerId: 3, clientX: pad.x + pad.width - 8, clientY: pad.y + pad.height / 2, bubbles: true });
    await snap(phone, "12-vb-phone", { fullPage: true });
  });
}

async function linux() {
  const has = (page, re, timeout = 30000) => page.waitForFunction((re) => new RegExp(re, "m").test(bloodylinux.terminal.screen), re, { timeout });
  const page = await visit({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, "bloodylinux/"), type = async (s) => { await page.keyboard.type(s); await page.keyboard.press("Enter"); };
  await step("Linux: boots to a shell and answers", async () => {
    await page.click("#start"); await has(page, "root@blood:~# *$"); await snap(page, "13-linux", { fullPage: true });
    await type("echo $((6 * 7)) | sed s/^/is:/"); await has(page, "^is:42$");
    await page.click("#try button"); await has(page, "mandel.lua[^]*root@blood:~# *$"); await snap(page, "14-linux-mandel");
  });
  await step("Linux: vi, top, Ctrl+C, scrolling back", async () => {
    await type("clear; vi hello"); await has(page, "^~"); await page.keyboard.type("iblood\nand guts"); await page.keyboard.press("Escape"); await page.waitForTimeout(300); await type(":wq"); await has(page, "root@blood:~# *$");
    await type("wc -w hello"); await has(page, "^3 hello$");
    await type("top"); await has(page, "%CPU"); await snap(page, "15-linux-top"); await page.keyboard.press("Control+c"); await has(page, "root@blood:~# *$");
    await type("clear; seq 1 200"); await has(page, "^200$"); await page.mouse.move(400, 500); await page.mouse.wheel(0, -1200); await page.waitForTimeout(200);
    assert.ok(await page.evaluate(() => document.querySelector("#terminal").scrollTop + document.querySelector("#terminal").clientHeight < document.querySelector("#terminal").scrollHeight - 100), "can't scroll back");
  });
  await step("Linux: save, restart, load, reload the page and load again", async () => {
    await type("clear; echo keep > /tmp/k"); await page.click("#save"); await page.waitForFunction(() => /^Saved/.test(document.querySelector("#toast").textContent));
    await page.click("#restart"); await has(page, "written in Blood[^]*root@blood:~# *$"); await type("clear; ls /tmp | wc -l"); await has(page, "^0$");
    await page.click("#load"); await page.waitForFunction(() => document.querySelector("#toast").textContent === "Loaded"); await type("clear; cat /tmp/k"); await has(page, "^keep$");
    await page.reload(); await page.waitForFunction(() => !document.querySelector("#load").disabled); await page.click("#load"); await page.waitForFunction(() => document.querySelector("#toast").textContent === "Loaded"); await type("clear; cat /tmp/k"); await has(page, "^keep$");
  });
  await step("Linux: pause, memory, power off and on", async () => {
    await page.click("#pause"); await page.waitForTimeout(700); const a = await page.evaluate(() => bloodylinux.status.instructions); await page.waitForTimeout(700); assert.equal(await page.evaluate(() => bloodylinux.status.instructions), a); await page.click("#pause");
    await page.click("#t-memory"); await page.waitForTimeout(700); assert.match(await page.textContent("#hex"), /^80000000 [^]*RISCV/); await snap(page, "16-linux-memory"); await page.click("#t-machine");
    await page.click("#terminal"); await type("poweroff"); await page.waitForSelector("#start:not([hidden])", { timeout: 20000 }); await page.click("#start"); await has(page, "written in Blood[^]*root@blood:~# *$");
  });
  await page.context().close();
  await step("Linux on a phone: fits, types, extra keys", async () => {
    const phone = await visit({ ...devices["iPhone 14"], defaultBrowserType: undefined }, "bloodylinux/");
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls sideways");
    await phone.tap("#start"); await has(phone, "root@blood:~# *$"); await phone.keyboard.insertText("stty siz"); await phone.keyboard.insertText("e\n"); await has(phone, "^24 48$");
    await phone.keyboard.insertText("cat\n"); await phone.tap("#ctrl"); await phone.keyboard.insertText("c"); await has(phone, "\\^C\\s+root@blood:~# *$");
    await phone.tap("[data-k=ArrowUp]"); await has(phone, "# cat *$"); await snap(phone, "17-linux-phone");
  });
}
