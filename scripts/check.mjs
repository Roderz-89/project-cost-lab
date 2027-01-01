#!/usr/bin/env node
// Project Cost Lab — pre-deploy checks. Usage: node scripts/check.mjs
// Calculator (57 projects, knobs move the band, no NaN), news data + pages,
// nav/footer links, CSP hashes (fixed policy in _headers), no ad code, ads.txt unchanged,
// internal links, assets-only config (_redirects single-hop 301s, _headers, 404.html, wrangler.jsonc).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { checkExtension } from "./check-extension.mjs";
import "./check-regional-fees.mjs";
import "./check-ads-consent.mjs";
import { generate, canonicalOf } from "./build-static-config.mjs";
import { ADS_TXT_OFF, applyAds } from "./ads.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const r = (p) => readFileSync(join(ROOT, p), "utf8");
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.error("FAIL " + msg); } return cond; };

// ---- calculator -----------------------------------------------------------
const ctx = { window: {}, document: { addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } }, console };
vm.createContext(ctx);
for (const f of ["js/data.js", "js/projects-a.js", "js/projects-b.js", "js/app.js"]) vm.runInContext(r(f), ctx, { filename: f });
const PCL = ctx.window.PCL, L = ctx.window.ProjectCostLab;
const ids = Object.keys(PCL.PROJECTS);
ok(ids.length === 57, `expected 57 projects, got ${ids.length}`);
const base = { region: "uk", spec: "mid", access: "typical", occupied: "live_in", listed: "no", vat: "std", contig: 10, addons: [] };
const run = (o) => L.calc(Object.assign({}, base, o));
const nums = (x) => [x.total.low, x.total.mid, x.total.high, x.works.low, x.works.mid, x.works.high];
let nan = 0, combos = 0, inlineChecked = 0;
for (const id of ids) for (const spec of Object.keys(PCL.SPEC)) for (const region of Object.keys(PCL.REGIONS)) for (const vat of Object.keys(PCL.VAT_RATES)) {
  const x = run({ project: id, spec, region, vat, addons: PCL.PROJECTS[id].addons || [] });
  combos++; if (nums(x).some((v) => !Number.isFinite(v))) nan++;
  if (!(x.total.low <= x.total.mid && x.total.mid <= x.total.high)) nan++;
}
ok(nan === 0, `${nan} NaN/disordered bands across ${combos} combinations`);
const mid = (o) => run(Object.assign({ project: "ext_single", qty: 20 }, o)).total.mid;
const m0 = mid({});
const regions = Object.keys(PCL.REGIONS), specs = Object.keys(PCL.SPEC), access = Object.keys(PCL.ACCESS), occ = Object.keys(PCL.OCCUPIED);
const knobs = {
  qty: mid({ qty: 30 }), spec: mid({ spec: specs.find((s) => s !== "mid") }), region: mid({ region: regions.find((k) => PCL.REGIONS[k] !== PCL.REGIONS.uk) }),
  access: mid({ access: access.find((k) => k !== "typical") }), occupied: mid({ occupied: occ.find((k) => k !== "live_in") }), listed: mid({ listed: "yes" }),
  vat: mid({ vat: "zero" }), contig: mid({ contig: 20 }), addons: mid({ addons: ["steel"] }),
};
for (const [k, v] of Object.entries(knobs)) ok(Number.isFinite(v) && Math.abs(v - m0) > 1, `knob ${k} did not move the band (${m0} -> ${v})`);
console.log(`calculator: ${ids.length} projects, ${combos} combinations, 0 NaN expected (got ${nan}); knobs moved: ${Object.keys(knobs).join(", ")}`);

