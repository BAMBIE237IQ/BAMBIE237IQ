/* dictation.js — Dictée vocale en temps réel sur TOUS les champs de texte.
   Utilisé par le Hub (127.0.0.1:8765) ET par Handy Tracker (chargé depuis hub/assets/js/dictation.js).

   - Reconnaissance vocale du navigateur (Web Speech API : Chrome, Edge, Safari, Chrome Android).
     Gratuit, aucune clé API. Le texte s'écrit dans le champ PENDANT que tu parles.
   - Un bouton micro apparaît dans le champ où se trouve le curseur ; raccourci : Alt+M.
   - Ponctuation à la voix : « virgule », « point », « point d'interrogation », « point d'exclamation »,
     « deux points », « point-virgule », « à la ligne », « nouveau paragraphe », « ouvrez/fermez les guillemets ».
   - Langue : celle du navigateur (fr-FR par défaut) ; localStorage « dictationLang » pour la changer. */
(function () {
  "use strict";
  if (window.__dictationLoaded) return;
  window.__dictationLoaded = true;

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;   // navigateur sans reconnaissance vocale (ex. Firefox) : pas de bouton

  var MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  var LANG = (function () {
    try { var l = localStorage.getItem("dictationLang"); if (l) return l; } catch (e) {}
    var n = (navigator.language || "fr-FR");
    return /^fr/i.test(n) ? "fr-FR" : n;
  })();

  /* ---------- Style (couleurs Handy : rouge / noir) ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".dict-btn{position:fixed;z-index:2147483000;width:30px;height:30px;border-radius:999px;border:1px solid var(--dict-bord,rgba(255,255,255,.14));" +
    "background:var(--dict-fond,#1c1c1c);color:var(--dict-encre,#ff3d4a);display:none;align-items:center;justify-content:center;cursor:pointer;padding:0;" +
    "box-shadow:var(--dict-ombre,0 4px 14px rgba(0,0,0,.45));transition:transform .12s,background .15s,opacity .15s;opacity:.85}" +
    ".dict-btn:hover{opacity:1;transform:scale(1.06)}" +
    ".dict-btn::after{content:'';position:absolute;inset:-7px;border-radius:999px}" +
    ".dict-btn svg{width:16px;height:16px;fill:currentColor}" +
    ".dict-btn.on{background:var(--dict-actif,linear-gradient(180deg,#d81822,#760911));color:var(--dict-actif-encre,#fff);opacity:1;animation:dictPulse 1.2s ease-in-out infinite}" +
    "@keyframes dictPulse{0%,100%{box-shadow:0 0 0 0 rgba(229,28,44,.55)}50%{box-shadow:0 0 0 9px rgba(229,28,44,0)}}" +
    ".dict-bar{position:fixed;z-index:2147483001;left:50%;bottom:22px;transform:translateX(-50%);max-width:min(680px,92vw);" +
    "display:none;align-items:center;gap:10px;padding:9px 14px;border-radius:var(--dict-rayon,999px);background:rgba(20,20,20,.96);" +
    "border:1px solid var(--dict-bord,rgba(229,28,44,.5));color:#fff;font:500 13.5px/1.35 var(--dict-police,Figtree),system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)}" +
    ".dict-bar.show{display:flex}" +
    ".dict-bar i{width:9px;height:9px;border-radius:50%;background:var(--dict-voyant,#ff3d4a);flex:none;animation:dictBlink 1s infinite}" +
    "@keyframes dictBlink{50%{opacity:.25}}" +
    ".dict-bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d6d6d6}" +
    ".dict-bar b{color:#fff;font-weight:700;flex:none}" +
    ".dict-bar button{flex:none;border:0;border-radius:999px;padding:4px 10px;background:#2a2a2a;color:#fff;cursor:pointer;font:inherit}" +
    "@media (max-width:640px){.dict-bar{bottom:84px}}";
  document.head.appendChild(css);

  var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2z"/></svg>';
  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "dict-btn"; btn.innerHTML = MIC;
  btn.title = "Dicter (Alt+M) — parle, le texte s'écrit en direct";
  btn.setAttribute("aria-label", "Dictée vocale");
  var bar = document.createElement("div");
  bar.className = "dict-bar"; bar.setAttribute("role", "status");
  bar.innerHTML = '<i></i><b>Je t\'écoute…</b><span></span><button type="button">Terminer</button>';
  function mount() { document.body.appendChild(btn); document.body.appendChild(bar); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  /* ---------- Champs concernés ---------- */
  var TEXT_TYPES = /^(text|search|url|email|tel|)$/i;
  function isTarget(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") return TEXT_TYPES.test(el.getAttribute("type") || "");
    return el.isContentEditable === true;
  }

  var field = null;      // champ suivi
  function place() {
    if (!field || !document.contains(field) || field.hasAttribute("data-sans-micro")) { btn.style.display = "none"; return; }   // champ qui a déjà son bouton « Dicter »
    var r = field.getBoundingClientRect();
    if (r.width < 60 || r.bottom < 0 || r.top > innerHeight) { btn.style.display = "none"; return; }
    var size = r.height < 36 ? 24 : 30;
    btn.style.width = btn.style.height = size + "px";
    var top = field.tagName === "TEXTAREA" && r.height > 60 ? r.bottom - size - 6 : r.top + (r.height - size) / 2;
    btn.style.left = Math.round(r.right - size - 6) + "px";
    btn.style.top = Math.round(top) + "px";
    btn.style.display = "flex";
  }
  document.addEventListener("focusin", function (e) {
    if (e.target === btn) return;
    if (isTarget(e.target)) { if (rec && field !== e.target) stop(); field = e.target; place(); }
  });
  document.addEventListener("focusout", function () {
    setTimeout(function () {
      var a = document.activeElement;
      if (!rec && a !== btn && !isTarget(a)) { btn.style.display = "none"; }
    }, 150);
  });
  window.addEventListener("scroll", function () { if (btn.style.display !== "none") place(); }, true);
  window.addEventListener("resize", place);
  setInterval(function () { if (btn.style.display !== "none" && !document.hidden) place(); }, 300);   // la page bouge toute seule (réponse qui arrive, fenêtre qui grandit) : le micro suit son champ

  /* ---------- Texte : ponctuation à la voix ---------- */
  var RULES = [
    [/\s*\b(point d'interrogation|point d interrogation)\b/gi, " ?"],
    [/\s*\b(point d'exclamation|point d exclamation)\b/gi, " !"],
    [/\s*\b(point-virgule|point virgule)\b/gi, " ;"],
    [/\s*\bdeux[- ]points\b/gi, " :"],
    [/\s*\b(nouveau paragraphe)\b\s*/gi, "\n\n"],
    [/\s*\b(à la ligne|a la ligne|nouvelle ligne|retour à la ligne)\b\s*/gi, "\n"],
    [/\s*\bvirgule\b/gi, ","],
    [/\s*\bpoints? de suspension\b/gi, "…"],
    [/\s*\bpoint\b(?!\s*(de|d'))/gi, "."],
    [/\s*\bouvrez les guillemets\b\s*/gi, " « "],
    [/\s*\bfermez les guillemets\b/gi, " »"]
  ];
  function punctuate(t) {
    if (!/^fr/i.test(LANG)) return t;
    RULES.forEach(function (r) { t = t.replace(r[0], r[1]); });
    return t.replace(/ +([,.…])/g, "$1").replace(/([.?!…]\s+|\n)([a-zàâçéèêëîïôûùüÿ])/g, function (m, p, c) { return p + c.toUpperCase(); });
  }

  /* ---------- Insertion dans le champ ---------- */
  var before = "", after = "", startedEmpty = false, committed = "";
  function getVal(el) { return el.isContentEditable ? el.innerText : el.value; }
  function setVal(el, v, caret) {
    if (el.isContentEditable) { el.innerText = v; }
    else {
      var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, v); else el.value = v;   // compatible React & co
      try { el.setSelectionRange(caret, caret); } catch (e) {}
      if (el.tagName === "TEXTAREA") el.scrollTop = el.scrollHeight;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function joinSpoken(text) {
    var t = punctuate(text.trim());
    if (!t) return "";
    var needSpace = before && !/[\s(«\n]$/.test(before);
    if (startedEmpty || /[.?!…]\s*$/.test(before) || !before.trim()) t = t.charAt(0).toUpperCase() + t.slice(1);
    return (needSpace ? " " : "") + t;
  }
  function render(finalText, interim) {
    if (!field) return;
    var spoken = joinSpoken((committed + " " + finalText + " " + interim).replace(/\s+/g, " "));
    setVal(field, before + spoken + after, (before + spoken).length);
    bar.querySelector("span").textContent = interim ? interim : (finalText || committed).slice(-90);
  }

  /* ---------- Reconnaissance ---------- */
  var rec = null, want = false, sessionFinal = "";
  function start() {
    if (!field) return;
    var v = getVal(field), pos = field.selectionStart != null ? field.selectionEnd : v.length;
    before = v.slice(0, pos); after = v.slice(pos); startedEmpty = !v.trim(); committed = ""; sessionFinal = "";
    want = true;
    listen();
    btn.classList.add("on"); btn.title = "Arrêter la dictée (Alt+M)";
    bar.classList.add("show"); bar.querySelector("span").textContent = "";
  }
  function listen() {
    rec = new SR();
    rec.lang = LANG;
    rec.interimResults = true;
    rec.continuous = !MOBILE;          // Chrome Android répète le texte en mode continu : on relance plutôt
    rec.maxAlternatives = 1;
    sessionFinal = "";
    rec.onresult = function (e) {
      var fin = "", interim = "";
      for (var i = 0; i < e.results.length; i++) {
        var t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t + " "; else interim += t;
      }
      sessionFinal = fin;
      render(fin, interim);
    };
    rec.onerror = function (e) {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        want = false; alert("Micro refusé : autorise le micro pour ce site (icône à gauche de l'adresse), puis réessaie.");
      } else if (e.error === "audio-capture") {
        want = false; alert("Aucun micro détecté.");
      }
    };
    rec.onend = function () {
      committed = (committed + " " + sessionFinal).trim();
      if (want) { try { listen(); } catch (e) { finish(); } }   // relance : la dictée continue tant que tu ne l'arrêtes pas
      else finish();
    };
    try { rec.start(); } catch (e) {}
  }
  function stop() { want = false; if (rec) { try { rec.stop(); } catch (e) { finish(); } } }
  function finish() {
    rec = null;
    if (field) render("", "");
    btn.classList.remove("on"); btn.title = "Dicter (Alt+M) — parle, le texte s'écrit en direct";
    bar.classList.remove("show");
    if (field && field.focus) field.focus();
  }
  function toggle() { if (rec) stop(); else start(); }

  btn.addEventListener("mousedown", function (e) { e.preventDefault(); });   // garde le curseur dans le champ
  btn.addEventListener("click", toggle);
  bar.querySelector("button").addEventListener("click", stop);
  document.addEventListener("keydown", function (e) {
    if (e.altKey && !e.ctrlKey && (e.key === "m" || e.key === "M" || e.code === "KeyM")) {
      var a = document.activeElement;
      if (isTarget(a)) { field = a; place(); e.preventDefault(); toggle(); }
      else if (rec) { e.preventDefault(); stop(); }
    } else if (e.key === "Escape" && rec) { stop(); }
  }, true);

  window.HubDictation = { start: function (el) { if (isTarget(el)) { field = el; el.focus(); start(); } }, stop: stop, lang: LANG };
})();
