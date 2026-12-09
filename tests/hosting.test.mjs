import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), "utf8");

describe("Pages hosting hygiene & honest marketing copy", () => {
  test("1. _headers ships security headers and revalidate-every-time caching", () => {
    const headers = read("public/_headers");
    assert.match(headers, /^\/\*/m, "missing catch-all rule");
    assert.match(headers, /X-Content-Type-Options: nosniff/);
    assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
    assert.match(headers, /Cache-Control: public, max-age=0, must-revalidate/);
  });

  test("2. _redirects keeps the OAuth bridge and SPA fallback in place", () => {
    const redirects = read("public/_redirects");
    assert.match(redirects, /\/oauth\/callback\s+\/oauth\/callback\/index\.html\s+200/);
    assert.match(redirects, /\/s\/\*\s+\/index\.html\s+200/);
    assert.match(redirects, /\/u\/\*\s+\/index\.html\s+200/);
    assert.match(redirects, /\/\*\s+\/index\.html\s+200/);
    const oauthHtml = read("public/oauth/callback/index.html");
    assert.match(oauthHtml, /com\.bansify\.drive:\/oauth\/callback/);
  });

  test("3. robots.txt allows crawling and references the sitemap", () => {
    const robots = read("public/robots.txt");
    assert.match(robots, /User-agent: \*/);
    assert.match(robots, /Allow: \//);
    assert.match(robots, /Sitemap: https:\/\/drive\.bansify\.com\/sitemap\.xml/);
  });

  test("4. sitemap.xml only lists the public landing page on drive.bansify.com", () => {
    const sitemap = read("public/sitemap.xml");
    assert.match(sitemap, /<loc>https:\/\/drive\.bansify\.com\/<\/loc>/);
    assert.doesNotMatch(sitemap, /<loc>[^<]*\/u\//, "account slots must not be advertised");
  });

  test("5. manifest.json is valid, installable and honest", () => {
    const manifest = JSON.parse(read("public/manifest.json"));
    assert.equal(manifest.name, "Bansify Drive");
    assert.equal(manifest.short_name, "Bansify Drive");
    assert.equal(manifest.lang, "en");
    assert.equal(manifest.dir, "ltr");
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);
    assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
    const copy = `${manifest.name} ${manifest.description}`;
    for (const banned of ["Infinite", "serverless", "No backend"]) {
      assert.ok(!copy.includes(banned), `manifest still claims: ${banned}`);
    }
  });

  test("6. index.html title and description make no inflated claims", () => {
    const html = read("index.html");
    assert.match(html, /<title>Bansify Drive<\/title>/);
    for (const banned of ["Infinite", "serverless", "No backend"]) {
      assert.ok(!html.includes(banned), `index.html still claims: ${banned}`);
    }
  });

  test("7. metadata.json carries the current Bansify Accounts branding", () => {
    const metadata = JSON.parse(read("metadata.json"));
    assert.equal(metadata.name, "Bansify Drive");
    assert.match(metadata.description, /Bansify Account SSO/);
    assert.doesNotMatch(metadata.description, /Gothwad/);
  });
});
