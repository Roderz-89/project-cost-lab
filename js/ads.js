/* Project Cost Lab — the local choice controls loading Google's service.
 * Only a separate, completed Google consent record can enable ad units.
 * This script is deferred and included only when config/ads.json is enabled.
 */
(function () {
  "use strict";

  const key = "pcl-advertising-mode";
  const gpc = navigator.globalPrivacyControl === true;
  const account = document.querySelector('meta[name="google-adsense-account"]');
  const slots = document.querySelectorAll(".ad-slot");
  const eligible = account && slots.length && location.hostname === "projectcostlab.co.uk" &&
    navigator.cookieEnabled !== false;
  let scriptRequested = false;
  let googleReady = false;
  let permitted = false;
  let mode = readMode();

  function readMode() {
    try {
      const value = localStorage.getItem(key);
      if (value === "off" || value === "google") return value;
    } catch { /* Storage may be blocked. */ }
    return null;
  }

  function remember(value) {
    try {
      localStorage.setItem(key, value);
      if (readMode() === value) return true;
    } catch { /* Fall back to this page only. */ }
    try { localStorage.removeItem(key); } catch { /* Avoid reusing an old choice. */ }
    return false;
  }

  if (gpc) {
    if (mode !== "off") remember("off");
    mode = "off";
  }

  const dialog = document.createElement("dialog");
  if (typeof dialog.showModal !== "function") return; // Footer still links to /cookies.
  dialog.className = "advertising-choice";
  dialog.autofocus = true;
  dialog.setAttribute("aria-labelledby", "choice-title");
  dialog.setAttribute("aria-describedby", "choice-description");
  dialog.innerHTML = `
    <div class="choice-body">
      <h2 id="choice-title"></h2>
      <div id="choice-description">
        <div data-main>
          <p>You can estimate project costs without ads. If you allow Google’s script, Google receives your
            IP address and browser details. It may ask about cookies, personalised ads and ad measurement
            or use a saved choice.</p>
          <p>Ads stay off until Google confirms permission. You can decline here or with Google and change
            your mind in <strong>Cookie settings</strong>.
            <a href="https://policies.google.com/technologies/partner-sites" target="_blank"
              rel="noopener noreferrer">How Google uses data</a></p>
        </div>
        <p data-options>Allow Google’s script on pages with ad spaces. Personalised ads need separate consent.</p>
        <p data-gpc>Your browser has opted out. Google’s script and ads are off.
          You can still use the cost calculator and all our project guides.</p>
      </div>
      <div data-options>
        <p data-summary></p>
        <button type="button" class="choice-button choice-outline" data-review>Review Google consent choices</button>
        <div class="choice-settings">
          <div>
            <div><strong>Strictly necessary</strong>
              <p>Cloudflare may set security cookies. We remember your choice in this browser.</p></div>
            <span>Always on</span>
          </div>
          <div>
            <div><strong id="service-label">Google consent service</strong>
              <p id="service-description">Switching this off stops ads here. Your saved Google choices stay the same.</p></div>
            <button type="button" role="switch" aria-checked="false" aria-labelledby="service-label"
              aria-describedby="service-description"></button>
          </div>
        </div>
      </div>
      <p class="choice-note">Your choice applies only to Project Cost Lab. Read our
        <a href="/privacy">privacy policy</a> and <a href="/cookies">cookie policy</a>.</p>
    </div>
    <div class="choice-actions">
      <p role="status"></p>
      <button type="button" class="choice-button choice-outline" data-main data-manage>Manage preferences</button>
      <button type="button" class="choice-button" data-reject>Reject non-essential</button>
      <button type="button" class="choice-button" data-main data-allow>Allow Google’s script</button>
      <button type="button" class="choice-button choice-outline" data-options data-save>Save choices</button>
      <button type="button" class="choice-back" data-options data-back>Back</button>
      <button type="button" class="choice-button" data-gpc>Done</button>
    </div>`;
  document.body.appendChild(dialog);

  const find = selector => dialog.querySelector(selector);
  const toggle = find('[role="switch"]');
  const review = find("[data-review]");
  const reject = find("[data-reject]");
  const status = find('[role="status"]');
  let options = false;

  function updateControls() {
    review.hidden = mode !== "google" || !googleReady ||
      typeof window.googlefc?.showRevocationMessage !== "function";
    find("[data-summary]").textContent = mode !== "google" ? "Google’s script and ads are off." :
      !eligible ? "The service is enabled, but it doesn’t run on this page." :
      permitted ? "Google has confirmed permission." : "The service is enabled. Ads are paused.";
  }

  function show(preferences) {
    options = preferences && !gpc;
    find("h2").textContent = gpc ? "Global Privacy Control is on" :
      options ? "Manage preferences" : "Allow Google’s consent service?";
    dialog.querySelectorAll("[data-main]").forEach(el => { el.hidden = options || gpc; });
    dialog.querySelectorAll("[data-options]").forEach(el => { el.hidden = !options; });
    dialog.querySelectorAll("[data-gpc]").forEach(el => { el.hidden = !gpc; });
    reject.hidden = gpc;
    reject.textContent = "Reject non-essential";
    status.textContent = "";
    toggle.setAttribute("aria-checked", String(mode === "google"));
    updateControls();
    find(".choice-body").scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    dialog.focus({ preventScroll: true });
  }

  function setPermission(allowed) {
    permitted = allowed && mode === "google";
    const queue = window.adsbygoogle;
    queue.pauseAdRequests = permitted ? 0 : 1;
    for (const slot of slots) {
      const unit = slot.querySelector("ins.adsbygoogle");
      slot.hidden = !permitted || !unit;
      if (!slot.hidden && !unit.hasAttribute("data-adsbygoogle-status") && !unit.dataset.requested) {
        unit.dataset.requested = "true";
        queue.push({});
      }
    }
    updateControls();
  }

  function startService() {
    if (mode !== "google" || !eligible || scriptRequested || gpc) return;
    scriptRequested = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag("consent", "default", {
      ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
      analytics_storage: "denied", functionality_storage: "denied",
      personalization_storage: "denied", security_storage: "granted"
    });
    window.adsbygoogle = window.adsbygoogle || [];
    setPermission(false);
    const fc = window.googlefc = window.googlefc || {};
    fc.callbackQueue = fc.callbackQueue || [];
    function onReady() {
      if (mode !== "google") return;
      googleReady = true;
      updateControls();
      if (typeof window.__tcfapi !== "function") return;
      try {
        window.__tcfapi("addEventListener", 2, (data, ok) => {
          // Google (vendor 755) and device storage (purpose 1).
          setPermission(ok === true && data?.cmpStatus === "loaded" &&
            (data.eventStatus === "tcloaded" || data.eventStatus === "useractioncomplete") &&
            !!data.tcString && data.vendor?.consents?.[755] === true && data.purpose?.consents?.[1] === true);
        });
      } catch { setPermission(false); }
    }
    try { fc.callbackQueue.push({ CONSENT_API_READY: onReady }); }
    catch { return; } // A blocked API must leave ads paused.
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + account.content;
    document.head.appendChild(script);
  }

  function choose(value) {
    if (gpc) return;
    const saved = remember(value);
    mode = saved ? value : "off";
    if (mode === "off" && scriptRequested) {
      setPermission(false);
      // Only a new document can unload Google's running script.
      if (readMode() !== "google") return location.reload();
    }
    if (!saved) {
      show(true);
      status.textContent = "Your browser couldn’t save this choice. Ads are off. Clear site data to remove any earlier choice.";
      reject.textContent = "Continue without ads";
      return;
    }
    dialog.close();
    startService();
  }

  find("[data-manage]").onclick = () => show(true);
  find("[data-back]").onclick = () => show(false);
  find("button[data-gpc]").onclick = () => dialog.close();
  toggle.onclick = () => toggle.setAttribute("aria-checked", String(toggle.getAttribute("aria-checked") !== "true"));
  find("[data-allow]").onclick = () => choose("google");
  reject.onclick = () => status.textContent ? dialog.close() : choose("off");
  find("[data-save]").onclick = () => choose(toggle.getAttribute("aria-checked") === "true" ? "google" : "off");
  review.onclick = () => {
    dialog.close();
    setPermission(false);
    try { window.googlefc.showRevocationMessage(); }
    catch { location.assign("/cookies"); }
  };
  dialog.addEventListener("cancel", event => {
    if (!options) return;
    event.preventDefault();
    show(false);
  });
  document.querySelector("[data-ads-consent]")?.addEventListener("click", event => {
    event.preventDefault();
    show(mode !== null);
  });
  function syncChoice() {
    const saved = readMode();
    if (gpc || saved === mode) return;
    if (scriptRequested) return location.reload();
    mode = saved;
    if (dialog.open) dialog.close();
    startService();
  }
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) syncChoice();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) syncChoice(); });

  if (!mode && account && !/^\/(privacy|cookies)(\.html|\/)?$/.test(location.pathname)) show(false);
  startService();
})();
