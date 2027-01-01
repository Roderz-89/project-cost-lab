// Exercise the deferred consent script without contacting Google or adding a DOM dependency.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { applyAds } from "./ads.mjs";

const source = readFileSync(new URL("../js/ads.js", import.meta.url), "utf8");
const key = "pcl-advertising-mode";

function visit({ saved, gpc = false, blocked = false, pathname = "/", slot = true } = {}) {
  const elements = new Map();
  function find(selector) {
    if (!elements.has(selector)) elements.set(selector, {
      dataset: {}, attrs: new Map(),
      getAttribute(name) { return this.attrs.get(name); },
      setAttribute(name, value) { this.attrs.set(name, value); },
      hasAttribute(name) { return this.attrs.has(name); },
      addEventListener(name, fn) { this["on" + name] = fn; }
    });
    return elements.get(selector);
  }
  const dialog = Object.assign(find("dialog"), {
    open: false, showModal() { this.open = true; }, close() { this.open = false; },
    focus() {}, querySelector: find, querySelectorAll: () => []
  });
  const unit = Object.assign(find("slot"), { hidden: true, querySelector: find });
  const scripts = [];
  const window = { addEventListener() {} };
  const location = { hostname: "projectcostlab.co.uk", pathname, reload() { this.reloaded = true; } };
  vm.runInNewContext(source, {
    window, location, navigator: { globalPrivacyControl: gpc },
    localStorage: {
      getItem(k) { assert.equal(k, key); return saved; },
      setItem(k, value) { if (blocked) throw Error("Storage disabled"); saved = value; },
      removeItem() { saved = null; }
    },
    document: {
      createElement: tag => tag === "dialog" ? dialog : {},
      querySelector: find, querySelectorAll: () => slot ? [unit] : [],
      body: { appendChild() {} }, head: { appendChild(script) { scripts.push(script); } }
    }
  });
  const click = selector => find(selector).onclick({ preventDefault() {} });
  return { dialog, unit, scripts, window, location, click, saved: () => saved };
}

const first = visit();
assert(first.dialog.open);
assert.equal(first.scripts.length, 0);
first.click("[data-reject]");
assert.equal(first.saved(), "off");
assert(!first.dialog.open);
assert.equal(first.scripts.length, 0);
const returning = visit({ saved: "off" });
assert(!returning.dialog.open);
returning.click("[data-ads-consent]");
assert(returning.dialog.open);
returning.click('[role="switch"]');
returning.click("[data-save]");
assert.equal(returning.saved(), "google");
assert.equal(returning.scripts.length, 1);
assert.match(returning.scripts[0].src, /^https:\/\/pagead2\.googlesyndication\.com\//);
const { window, unit } = returning;
assert(unit.hidden);
assert.equal(window.adsbygoogle.pauseAdRequests, 1);
let notify;
window.__tcfapi = (_, version, fn) => { notify = fn; };
window.googlefc.callbackQueue[0].CONSENT_API_READY();
const record = { cmpStatus: "loaded", eventStatus: "tcloaded", tcString: "test",
  vendor: { consents: { 755: true } }, purpose: { consents: { 1: true } } };
notify(record, false);
notify({ ...record, vendor: {} }, true);
notify({ ...record, purpose: {} }, true);
notify({ ...record, eventStatus: "cmpuishown" }, true);
assert.equal(window.adsbygoogle.length, 0);
notify(record, true);
notify(record, true);
assert.equal(window.adsbygoogle.length, 1);
assert(!unit.hidden);
let reviews = 0;
window.googlefc.showRevocationMessage = () => { reviews++; };
returning.click("[data-ads-consent]");
returning.click("[data-review]");
assert.equal(reviews, 1);
assert(unit.hidden);
returning.click("[data-ads-consent]");
returning.click("[data-reject]");
assert.equal(returning.saved(), "off");
assert(returning.location.reloaded);
assert.equal(visit({ saved: "google", slot: false }).scripts.length, 0);
assert.equal(visit({ saved: "google", gpc: true }).scripts.length, 0);
for (const pathname of ["/privacy", "/cookies"]) assert(!visit({ pathname }).dialog.open);
const blocked = visit({ blocked: true });
blocked.click("[data-allow]");
assert.equal(blocked.scripts.length, 0);
blocked.click("[data-reject]");
assert(!blocked.dialog.open);

const config = { enabled: true, client: "ca-pub-0000000000000000", slots: { "after-result": "123" } };
const page = applyAds(readFileSync(new URL("../index.html", import.meta.url), "utf8"), config, "index.html");
assert.match(page, /data-slot="after-result" hidden><ins/);
assert.match(page, /<script src="\/js\/ads.js" defer>/);
assert.doesNotMatch(page, /<script[^>]+googlesyndication/);
assert.doesNotMatch(applyAds(page, { enabled: false }, "index.html"), /data-ads-consent|adsbygoogle|\/js\/ads.js/);
console.log("Consent checks passed for opt-in, rejection, Google permissions, withdrawal, privacy signals and storage failures.");
