/* browser.js — colonne droite : navigateur intégré + simulateur mobile. */
(function () {
  "use strict";

  /* Appareils : taille CSS de l'écran (w×h en portrait), forme de la coque, agent utilisateur envoyé.
     shell : iphone | android | ipad | tab   ·   ua : iphone | android | ipad | tablet
     hw    : boutons latéraux en portrait { side: left|right|top, pos: % depuis le haut/gauche, len: % } */
  var DEVICES = {
    iphone18promax: { label: "iPhone 18 Pro Max", w: 440, h: 956, shell: "iphone", ua: "iphone",
      bezel: 12, radius: 68, screenRadius: 56, sb: 59, island: [126, 37],
      hw: [{ side: "left", pos: 16, len: 4 }, { side: "left", pos: 23, len: 7 }, { side: "left", pos: 32, len: 7 }, { side: "right", pos: 25, len: 11 }, { side: "right", pos: 58, len: 5, cam: true }] },
    iphone15pro: { label: "iPhone 15 Pro", w: 393, h: 852, shell: "iphone", ua: "iphone",
      bezel: 12, radius: 62, screenRadius: 50, sb: 54, island: [124, 36],
      hw: [{ side: "left", pos: 17, len: 4 }, { side: "left", pos: 24, len: 7 }, { side: "left", pos: 33, len: 7 }, { side: "right", pos: 27, len: 11 }] },
    galaxys24ultra: { label: "Galaxy S24 Ultra", w: 384, h: 824, shell: "android", ua: "android", flat: true,
      bezel: 7, radius: 22, screenRadius: 14, sb: 30, nav: 44,
      hw: [{ side: "right", pos: 17, len: 10 }, { side: "right", pos: 30, len: 6 }] },
    galaxys24: { label: "Galaxy S24", w: 360, h: 780, shell: "android", ua: "android",
      bezel: 8, radius: 44, screenRadius: 36, sb: 30, nav: 44,
      hw: [{ side: "right", pos: 18, len: 10 }, { side: "right", pos: 31, len: 6 }] },
    ipadmini: { label: "iPad Mini", w: 768, h: 1024, shell: "ipad", ua: "ipad",
      bezel: 22, radius: 38, screenRadius: 18, sb: 24,
      hw: [{ side: "top", pos: 80, len: 7 }, { side: "right", pos: 9, len: 5 }, { side: "right", pos: 15, len: 5 }] },
    ipadpro11: { label: "iPad Pro 11\"", w: 834, h: 1194, shell: "ipad", ua: "ipad",
      bezel: 18, radius: 36, screenRadius: 18, sb: 24,
      hw: [{ side: "top", pos: 82, len: 6 }, { side: "right", pos: 8, len: 4 }, { side: "right", pos: 13, len: 4 }] },
    galaxytabs9: { label: "Galaxy Tab S9", w: 800, h: 1280, shell: "tab", ua: "tablet",
      bezel: 16, radius: 26, screenRadius: 12, sb: 28, nav: 40,
      hw: [{ side: "right", pos: 10, len: 5 }, { side: "right", pos: 17, len: 8 }] },
    galaxytabs9ultra: { label: "Galaxy Tab S9 Ultra", w: 924, h: 1480, shell: "tab", ua: "tablet",
      bezel: 14, radius: 24, screenRadius: 12, sb: 28, nav: 40, notch: true,
      hw: [{ side: "right", pos: 9, len: 4 }, { side: "right", pos: 15, len: 7 }] }
  };
  var FRAME_EXTRA = 8;       // padding du châssis (4px de chaque côté)
  var FIT_MARGIN = 48;       // marge autour de l'appareil en mode « Ajuster »

  var cfg = {}, els = {};
  var st = {
    mode: "desktop", device: "iphone15pro", orientation: "portrait", zoom: 80, fit: true, touch: true,
    stack: [], idx: -1, pending: false
  };

  function $(id) { return document.getElementById(id); }
  function save() {
    try {
      localStorage.setItem("hub.browser", JSON.stringify({
        mode: st.mode, device: st.device, orientation: st.orientation, zoom: st.zoom, fit: st.fit, touch: st.touch,
        url: st.stack[st.idx] || ""
      }));
    } catch (e) {}
  }
  function restore() {
    try { return JSON.parse(localStorage.getItem("hub.browser") || "{}"); } catch (e) { return {}; }
  }

  /* ---------- URL ---------- */
  function normalize(u) {
    u = (u || "").trim();
    if (!u) return "";
    if (u === "__demo__") return cfg.hub_origin + "/assets/demo_mobile.html";
    if (/^:\d+/.test(u)) u = "localhost" + u;
    if (/^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(u)) return "http://" + u;
    if (!/^https?:\/\//i.test(u)) return "https://" + u;
    return u;
  }
  function proxyUrl(url) {
    var mobile = st.mode === "mobile";
    var q = "/proxy?url=" + encodeURIComponent(url);
    if (mobile && st.touch) q += "&touch=1";
    if (mobile) q += "&ua=" + DEVICES[st.device].ua;
    return cfg.proxy_origin + q;
  }

  /* ---------- Chargement ---------- */
  function container() { return st.mode === "mobile" ? els.viewport : els.desktop; }
  function load(url) {
    if (!url) return;
    var p = proxyUrl(url), box = container();
    st.pending = true;
    els.empty.hidden = true;
    if (els.frame.parentNode !== box) {
      els.frame.src = p;          // déplacer une iframe la recharge : on fixe d'abord la cible
      box.appendChild(els.frame);
    } else {
      try { els.frame.contentWindow.location.replace(p); } catch (e) { els.frame.src = p; }
    }
    if (document.activeElement !== els.url) els.url.value = url;
    save();
  }
  function navigate(raw) {
    var url = normalize(raw);
    if (!url) return;
    st.stack = st.stack.slice(0, st.idx + 1);
    st.stack.push(url); st.idx = st.stack.length - 1;
    load(url); updateNav();
    document.dispatchEvent(new CustomEvent("hub:navigated", { detail: { url: url } }));   // apps.js : la gauche suit
  }
  function go(delta) {
    var i = st.idx + delta;
    if (i < 0 || i >= st.stack.length) return;
    st.idx = i; load(st.stack[i]); updateNav();
  }
  function reload() {
    if (st.idx >= 0) load(st.stack[st.idx]);
  }
  function updateNav() {
    els.back.disabled = st.idx <= 0;
    els.fwd.disabled = st.idx >= st.stack.length - 1;
  }

  /* Messages de hub_bridge.js (URL réelle de la page affichée) */
  function onMessage(e) {
    // Chaque site affiché a sa propre origine t-<id>-<o>.localhost:PORT
    if (e.source !== els.frame.contentWindow) return;
    var o = e.origin, base = cfg.proxy_origin.replace(/^http:\/\//, "");
    if (o !== cfg.proxy_origin && !(o.slice(0, 9) === "http://t-" && o.slice(-("." + base).length) === "." + base)) return;
    var d = e.data || {};
    if (d.type !== "hub:location" || !d.url) return;
    if (st.pending) {
      st.stack[st.idx] = d.url;      // URL finale (redirections, slash final…)
      st.pending = false;
    } else if (d.url !== st.stack[st.idx]) {
      st.stack = st.stack.slice(0, st.idx + 1);
      st.stack.push(d.url); st.idx++;
    }
    if (document.activeElement !== els.url) els.url.value = d.url;
    updateNav(); save();
  }

  /* ---------- Mode bureau / mobile ---------- */
  function applyMode() {
    els.stage.classList.toggle("mode-desktop", st.mode === "desktop");
    els.stage.classList.toggle("mode-mobile", st.mode === "mobile");
    $("modeDesktop").classList.toggle("active", st.mode === "desktop");
    $("modeMobile").classList.toggle("active", st.mode === "mobile");
    $("deviceControls").classList.toggle("is-off", st.mode !== "mobile");
    if (st.mode === "mobile") applyDevice();
  }

  /* Boutons latéraux : positions données en portrait, recalculées après rotation
     (rotation anti-horaire : gauche → bas, droite → haut, haut → gauche). */
  function placeButtons(d, land) {
    var html = "";
    (d.hw || []).forEach(function (b) {
      var side = b.side, pos = b.pos;
      if (land) {
        if (side === "left") side = "bottom";
        else if (side === "right") side = "top";
        else if (side === "top") { side = "left"; pos = 100 - b.pos - b.len; }
      }
      var s;
      if (side === "left" || side === "right") s = side + ":-3px;top:" + pos + "%;width:4px;height:" + b.len + "%";
      else s = side + ":-3px;left:" + pos + "%;height:4px;width:" + b.len + "%";
      html += '<span class="hw' + (b.cam ? " hw-cam" : "") + '" style="' + s + '"></span>';
    });
    els.hw.innerHTML = html;
  }

  function outerSize() {
    var d = DEVICES[st.device], land = st.orientation === "landscape";
    var w = land ? d.h : d.w, h = land ? d.w : d.h;
    return { w: w, h: h, ow: w + 2 * d.bezel + FRAME_EXTRA, oh: h + 2 * d.bezel + FRAME_EXTRA };
  }
  function fitZoom() {
    var s = outerSize();
    var availW = els.stage.clientWidth - FIT_MARGIN, availH = els.stage.clientHeight - FIT_MARGIN;
    var z = Math.min(availW / s.ow, availH / s.oh, 1);
    return Math.max(0.2, Math.floor(z * 100) / 100);
  }
  function applyDevice() {
    var d = DEVICES[st.device], land = st.orientation === "landscape", s = outerSize();
    var dev = els.device;
    dev.dataset.device = st.device;
    dev.dataset.shell = d.shell;
    dev.dataset.orientation = st.orientation;
    dev.classList.toggle("flat", !!d.flat);
    dev.classList.toggle("notch", !!d.notch);
    [["--w", s.w], ["--h", s.h], ["--bezel", d.bezel], ["--radius", d.radius], ["--screen-radius", d.screenRadius],
     ["--sb", d.sb], ["--nav", d.nav || 0], ["--island-w", (d.island || [0])[0]], ["--island-h", (d.island || [0, 0])[1]]]
      .forEach(function (v) { dev.style.setProperty(v[0], v[1] + "px"); });
    placeButtons(d, land);
    var z = st.fit ? fitZoom() : st.zoom / 100;
    dev.style.transform = "scale(" + z + ")";
    els.scaler.style.width = Math.round(s.ow * z) + "px";
    els.scaler.style.height = Math.round(s.oh * z) + "px";
    var pct = Math.round(z * 100);
    $("zoomValue").textContent = pct + "%";
    els.zoom.value = Math.max(+els.zoom.min, Math.min(+els.zoom.max, pct));
    $("fitBtn").classList.toggle("active", st.fit);
    els.select.value = st.device;
    $("rotateBtn").title = (land ? "Passer en portrait" : "Passer en paysage") + " (Ctrl+Maj+R)";
  }
  function setMode(mode) {
    if (mode === st.mode) return;
    st.mode = mode; applyMode(); save();
    reload(); // l'agent utilisateur et le mode tactile changent
  }
  function rotate() {
    if (st.mode !== "mobile") { setMode("mobile"); }
    var toLand = st.orientation === "portrait";
    st.orientation = toLand ? "landscape" : "portrait";
    applyDevice(); save();
    // Animation : l'appareil part de l'ancienne orientation et pivote jusqu'à la nouvelle
    var sc = els.scaler;
    sc.classList.remove("rot-cw", "rot-ccw"); void sc.offsetWidth;
    sc.classList.add(toLand ? "rot-ccw" : "rot-cw");
  }

  function tickClock() {
    var now = new Date();
    $("sbTime").textContent = now.getHours() + ":" + String(now.getMinutes()).padStart(2, "0");
  }
  function initBattery() {
    function show(level, charging) {
      var pct = Math.round(level * 100);
      $("sbBattery").style.width = pct + "%";
      $("sbPct").textContent = pct;
      els.device.classList.toggle("charging", !!charging);
      els.device.classList.toggle("low-battery", pct <= 20);
    }
    show(0.82, false);
    if (navigator.getBattery) {
      navigator.getBattery().then(function (b) {
        show(b.level, b.charging);
        b.addEventListener("levelchange", function () { show(b.level, b.charging); });
        b.addEventListener("chargingchange", function () { show(b.level, b.charging); });
      }).catch(function () {});
    }
  }

  /* ---------- Initialisation ---------- */
  window.HubBrowser = {
    navigate: function (u) { navigate(u); },
    toggleMode: function () { setMode(st.mode === "mobile" ? "desktop" : "mobile"); },
    rotate: function () { rotate(); },
    focusUrl: function () { els.url.focus(); els.url.select(); },
    devices: DEVICES,
    init: function (c) {
      cfg = c;
      els = {
        stage: $("browserStage"), desktop: $("desktopFrame"), viewport: $("screenViewport"),
        frame: $("browserFrame"), device: $("device"), scaler: $("deviceScaler"), hw: $("hwButtons"),
        url: $("urlInput"), back: $("backBtn"), fwd: $("fwdBtn"), empty: $("browserEmpty"),
        zoom: $("zoomRange"), select: $("deviceSelect")
      };
      var saved = restore();
      ["mode", "device", "orientation", "zoom", "fit", "touch"].forEach(function (k) { if (saved[k] !== undefined) st[k] = saved[k]; });
      if (!DEVICES[st.device]) st.device = "iphone15pro";
      $("touchToggle").checked = !!st.touch;

      window.addEventListener("message", onMessage);
      $("urlForm").addEventListener("submit", function (e) { e.preventDefault(); navigate(els.url.value); els.url.blur(); });
      els.url.addEventListener("focus", function () { els.url.select(); });
      els.back.addEventListener("click", function () { go(-1); });
      els.fwd.addEventListener("click", function () { go(1); });
      $("reloadBtn").addEventListener("click", reload);
      $("openExternalBtn").addEventListener("click", function () {
        var u = st.stack[st.idx];
        if (u) window.open(u, "_blank", "noopener"); else window.hubToast && window.hubToast("Aucune page ouverte");
      });
      document.querySelectorAll(".url-shortcuts [data-url]").forEach(function (b) {
        b.addEventListener("click", function () { navigate(b.dataset.url); });
      });
      $("modeDesktop").addEventListener("click", function () { setMode("desktop"); });
      $("modeMobile").addEventListener("click", function () { setMode("mobile"); });
      els.select.addEventListener("change", function () {
        var prevUa = DEVICES[st.device].ua;
        st.device = els.select.value; applyDevice(); save();
        if (DEVICES[st.device].ua !== prevUa) reload();   // même famille : pas besoin de recharger
      });
      $("rotateBtn").addEventListener("click", rotate);
      $("fitBtn").addEventListener("click", function () { st.fit = !st.fit; if (!st.fit) st.zoom = +els.zoom.value; applyDevice(); save(); });
      els.zoom.addEventListener("input", function () { st.fit = false; st.zoom = +els.zoom.value; applyDevice(); save(); });
      $("touchToggle").addEventListener("change", function (e) { st.touch = e.target.checked; save(); reload(); });
      els.scaler.addEventListener("animationend", function () { els.scaler.classList.remove("rot-cw", "rot-ccw"); });

      // Mode « Ajuster » : suit la taille de la colonne (fenêtre, barre centrale)
      if (window.ResizeObserver) {
        new ResizeObserver(function () { if (st.mode === "mobile" && st.fit) applyDevice(); }).observe(els.stage);
      }

      applyMode(); updateNav();
      tickClock(); setInterval(tickClock, 15000);
      initBattery();
      if (saved.url) navigate(saved.url);
    }
  };
})();
