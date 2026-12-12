// Exercise the copyable HTML and optional site corpus in a real browser.
// The only allowed resources are these local files. Do not open or run graphs.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { decodeShareUrl, TYPE_META } from "../noodle-embed.mjs";

const { chromium } = await import(process.env.NANOODLE_PLAYWRIGHT
  ? pathToFileURL(resolve(process.env.NANOODLE_PLAYWRIGHT)).href : "playwright");
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const snippet = read("README.md").match(/```html\n([\s\S]*?)\n```/)[1];
const demo = read("demo.html");
const srcs = [...demo.matchAll(/<noodle-embed [^>]*src="([^"]+)"/g)].map(m => m[1]);
const pages = new Map([["/", snippet], ["/demo.html", demo], ["/noodle-embed.mjs", read("noodle-embed.mjs")]]);

async function siteExamples(site) {
  const data = path => JSON.parse(readFileSync(resolve(site, path), "utf8"));
  const samples = data("examples/gallery/samples.json");
  const paths = ["noodle-graph.json", "guide/greeting.json", "guide/fox-view.json"];
  for (const item of samples) {
    for (const version of [item, ...item.alternates || []]) paths.push("examples/gallery/" + version.workflow);
  }
  for (const name of ["teaching", "library", "field-notes", "community"]) {
    const dir = "examples/" + name;
    for (const file of readdirSync(resolve(site, dir))) {
      if (file.endsWith(".json") && file !== "catalog.json") paths.push(dir + "/" + file);
    }
  }
  assert.deepEqual((await decodeShareUrl(srcs[0])).graph, data("guide/greeting.json"));
  assert.deepEqual((await decodeShareUrl(srcs[1])).graph, data("examples/library/join-two-shots.json"));

  const examples = paths.map(path => {
    const payload = data(path);
    const prefix = payload.graph ? "/play#a=" : "/#g=";
    const url = "https://nanoodle.com" + prefix + gzipSync(JSON.stringify(payload)).toString("base64url");
    return { path, url, graph:payload.graph || payload };
  });
  const path = "scripts/fixtures/iron-verdict-open-url.txt";
  const url = readFileSync(resolve(site, path), "utf8").trim();
  examples.push({ path, url, graph:(await decodeShareUrl(url)).graph });
  return examples.map(({ path, url, graph }) => {
    for (const n of graph.nodes) assert(Object.hasOwn(TYPE_META, n.type), path + " missing label for " + n.type);
    return { path, url, count:graph.nodes.length, wires:graph.links.length };
  });
}

async function assertLayout(page, items, width) {
  const results = await page.locator("noodle-embed").evaluateAll(els => els.map(el => {
    const root = el.shadowRoot;
    const canvas = root.querySelector(".canvas");
    const bounds = canvas.getBoundingClientRect();
    const nodes = [...canvas.querySelectorAll(".node")].map(n => n.getBoundingClientRect());
    const clipped = nodes.some(n => n.top < bounds.top || n.bottom > bounds.bottom ||
      n.left < bounds.left || n.right > bounds.right);
    const overlap = nodes.some((a, i) => nodes.slice(i + 1).some(b =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
    const cutText = [...canvas.querySelectorAll(".lbl")].some(label =>
      label.scrollWidth > label.clientWidth || label.scrollHeight > label.clientHeight + 1);
    return {
      count:nodes.length, wires:canvas.querySelectorAll("svg path").length, clipped, overlap, cutText,
      steps:root.querySelectorAll("details li").length, url:root.querySelector(".open").href,
      overflow:root.querySelector(".frame").scrollWidth > el.clientWidth,
    };
  }));
  assert.equal(results.length, items.length);
  for (const [i, { path, count, wires, url }] of items.entries()) {
    const { url:actual, ...report } = results[i];
    assert(actual === url, path + " changed destination");
    assert.deepEqual(report, { count, wires, steps:count, clipped:false, overlap:false, cutText:false, overflow:false },
      path + " at " + width + "px");
  }
}

const origin = "http://127.0.0.1:8000";
const browser = await chromium.launch({ executablePath:process.env.NANOODLE_CHROMIUM });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !pages.has(url.pathname)) {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    return route.fulfill({ body:pages.get(url.pathname),
      contentType:url.pathname.endsWith(".mjs") ? "text/javascript" : "text/html; charset=utf-8" });
  });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height:900 });
    await page.goto(origin + "/");
    await page.locator(".canvas").waitFor();
    await assertLayout(page, [{ path:"README", count:3, wires:2, url:srcs[0] }], width);
    await page.goto(origin + "/demo.html");
    await page.locator("noodle-embed").nth(1).locator(".canvas").waitFor();
    assert.equal(await page.locator(".canvas").count(), 2);
    for (const [i, url] of srcs.entries()) assert.equal(await page.locator(".open").nth(i).getAttribute("href"), url);
    await page.locator("summary").first().click();
    assert.match(await page.locator("ol").first().innerText(), /Greeting.*From steps 1, 2/);
    assert.match(await page.locator(".err").innerText(), /shortcut/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  console.log("The README and demo work at phone and desktop widths.");
  if (process.env.NANOODLE_SITE) {
    const cases = await siteExamples(process.env.NANOODLE_SITE);
    for (let i = 0; i < cases.length; i += 24) {
      const batch = cases.slice(i, i + 24);
      await page.evaluate(items => {
        document.body.replaceChildren();
        for (const { url } of items) {
          const el = document.createElement("noodle-embed");
          el.setAttribute("src", url);
          document.body.append(el);
        }
      }, batch);
      await page.waitForFunction(() => [...document.querySelectorAll("noodle-embed")].every(el =>
        el.shadowRoot?.querySelector(".canvas")));
      for (const width of [280, 320, 640, 930]) {
        await page.evaluate(async w => {
          for (const host of document.querySelectorAll("noodle-embed")) host.style.width = w + "px";
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }, width);
        await assertLayout(page, batch, width);
      }
    }
    console.log(cases.length + " workflow previews passed at all four widths.");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
