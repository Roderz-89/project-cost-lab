// Called from check.mjs using the same engine as the generated cost pages.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function checkExtension(read, calc) {
  const guide = read("guides/extension.html");
  const cost = read("costs/single-storey-extension.html");
  const copy = read("content/extension-quote-comparison.html").trim();
  assert(guide.includes(copy), "Rebuild the guide from the quote fragment");
  assert(cost.includes('href="/guides/extension#compare-quotes"') && copy.includes('id="compare-quotes"'));
  assert(read("index.html").includes('id="calculator"'));
  const file = "downloads/extension-quote-comparison-v1.xlsx";
  for (const page of [guide, cost]) {
    assert(page.includes(`href="/${file}" download`));
    const graph = JSON.parse(page.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1])["@graph"];
    const get = type => graph.find(item => item["@type"] === type);
    const article = get("Article");
    assert.equal(article.headline, page.match(/<h1>(.+?)<\/h1>/)[1]);
    assert.equal(article.description, page.match(/<meta name="description" content="([^"]+)"/)[1]);
    assert.equal(article.mainEntityOfPage, page.match(/rel="canonical" href="([^"]+)"/)[1]);
    assert.equal(get("BreadcrumbList").itemListElement.at(-1).item, article.mainEntityOfPage);
    assert(read("sitemap.xml").includes(`<loc>${article.mainEntityOfPage}</loc>\n    <lastmod>${article.dateModified}</lastmod>`));
    assert.equal(graph.find(n => n["@id"] === article.publisher["@id"]).name, "Tab Six Media");
    assert.equal(graph.find(n => n["@id"] === article.editor["@id"]).name, "Chris");
    const visible = page.split("<main")[1].replace(/<[^>]*>/g,"").replace(/\s+/g," ");
    for (const q of get("FAQPage").mainEntity) {
      assert(visible.includes(q.name) && visible.includes(q.acceptedAnswer.text), q.name);
    }
  }

  // Lock to the reviewed v1 example. Verify both sheets again before replacing the download.
  const bytes = readFileSync(new URL("../" + file, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "0db9c1575fe1ae17f98c9b2efa2350051f5bb40da4ff25e053819cc2d08a8e3d");
  const rows = [...copy.matchAll(/<tr><th scope="row">[^<]+<\/th>(.+?)<\/tr>/g)]
    .map(m => [...m[1].matchAll(/([+−]?)£([\d,]+)/g)].map(([, sign, n]) =>
      (sign === "−" ? -1 : 1) * Number(n.replaceAll(",", ""))));
  function quote(price, inclusive, drain, access, kitchen, fees) {
    const net = inclusive ? price / 1.2 : price;
    const contract = net + drain + access + kitchen;
    const subtotal = contract + fees;
    const gross = subtotal * 1.2;
    const reserve = gross * 0.1;
    return [net, drain, access, kitchen, contract, fees, subtotal, gross - subtotal, gross, reserve, gross + reserve];
  }
  const a = quote(60000, false, 2000 - 4000, 2000, 12000, 6000);
  const b = quote(90000, true, 0, 0, 0, 0);
  assert.deepEqual(rows, a.map((n,i) => [n,b[i]]));
  assert.deepEqual([a[10], b[10], a[10]-b[10]], [102960,99000,3960]);
  assert.equal(quote(60000,false,-2000,2000,9000,6000)[8], b[8]);
  assert.equal(b[8] - quote(60000,false,-2000,2000,8000,6000)[8], 1200);
  for (const n of [a[10]+750, b[10]+750, a[8]-b[8], a[10]-b[10]]) assert(copy.includes("£"+n.toLocaleString("en-GB")));

  const settings = {project:"ext_single", qty:20, spec:"mid", region:"yorks", access:"tight",
    occupied:"empty", listed:"no", addons:["kitchen_fit","fees"], vat:"std", contig:10};
  assert(copy.includes("/?p=ext_single&amp;q=20&amp;s=mid&amp;r=yorks&amp;a=tight&amp;o=empty&amp;l=no&amp;v=std&amp;c=10&amp;x=kitchen_fit,fees#calculator"));
  const result = calc(settings);
  const net = calc({...settings, vat:"ex", contig:0});
  const pennies = n => Math.round(n*100);
  assert.deepEqual([result.works.mid,...result.addons.map(x=>x.mid),net.total.mid].map(pennies),
    [5533200,1440000,553320,7526520]);
  for (const band of ["low","mid","high"]) {
    assert.equal(pennies(result.total[band]), pennies(net.total[band]*1.2*1.1));
    assert(copy.includes("£"+Math.round(result.total[band]).toLocaleString("en-GB")));
  }
  assert(result.total.low < result.total.mid && result.total.mid < result.total.high);
  const simple = calc({...settings, access:"easy", region:"uk", addons:[]});
  assert.equal(Math.round(simple.total.mid), 69960);
  assert(guide.includes("£69,960"));
  const typical = calc({...settings, access:"typical", region:"uk", occupied:"live_in", addons:[], vat:"ex", contig:0});
  const typicalMid = "£" + (Math.round(typical.total.mid / 10)*10).toLocaleString("en-GB");
  assert(guide.includes(typicalMid) && cost.includes(typicalMid));
  assert.equal(pennies(typical.total.mid), pennies(simple.rawMid*1.06*1.08));
  console.log("Extension quotes, VAT, reserve, workbook version, calculator bands and structured data passed");
}
