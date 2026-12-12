"use strict";

const assert = require("node:assert/strict");
const base = process.env.BASE || "http://127.0.0.1:8788";

async function get(path) {
  const response = await fetch(new URL(path, base));
  assert.equal(response.status, 200, path + " should be served");
  return response;
}

(async () => {
  const html = await (await get("/app")).text();
  const stylesheet = html.match(/<link\b[^>]*href="([^"]*\/app\.css\?[^"]+)"/i);
  assert.ok(stylesheet, "app should link to its versioned stylesheet");
  const css = await get(new URL(stylesheet[1], base + "/app").pathname + new URL(stylesheet[1], base + "/app").search);
  assert.match(css.headers.get("content-type") || "", /text\/css/i);
  assert.ok((await css.text()).length > 0, "stylesheet should not be empty");
  for (const asset of ["mark.png", "logo.png", "favicon.png", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"]) {
    const image = await get("/assets/" + asset);
    assert.match(image.headers.get("content-type") || "", /image\/png/i);
  }
  const sw = await (await get("/sw.js")).text();
  assert.ok(sw.includes(stylesheet[1]), "service worker should cache the stylesheet version used by the app");
  console.log("App stylesheet, images and cache version are served");
})().catch(error => { console.error(error); process.exitCode = 1; });