// ---- pages ----------------------------------------------------------------
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => {
  const p = d ? `${d}/${f}` : f;
  if ([".git", "node_modules", ".wrangler", "content", "scripts", "config"].includes(f)) return [];
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : p.endsWith(".html") ? [p] : [];
});
const pages = walk("");
const news = JSON.parse(r("content/news.json"));
const ADS = JSON.parse(r("config/ads.json"));
const headersFile = r("_headers");
const cspLine = (headersFile.match(/^  Content-Security-Policy: (.+)$/m) || [])[1] || "";
const scriptSrc = (cspLine.match(/(?:^|; )script-src ([^;]+)/) || [])[1] || "";
const hashes = new Set([...scriptSrc.matchAll(/'(sha256-[^']+)'/g)].map((m) => m[1]));
const sha = (s) => "sha256-" + createHash("sha256").update(s, "utf8").digest("base64");
const resolve = (href) => {
  let p = href.split("#")[0].split("?")[0];
  if (p === "" || p === "/") return existsSync(join(ROOT, "index.html"));
  if (p.endsWith("/")) return existsSync(join(ROOT, p, "index.html"));
  return existsSync(join(ROOT, p + ".html")) || existsSync(join(ROOT, p)) || existsSync(join(ROOT, p, "index.html"));
};
for (const [name, html] of pages.map((p) => [p, r(p)])) {
  if (!html.includes('class="site-header"')) continue;
  ok(/<nav id="nav">[\s\S]*?<a href="\/news"[^>]*>News<\/a>[\s\S]*?<\/nav>/.test(html), `${name}: News missing from main nav`);
  ok(/<li><a href="\/news">News<\/a><\/li>/.test(html), `${name}: News missing from footer`);
  if (!ADS.enabled) ok(!/adsbygoogle|googlesyndication|pagead|ca-pub-|\bpub-\d/i.test(html.replace(/<!-- ads-on[\s\S]*?ads-on -->/g, "")), `${name}: ad code found while config/ads.json has enabled=false`);
  ok(applyAds(html, ADS, name) === html, `${name}: out of step with config/ads.json — run node scripts/ads.mjs`);
  ok(!/<script[^>]+googlesyndication/.test(html), name + ": Google must only load after the local choice");
  ok((html.match(/data-ads-consent/g) || []).length === Number(ADS.enabled), name + ": incorrect cookie settings link count");
  ok(!/consent\.js|data-pcl-prefs/.test(html), `${name}: old consent banner reference left`);
  if (name !== "404.html") ok(/<meta property="og:title"/.test(html) && /<meta property="og:image" content="https:\/\/projectcostlab\.co\.uk\/og\/[a-z0-9-]+\.png">/.test(html), `${name}: Open Graph tags missing — run node scripts/seo.mjs`);
  const decoded = html.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, n) => String.fromCharCode(n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : Number(n))).replace(/&(?:nbsp|ensp|emsp);/gi, " ");
  ok(!/rodway[\s_+.-]*labs/i.test(decoded), name + ": legacy publisher");
  const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0] || "";
  ok(footer.includes('Part of</span><img src="/brand/tab-six-media-2c-01.png" alt="Tab Six Media"') && (footer.match(/alt="Tab Six Media"/g)||[]).length===1 && !/Chris/.test(footer), `${name}: incorrect publisher footer or editor in footer`);
  ok(existsSync(join(ROOT,"brand/tab-six-media-2c-01.png")), "publisher logo missing");
  ok(html.includes('<img class="mark" src="/brand/pcl-mark.svg" alt="" width="36" height="36">') && footer.includes('<img class="mark" src="/brand/pcl-mark-reverse.svg" alt="" width="32" height="32">'), name + ": shared site marks missing");
  ok(!html.includes('<svg class="mark"') && !/#062e62/i.test(html), name + ": legacy site mark or theme");
  ok(existsSync(join(ROOT,"brand/pcl-mark.svg")) && existsSync(join(ROOT,"brand/pcl-mark-reverse.svg")), "site mark assets missing");

  if (/^(costs|news)\/.+\.html$/.test(name) && !name.includes("/page/")) ok(html.includes('Editor: <a href="/about#editorial-policy">Chris</a>'), name + ": editor credit absent");
  if(name!=="404.html") {
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
    const org=graph.find(x=>x["@id"]==="https://projectcostlab.co.uk/#org");
    const person=graph.filter(x=>x["@type"]==="Person" && x.name==="Chris");
    ok(org?.name==="Tab Six Media" && org.founder?.["@id"]===person[0]?.["@id"] && person.length===1 && org.logo?.width===700 && org.logo?.height===218 && org.logo?.url.endsWith("/brand/tab-six-media-2c-01.png"), `${name}: publisher/founder/logo schema mismatch`);
    for(const work of graph.filter(x=>["Article","WebApplication","SoftwareApplication"].includes(x["@type"]))) ok(work.editor?.["@id"]===person[0]?.["@id"], `${name}: editor schema absent`);
  }
  // "Not a quote" banner only on pages with a working calculator (they load js/app.js)
  ok(html.includes('class="not-quote"') === /src="\/?js\/app\.js"/.test(html), `${name}: "Not a quote" banner should appear only on calculator pages`);
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) { inlineChecked++; ok(hashes.has(sha(m[1])), `${name}: inline script hash not in CSP`); }
  for (const m of html.matchAll(/\son(?:click|load|change|input|submit)="([^"]*)"/g)) { inlineChecked++; ok(hashes.has(sha(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"))), `${name}: inline handler hash not in CSP`); }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { ok(false, `${name}: invalid JSON-LD`); } }
  for (const m of html.matchAll(/href="(\/[^"]*)"/g)) {
    if (/^\/(css|js|fonts|brand)\//.test(m[1]) || /\.(ico|svg|png|webmanifest|xml|txt)$/.test(m[1])) continue;
    ok(resolve(m[1]), `${name}: broken internal link ${m[1]}`);
  }
}

