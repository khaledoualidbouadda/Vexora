"use strict";

// Exercise the worker with a D1-shaped store and a new isolate per deployment.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const workerPath = require.resolve("../server/worker.js");
const appHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");

function database(flags) {
  return {
    prepare(sql) {
      return {
        bind() { return this; },
        async run() { return {}; },
        async all() {
          if (sql === "SELECT k, v FROM flags") {
            return { results: Object.entries(flags).map(([k, v]) => ({ k, v })) };
          }
          return { results: [] };
        }
      };
    },
    async batch() { return []; },
    async exec() {}
  };
}

async function checkDeployment(flags, sha, expectedMaint) {
  delete require.cache[workerPath];
  const worker = require(workerPath);
  const env = {
    DB: database(flags),
    CF_PAGES_COMMIT_SHA: sha,
    ASSETS: { async fetch() { return new Response(appHtml); } }
  };
  const request = url => worker.fetch(new Request("https://example.test" + url), env, {});
  const health = await request("/api/health");
  assert.equal(health.status, 200);
  assert.equal((await health.json()).maint, expectedMaint);
  const app = await request("/app");
  assert.equal(app.status, expectedMaint ? 503 : 200);
  const html = await app.text();
  assert.ok(expectedMaint ? html.includes("Scheduled maintenance") : html.includes('id="vChart"'));
  const features = await request("/api/features");
  assert.equal(features.status, expectedMaint ? 503 : 200);
  if (expectedMaint) assert.equal((await features.json()).error, "maintenance");
}

(async () => {
  await checkDeployment({}, "first-deployment", 0);
  await checkDeployment({ maint: "0", openedFor: "old-deployment" }, "new-deployment", 0);
  await checkDeployment({ maint: "1", openedFor: "old-deployment" }, "new-deployment", 1);
  await checkDeployment({ maint: "0", openedFor: "old-deployment" }, "another-deployment", 0);
  console.log("Maintenance deployment checks passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
