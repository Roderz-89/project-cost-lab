/*
 * Project Cost Lab — ad units and consent link. Loaded only when config/ads.json has enabled=true.
 * Fills each reserved <ins class="adsbygoogle"> once, and lets the footer link re-open
 * Google's consent message (Google-certified CMP set up in AdSense > Privacy & messaging).
 */
(function () {
  "use strict";
  var q = (window.adsbygoogle = window.adsbygoogle || []);
  Array.prototype.forEach.call(document.querySelectorAll("ins.adsbygoogle:not([data-adsbygoogle-status])"), function () { q.push({}); });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-ads-consent]");
    if (!a) return;
    // If the CMP failed to load, the real /cookies link remains usable.
    const fc = window.googlefc;
    if (!fc || typeof fc.showRevocationMessage !== "function") return;
    try {
      fc.showRevocationMessage();
      e.preventDefault();
    } catch (err) { /* Keep the normal link as a fallback. */ }
  });
})();