// ---- news -----------------------------------------------------------------
const sm = r("sitemap.xml");
ok(existsSync(join(ROOT, "news.html")) && sm.includes("<loc>https://projectcostlab.co.uk/news</loc>"), "/news page or sitemap entry missing");
for (const p of news.posts) {
  const f = `news/${p.slug}.html`;
  if (!ok(existsSync(join(ROOT, f)), `${f} missing — run node scripts/build-news.mjs`)) continue;
  const h = r(f);
  ok(sm.includes(`<loc>https://projectcostlab.co.uk/news/${p.slug}</loc>`), `${p.slug} not in sitemap`);
  ok(h.includes("← All news") && h.includes("More from News") && /Published <time[^>]*>[^<]+<\/time> · Last updated/.test(h), `${p.slug}: back link / More from News / dates line missing`);
  ok(/"@type":"Article"/.test(h) && h.includes('"name":"Tab Six Media"'), `${p.slug}: Article JSON-LD with Tab Six Media publisher missing`);
  ok(/Illustrative only/.test(h) && /not a quote/i.test(h), `${p.slug}: disclaimer / not-a-quote wording missing`);
  ok(r(`content/news/${p.slug}.html`) && h.includes(r(`content/news/${p.slug}.html`).trim().split("\n")[0].trim()), `${p.slug}: page out of date — run node scripts/build-news.mjs`);
  ok([r("news.html"), ...(existsSync(join(ROOT, "news/page")) ? readdirSync(join(ROOT, "news/page")).map((f) => r(`news/page/${f}`)) : [])].some((h) => h.includes(`href="/news/${p.slug}"`)), `${p.slug}: not listed on /news or /news/page/N`);
}
ok(r("guides/index.html").includes('class="latest-news"'), "Latest news line missing on /guides/");

