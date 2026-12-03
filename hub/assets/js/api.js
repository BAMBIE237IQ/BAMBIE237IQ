/* api.js — chargé en premier. La même interface tourne à deux endroits :
   1. servie par le Hub lui-même (http://127.0.0.1:8765/)      -> l'API est sur la même origine
   2. intégrée dans Handy Tracker (…/hub/index.html, onglet « Hub IA ») -> l'API est le Hub local du PC
   Dans le cas 2, tous les fetch("/…") partent vers l'adresse du Hub, et un écran explique quoi faire
   si le Hub n'est pas allumé (il se recharge tout seul dès qu'il répond). */
(function () {
  "use strict";

  var IN_HANDY = location.pathname.indexOf("/hub/") === 0;
  var DEFAULT_URL = "http://127.0.0.1:8765";
  function hubUrl() {
    var u = "";
    try { u = (localStorage.getItem("hubIaUrl") || "").trim(); } catch (e) {}
    return (u || DEFAULT_URL).replace(/\/+$/, "");
  }
  var BASE = IN_HANDY ? hubUrl() : "";
  window.HUB_API = BASE;
  window.HUB_IN_HANDY = IN_HANDY;

  var nativeFetch = window.fetch.bind(window);
  if (IN_HANDY) {
    document.documentElement.classList.add("in-handy");
    window.fetch = function (input, init) {
      if (typeof input === "string" && input.charAt(0) === "/" && input.charAt(1) !== "/") input = BASE + input;
      return nativeFetch(input, init);
    };
  }

  /* ---------- Écran « Hub éteint » (seulement dans Handy) ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var timer = 0, shown = false;

  function showOffline() {
    if (shown) return;
    shown = true;
    var phone = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !/Windows NT/i.test(navigator.userAgent);
    var box = document.createElement("div");
    box.className = "hub-offline";
    box.id = "hubOffline";
    box.innerHTML =
      '<div class="hub-offline-card">' +
        '<h2 id="hubOfflineTitle"><span class="hub-offline-dot"></span>Le Hub n\'est pas allumé</h2>' +
        (phone
          ? '<p>Le Hub lit les projets qui sont sur ton <b>PC</b> : il s\'utilise dans Handy ouvert sur le PC où il tourne.</p>'
          : '<p>Le Hub lit tes projets directement sur ce PC. Allume-le et il s\'ouvre ici tout seul.</p>') +
        '<ol>' +
          '<li>Double-clique <code>lancer_hub.bat</code> dans <code>D:\\Desktop\\Hub_Projets_IA</code>.</li>' +
          '<li>Si Chrome demande l\'accès au <b>réseau local</b>, clique <b>Autoriser</b>.</li>' +
          '<li>Cette page se met à jour toute seule dès que le Hub répond.</li>' +
        '</ol>' +
        '<div class="hub-offline-row">' +
          '<button class="btn btn-primary" id="hubRetry">Réessayer maintenant</button>' +
          '<input id="hubUrlInput" value="' + esc(BASE) + '" aria-label="Adresse du Hub" spellcheck="false">' +
          '<button class="btn" id="hubUrlSave">Changer l\'adresse</button>' +
        '</div>' +
        '<p class="hub-offline-small" id="hubOfflineState">Nouvel essai toutes les 4 secondes…</p>' +
      '</div>';
    document.body.appendChild(box);
    document.getElementById("hubRetry").onclick = function () { probe(true); };
    document.getElementById("hubUrlSave").onclick = function () {
      var v = document.getElementById("hubUrlInput").value.trim();
      if (!/^https?:\/\/[^\s]+$/i.test(v)) { alert("Adresse invalide (exemple : http://127.0.0.1:8765)"); return; }
      try { localStorage.setItem("hubIaUrl", v.replace(/\/+$/, "")); } catch (e) {}
      location.reload();
    };
  }

  function nativeProbe() {
    // no-cors : réussit dès qu'un serveur répond, même sans autorisation CORS
    return nativeFetch(BASE + "/config", { mode: "no-cors", cache: "no-store" }).then(function () { return true; }, function () { return false; });
  }

  function probe(manual) {
    clearTimeout(timer);
    var st = document.getElementById("hubOfflineState");
    if (st && manual) st.textContent = "Connexion…";
    var ctl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) ctl.abort(); }, 3500);
    window.fetch("/config", { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        clearTimeout(to);
        if (!r.ok) throw new Error("HTTP " + r.status);
        if (shown) location.reload();   // le Hub vient de s'allumer : on charge l'interface proprement
      })
      .catch(function (e) {
        clearTimeout(to);
        showOffline();
        // Réponse « opaque » possible = un serveur écoute mais n'envoie pas les autorisations (ancienne version du Hub)
        nativeProbe().then(function (alive) {
          var s = document.getElementById("hubOfflineState"), t = document.getElementById("hubOfflineTitle");
          if (alive) {
            if (t) t.innerHTML = '<span class="hub-offline-dot"></span>Le Hub tourne, mais en ancienne version';
            if (s) s.innerHTML = "<b>Ferme la fenêtre noire du Hub puis relance <code>lancer_hub.bat</code></b> : l'ancienne version ne laisse pas Handy lui parler. Réessai automatique toutes les 4 secondes…";
          } else if (s) {
            s.textContent = String(e && e.message).indexOf("403") >= 0
              ? "Le Hub répond mais refuse cette page (origine non autorisée)."
              : "Pas de réponse de " + BASE + " — nouvel essai toutes les 4 secondes…";
          }
        });
        timer = setTimeout(probe, 4000);
      });
  }

  if (IN_HANDY) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { probe(); });
    else probe();
  }
})();