// ---- news pagination: 12 per page, newest first, every post reachable once ----
{
  const PER = 12;
  const sorted = [...news.posts].sort((a, b) => (b.date + b.updated).localeCompare(a.date + a.updated));
  const total = Math.max(1, Math.ceil(sorted.length / PER));
  const file = (n) => (n === 1 ? "news.html" : `news/page/${n}.html`);
  const path = (n) => (n === 1 ? "/news" : `/news/page/${n}`);
  const seen = [];
  for (let n = 1; n <= total; n++) {
    if (!ok(existsSync(join(ROOT, file(n))), `${file(n)} missing — run node scripts/build-news.mjs`)) continue;
    const h = r(file(n));
    const cards = [...h.matchAll(/<article class="post-card">[\s\S]*?<h2><a href="\/news\/([a-z0-9-]+)">/g)].map((m) => m[1]);
    const want = sorted.slice((n - 1) * PER, n * PER).map((p) => p.slug);
    ok(cards.length <= PER && JSON.stringify(cards) === JSON.stringify(want), `${path(n)}: expected posts ${want.join(",")} got ${cards.join(",")}`);
    seen.push(...cards);
    ok(h.includes(`<link rel="canonical" href="https://projectcostlab.co.uk${path(n)}">`) && h.includes('<meta name="robots" content="index, follow">'), `${path(n)}: canonical/robots wrong`);
    const hasNav = h.includes('<nav class="pagination" aria-label="News pages">');
    ok(hasNav === (total > 1), `${path(n)}: pagination nav ${hasNav ? "present with one page" : "missing"}`);
    if (total > 1) {
      for (let k = 1; k <= total; k++) ok(h.includes(`href="${path(k)}"`), `${path(n)}: no link to ${path(k)}`);
      ok((h.match(/aria-current="page" aria-label="Page \d+/g) || []).length === 1 && h.includes(`aria-current="page" aria-label="Page ${n},`), `${path(n)}: current page marker wrong`);
      ok(n === 1 ? !h.includes('rel="prev"') : h.includes(`href="${path(n - 1)}" rel="prev"`), `${path(n)}: Previous link wrong`);
      ok(n === total ? !h.includes('rel="next"') : h.includes(`href="${path(n + 1)}" rel="next"`), `${path(n)}: Next link wrong`);
    }
    ok(n === 1 ? h.includes("About this section") : !h.includes("About this section") && h.includes(`<title>News — page ${n} | Project Cost Lab</title>`) && h.includes(`<h1>News — page ${n}</h1>`), `${path(n)}: page-1-only sections / title / heading wrong`);
    if (n > 1) ok(sm.includes(`<loc>https://projectcostlab.co.uk${path(n)}</loc>`), `${path(n)} not in sitemap`);
  }
  ok(seen.length === sorted.length && new Set(seen).size === sorted.length, `pagination: ${seen.length} cards for ${sorted.length} posts (each must appear exactly once)`);
  const extra = existsSync(join(ROOT, "news/page")) ? readdirSync(join(ROOT, "news/page")).filter((f) => !(/^\d+\.html$/.test(f) && +f.slice(0, -5) >= 2 && +f.slice(0, -5) <= total)) : [];
  ok(extra.length === 0, `stale news/page files: ${extra.join(", ")}`);
  ok(!existsSync(join(ROOT, "news/page/1.html")), "news/page/1.html must not exist (/news/page/1 redirects to /news)");
  const smPages = [...sm.matchAll(/<loc>https:\/\/projectcostlab\.co\.uk\/news\/page\/(\d+)<\/loc>/g)].map((m) => +m[1]);
  ok(smPages.every((k) => k >= 2 && k <= total) && smPages.length === total - 1, `sitemap news pages wrong: ${smPages.join(",")}`);
  ok(!news.posts.some((p) => p.slug === "page"), 'post slug "page" is reserved');
  ok(/^\/news\/page\/1 \/news 301$/m.test(r("_redirects")), "_redirects: /news/page/1 -> /news 301 missing");
  console.log(`news pagination: ${sorted.length} posts over ${total} page(s), ${PER} per page, all reachable`);
}

// ---- assets-only config: _redirects, _headers, 404.html, wrangler.jsonc ----------
{
  const g = generate();
  ok(Object.entries(g.files).every(([f, t]) => r(f) === t), "_redirects/_headers/csp.mjs/wrangler.jsonc out of date — run node scripts/build-static-config.mjs");
  // CSP-nonce Worker: worker.js exists, sets the nonce only on text/html, wrangler runs it first only on page paths
  const wj = r("worker.js");
  ok(/env\.ASSETS\.fetch\(request\)/.test(wj) && /crypto\.getRandomValues/.test(wj) && /text\/html/.test(wj) && /'nonce-\$\{n\}'/.test(wj) && /headers\.set\("Content-Security-Policy"/.test(wj), "worker.js: must fetch ASSETS and set (not append) a nonce CSP on text/html only");
  ok(/csp\.mjs/.test(r(".assetsignore")) && /worker\.js/.test(r(".assetsignore")), ".assetsignore must exclude worker.js and csp.mjs");
  const wr = r("wrangler.jsonc");
  ok(/"main"\s*:\s*"worker\.js"/.test(wr) && /"binding"\s*:\s*"ASSETS"/.test(wr) && !/"run_worker_first"\s*:\s*true/.test(wr), "wrangler.jsonc: main/binding missing or run_worker_first is true");
  ok(/"name"\s*:\s*"projectcostlab"/.test(wr) && /"workers_dev"\s*:\s*false/.test(wr) && /"not_found_handling"\s*:\s*"404-page"/.test(wr) && /"html_handling"\s*:\s*"auto-trailing-slash"/.test(wr) && /"directory"\s*:\s*"\."/.test(wr), "wrangler.jsonc: name / workers_dev / assets settings wrong");
  const pats = g.workerPaths; ok(pats.length <= 100, `run_worker_first: ${pats.length} entries (limit 100)`);
  const rx = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  const pos = pats.filter((p) => !p.startsWith("!")).map(rx), neg = pats.filter((p) => p.startsWith("!")).map((p) => rx(p.slice(1)));
  const runsWorker = (u) => pos.some((x) => x.test(u)) && !neg.some((x) => x.test(u));
  const canonAll = g.pages.map(canonicalOf);
  for (const c of canonAll) ok(runsWorker(c), `run_worker_first: page ${c} would not get a nonce`);
  for (const l of r("_redirects").split("\n").filter((l) => l && !l.startsWith("#"))) ok(!runsWorker(l.split(" ")[0]), `run_worker_first: redirect source ${l.split(" ")[0]} would invoke the Worker`);
  const statics = ["/robots.txt", "/sitemap.xml", "/ads.txt", "/172c144d61e909c3028ccfafcee73684.txt", "/BingSiteAuth.xml", "/favicon.ico", "/site.webmanifest", "/404.html"];
  for (const d of ["css", "js", "fonts", "brand"]) if (existsSync(join(ROOT, d))) for (const f of readdirSync(join(ROOT, d))) statics.push(`/${d}/${f}`);
  for (const u of statics) ok(!runsWorker(u), `run_worker_first: static ${u} would invoke the Worker`);
  // CSP: fixed, no nonce, no unsafe-inline/eval in script-src, no ad domains, every inline script hashed
  ok(cspLine && !/nonce-/.test(cspLine) && !/'unsafe-inline'|'unsafe-eval'/.test(scriptSrc) && (ADS.enabled || !/google|doubleclick|adservice|syndication/i.test(cspLine)), "_headers: CSP missing, uses a nonce, unsafe script-src or ad domains while ads are off");
  ok(/static\.cloudflareinsights\.com/.test(scriptSrc) && /connect-src[^;]*cloudflareinsights\.com/.test(cspLine), "_headers: CSP must allow the Cloudflare Web Analytics beacon");
  ok(hashes.size === g.scriptHashes.length && g.scriptHashes.every((h) => hashes.has(h)), "_headers: CSP script hashes do not exactly match the inline scripts/handlers");
  for (const h of ["Strict-Transport-Security: max-age=31536000", "X-Content-Type-Options: nosniff", "Referrer-Policy: strict-origin-when-cross-origin", "Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()", "X-Frame-Options: SAMEORIGIN", "Cache-Control: public, max-age=0, must-revalidate"])
    ok(new RegExp("^/\\*\\n(?:  .+\\n)*  " + h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "m").test(headersFile), `_headers: /* block missing ${h}`);
  ok(!/X-Robots-Tag:\s*noindex/i.test(headersFile.split(/\n\n/)[0]) && !/^\/\*\n(?:  .+\n)*  X-Robots-Tag/m.test(headersFile), "_headers: site-wide X-Robots-Tag would deindex the site");
  // _redirects: every rule 301, target is a canonical page, no chains, no loops, limits respected
  const lines = r("_redirects").split("\n").filter((l) => l && !l.startsWith("#"));
  const canon = new Set(g.pages.map(canonicalOf));
  const sources = new Set();
  for (const l of lines) {
    const [from, to, code, ...rest] = l.split(/\s+/);
    ok(code === "301" && rest.length === 0 && from.startsWith("/") && !from.includes("*") && !from.includes(":"), `_redirects: bad rule "${l}"`);
    ok(canon.has(to), `_redirects: ${from} -> ${to} is not a canonical page`);
    ok(!sources.has(from), `_redirects: duplicate source ${from}`); sources.add(from);
    ok(l.length <= 1000, `_redirects: rule over 1,000 chars`);
  }
  for (const c of canon) ok(!sources.has(c), `_redirects: canonical ${c} is itself redirected (loop/chain)`);
  ok(lines.length <= 2000, `_redirects: ${lines.length} static rules (limit 2,000)`);
  for (const f of g.pages) { const c = canonicalOf(f); const v = c === "/" ? ["/index.html"] : c.endsWith("/") ? [c.slice(0, -1), c + "index.html"] : [c + ".html", c + "/"]; for (const x of v) ok(sources.has(x), `_redirects: ${x} -> ${c} missing`); }
  // 404 page: noindex meta, not in sitemap, has the header/footer
  const nf = r("404.html");
  ok(nf.includes('<meta name="robots" content="noindex">') && nf.includes("Page not found") && nf.includes('class="site-header"'), "404.html: noindex meta / content missing");
  ok(!sm.includes("/404"), "sitemap lists the 404 page");
  for (const f of g.pages) ok(!r(f).includes('content="noindex'), `${f}: noindex on an indexable page`);
  console.log(`static+nonce: ${lines.length} single-hop 301s (none invoke the Worker), fixed CSP ${g.scriptHashes.length} hash(es), Worker on ${g.workerPaths.length} run_worker_first patterns covering all ${g.pages.length} pages, statics skip it, 404.html noindex`);
}

// ---- ads.txt (must match config/ads.json) -------------------------------------
const ads = createHash("sha256").update(readFileSync(join(ROOT, "ads.txt"))).digest("hex");
if (!ADS.enabled) ok(r("ads.txt") === ADS_TXT_OFF && ads === "1d8eb929e531b81f3b0c9f4849c988c43ae14df823a4e1494bde9dc8a5748c66", `ads.txt must authorise no seller while ads are off (sha256 ${ads})`);
else ok(r("ads.txt").includes(`google.com, ${ADS.client.replace("ca-", "")}, DIRECT, f08c47fec0942fa0`), "ads.txt does not list the AdSense publisher from config/ads.json");

// ---- /costs pages --------------------------------------------------------------
{
  const costs = JSON.parse(r("content/costs.json"));
  const map = (r("js/data.js").match(/"COST_PAGES":(\{[^}]*\})/) || [])[1];
  ok(map && JSON.stringify(JSON.parse(map)) === JSON.stringify(Object.fromEntries(costs.pages.map((p) => [p.id, p.slug]))), "js/data.js COST_PAGES out of step — run node scripts/build-costs.mjs");
  for (const p of costs.pages) {
    const f = `costs/${p.slug}.html`;
    if (!ok(existsSync(join(ROOT, f)), `${f} missing — run node scripts/build-costs.mjs`)) continue;
    const h = r(f);
    ok(h.includes(`data-project="${p.id}"`) && h.includes('id="pc-result"'), `${f}: calculator not preloaded with ${p.id}`);
    ok(sm.includes(`<loc>https://projectcostlab.co.uk/costs/${p.slug}</loc>`), `${f}: not in sitemap`);
    ok(r("projects.html").includes(`href="/costs/${p.slug}"`), `${f}: not linked from /projects`);
    ok(r("index.html").includes(`href="/costs/${p.slug}"`), `${f}: not linked from the home page`);
    ok(/"@type":"BreadcrumbList"/.test(h) && /"@type":"Article"/.test(h), `${f}: Article/BreadcrumbList JSON-LD missing`);
    ok(existsSync(join(ROOT, `og/${p.slug}.png`)), `og/${p.slug}.png missing — run python3 scripts/og-images.py`);
    // the summary figure must equal the calculator at the stated settings
    const x = L.calc({ project: p.id, qty: p.sizes ? p.sizes[1] : PCL.PROJECTS[p.id].defaultQty, region: "uk", spec: "mid", access: "typical", occupied: "live_in", listed: "no", vat: "ex", contig: 0, addons: [] });
    const r10 = (n) => "£" + (Math.round(n / 10) * 10).toLocaleString("en-GB");
    ok(h.includes(`<p class="cost-summary-fig">${r10(x.total.low)} – ${r10(x.total.high)}</p>`), `${f}: summary band does not match the calculator — rebuild`);
  }
  console.log(`costs: ${costs.pages.length} pages, each preloaded, in sitemap, linked from /projects and home, figures match calc()`);
}

console.log(`pages checked: ${pages.length} (incl. 404.html); news posts: ${news.posts.length}; inline scripts/handlers hash-checked: ${inlineChecked}; ads.txt sha256 ${ads.slice(0, 12)}…`);
if (fails) { console.error(`${fails} check(s) failed`); process.exit(1); }
checkExtension(r, L.calc);
if (!r("contact.html").includes('href="mailto:hello@projectcostlab.co.uk"')) throw Error("Contact link missing");

const logo=readFileSync(join(ROOT,"brand/tab-six-media-2c-01.png"));
if (logo.readUInt32BE(16)!==700 || logo.readUInt32BE(20)!==218) throw new Error("Publisher logo dimension mismatch");
console.log("All checks passed.");
