/* app.js — démarrage : configuration serveur, barre du haut, raccourcis, séparateur redimensionnable. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------- Séparateur entre les 2 colonnes ---------- */
  function initResizer() {
    var resizer = $("resizer"), ws = $("workspace"), root = document.documentElement;
    var saved = parseFloat(localStorage.getItem("hub.chatWidth"));
    if (saved > 15 && saved < 85) root.style.setProperty("--chat-width", saved + "%");
    var raf = 0, lastX = 0;

    function setFromX(x) {
      var rect = ws.getBoundingClientRect();
      var pct = Math.max(22, Math.min(75, 100 * (x - rect.left) / rect.width));
      root.style.setProperty("--chat-width", pct.toFixed(1) + "%");
      localStorage.setItem("hub.chatWidth", pct.toFixed(1));
    }
    resizer.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      resizer.setPointerCapture(e.pointerId);
      resizer.classList.add("dragging"); document.body.classList.add("resizing");
    });
    resizer.addEventListener("pointermove", function (e) {
      if (!resizer.classList.contains("dragging")) return;
      lastX = e.clientX;
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; setFromX(lastX); });   // 1 calcul par image : glissement fluide
    });
    function stop() { resizer.classList.remove("dragging"); document.body.classList.remove("resizing"); }
    resizer.addEventListener("pointerup", stop);
    resizer.addEventListener("pointercancel", stop);
    resizer.addEventListener("lostpointercapture", stop);
    resizer.addEventListener("dblclick", function () {
      root.style.setProperty("--chat-width", "44%"); localStorage.removeItem("hub.chatWidth");
    });
    resizer.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      var cur = parseFloat(getComputedStyle(root).getPropertyValue("--chat-width")) || 44;
      var rect = ws.getBoundingClientRect();
      setFromX(rect.left + rect.width * (cur + (e.key === "ArrowLeft" ? -2 : 2)) / 100);
    });
  }

  /* ---------- Badge du fournisseur ---------- */
  function hasKey(cfg) { return cfg.has_key !== undefined ? cfg.has_key : (cfg.provider === "gemini" ? cfg.has_gemini_key : cfg.has_anthropic_key); }
  function showProvider(cfg) {
    var badge = $("providerBadge"), ok = hasKey(cfg), n = cfg.keys_count || cfg.gemini_keys_count || 0;
    var label = cfg.provider_label || (cfg.provider === "gemini" ? "Gemini" : "Claude");
    badge.innerHTML = '<span class="dot ' + (ok ? "on" : "off") + '"></span>' + esc(label) + " <span>" + esc(cfg.model === "auto" ? "modèle automatique" : cfg.model) + (n > 1 ? ", " + n + " clés" : "") + "</span>";
    badge.className = "pill clickable " + (ok ? "ok" : "warn");
    badge.title = ok ? ("Clé présente" + (n > 1 ? " (" + n + " clés, rotation automatique)" : "") + ". Clic : ouvrir les réglages")
      : "Aucune clé pour cet assistant : clic pour en ajouter une";
  }
  function refreshConfig() {
    return fetch("/config").then(function (r) { return r.json(); }).then(function (cfg) {
      showProvider(cfg);
      window.HubChat.setBraveAvailable(!!cfg.has_brave_key);
      return cfg;
    });
  }

  /* ---------- Copie des projets (scripts/sync_et_extract_md.py) ---------- */
  var syncTimer = 0;
  function pollSync(notify) {
    fetch("/sync/status").then(function (r) { return r.json(); }).then(function (s) {
      var btn = $("syncBtn"), box = $("syncProgress");
      if (s.running) {
        btn.disabled = true; btn.classList.add("spinning"); box.hidden = false;
        var last = (s.lines || []).filter(function (l) { return l.indexOf("[OK]") === 0; }).pop() || "";
        if (s.then_index) { $("reindexAllBtn").disabled = true; $("reindexAllBtn").classList.add("spinning"); }
        $("syncProgressText").textContent = (s.then_index ? "Étape 1 sur 2, copie des projets : " : "Copie des projets : ") + (last ? last.replace("[OK]", "").trim().split(/\s{2,}/)[0] : "");
        syncTimer = setTimeout(function () { pollSync(true); }, 1000);
        return;
      }
      btn.disabled = false; btn.classList.remove("spinning"); box.hidden = true;
      $("reindexAllBtn").disabled = false; $("reindexAllBtn").classList.remove("spinning");
      if (!notify) return;
      if (s.then_index && s.returncode === 0) {
        // « Tout ré-indexer » : le serveur enchaîne tout seul sur l'indexation, on suit sa progression
        toast("Projets recopiés : mise à jour de l'index de l'IA…", "ok");
        window.HubDocs.reload(); window.HubChat.watchIndex();
        return;
      }
      var done = (s.lines || []).filter(function (l) { return l.indexOf("[OK]") === 0; }).length;
      if (s.returncode === 0) {
        toast("Copie terminée : " + done + (done > 1 ? " projets" : " projet") + ". Clique « Ré-indexer le code » pour mettre l'IA à jour.", "ok");
        window.HubDocs.reload(); window.HubChat.reloadProjects();
      } else {
        toast("La copie a échoué : " + ((s.lines || []).slice(-1)[0] || "erreur inconnue"), "err");
      }
    }).catch(function () { syncTimer = setTimeout(function () { pollSync(notify); }, 2000); });
  }
  function startSync() {
    if (!confirm("Recopier tous les projets dans projets/ et Docs_MD/ ?\n(La liste des projets est en haut de scripts/sync_et_extract_md.py. Cela peut prendre une minute.)")) return;
    clearTimeout(syncTimer);
    fetch("/sync", { method: "POST" }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.started) toast("Une copie est déjà en cours");
      pollSync(true);
    }).catch(function () { toast("Serveur injoignable", "err"); });
  }

  /* Tout ré-indexer : copie de tous les projets puis indexation, sans question (bouton du haut, Ctrl+Maj+I) */
  /* ---------- Redémarrer le Hub : relance le serveur du PC, attend qu'il réponde de nouveau, puis recharge la page ---------- */
  window.hubRedemarrer = function () {
    return fetch("/hub/restart", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) {
      if (!r.ok) { var e = new Error("Le Hub n'a pas pu redémarrer"); e.status = r.status; throw e; }
      toast("Le Hub redémarre, environ 10 secondes. Cette page se recharge toute seule.", "ok");
      var debut = Date.now(), coupe = false;
      (function attendre() {
        setTimeout(function () {
          fetch("/config", { cache: "no-store" }).then(function (x) {
            if (x.ok && (coupe || Date.now() - debut > 20000)) location.reload(); else attendre();
          }, function () {
            coupe = true;
            if (Date.now() - debut < 90000) attendre(); else toast("Le Hub n'a pas redémarré : double-clique sur lancer_hub.bat", "err");
          });
        }, 1500);
      })();
    });
  };

  function reindexAll() {
    clearTimeout(syncTimer);
    $("reindexAllBtn").disabled = true; $("reindexAllBtn").classList.add("spinning");
    fetch("/reindex-all", { method: "POST" }).then(function (r) {
      if (r.status === 404) throw new Error("old");
      return r.json();
    }).then(function (d) {
      toast(d.started ? "Tout ré-indexer : copie de tous les projets, puis index de l'IA" : "Une copie est déjà en cours : l'index suivra", "ok");
      pollSync(true);
    }).catch(function (e) {
      $("reindexAllBtn").disabled = false; $("reindexAllBtn").classList.remove("spinning");
      // Hub lancé avec l'ancien code : on ré-indexe au moins le code déjà copié
      if (String(e && e.message) === "old") { toast("Hub à relancer (ancienne version) : ré-indexation du code seulement"); window.HubChat.reindex(); }
      else toast("Serveur injoignable", "err");
    });
  }

  /* ---------- Raccourcis clavier ---------- */
  function initShortcuts() {
    document.addEventListener("keydown", function (e) {
      var k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      var typing = /^(input|textarea|select)$/i.test((e.target.tagName || "")) || e.target.isContentEditable;
      if (k === "escape") { var m = window.hubModal.devant(); if (m) { window.hubModal.close(m); e.preventDefault(); } return; }
      if (ctrl && !e.shiftKey && k === "k") {
        e.preventDefault();
        if (window.HubVues.actuelle() === "atelier") { window.HubDocs.setTab("chat"); window.HubChat.focus(); }
        else { window.HubVues.aller("reponses"); window.HubReponses.focus(); }
      }
      else if (ctrl && !e.shiftKey && k === "l") { e.preventDefault(); window.HubVues.aller("atelier"); window.HubBrowser.focusUrl(); }
      else if (ctrl && !e.shiftKey && k === "d") { e.preventDefault(); window.HubDocs.toggle(); }
      else if (ctrl && !e.shiftKey && (k === "," || e.code === "Comma")) { e.preventDefault(); window.HubSettings.open(); }
      else if (ctrl && e.shiftKey && k === "m") { e.preventDefault(); window.HubVues.aller("atelier"); window.HubBrowser.toggleMode(); }
      else if (ctrl && e.shiftKey && k === "r") { e.preventDefault(); window.HubVues.aller("atelier"); window.HubBrowser.rotate(); }
      else if (ctrl && e.shiftKey && k === "i") { e.preventDefault(); reindexAll(); }
      else if (ctrl && e.altKey && k === "n") { e.preventDefault(); window.HubDocs.setTab("chat"); window.HubChat.newChat(); }
      else if (!ctrl && !typing && e.key === "?") { e.preventDefault(); window.hubModal.open("shortcutsModal"); }
    });
  }

  /* Liens directs (raccourcis de Handy Tracker) : #reponses, #idees, #projets, #atelier, #q=<question>, #settings, #docs, #mobile */
  function openFromHash() {
    var h = (location.hash || "").slice(1);
    if (!h) return;
    if (window.HubVues.existe(h)) window.HubVues.aller(h);
    else if (h.indexOf("q=") === 0) { try { window.HubReponses.demander(decodeURIComponent(h.slice(2))); } catch (e) {} }
    else if (h === "settings") window.HubSettings.open();
    else if (h === "docs") window.HubDocs.setTab("docs");
    else if (h === "reindex") reindexAll();
    else if (h === "mobile") { window.HubVues.aller("atelier"); if (!document.querySelector("#modeMobile.active")) window.HubBrowser.toggleMode(); }
    history.replaceState(null, "", location.pathname);
  }

  function init() {
    window.HubVues.init();
    initResizer();
    initShortcuts();
    $("syncBtn").addEventListener("click", startSync);
    $("reindexAllBtn").addEventListener("click", reindexAll);
    $("openFolderBtn").addEventListener("click", function () { window.HubDocs.openFolder("hub"); });
    $("shortcutsBtn").addEventListener("click", function () { window.hubModal.open("shortcutsModal"); });
    $("providerBadge").addEventListener("click", function () { window.HubSettings.open(); });
    window.HubDocs.init();
    window.HubSettings.init(function () { refreshConfig(); });
    fetch("/config").then(function (r) { return r.json(); }).then(function (cfg) {
      showProvider(cfg);
      window.HubChat.init(cfg);
      window.HubBrowser.init(cfg);
      pollSync(false);
      openFromHash();
      window.addEventListener("hashchange", openFromHash);
      if (!hasKey(cfg)) toast("Aucune clé pour " + (cfg.provider_label || cfg.provider) + " : ouvre Réglages pour en ajouter une");
    }).catch(function () {
      if (!window.HUB_IN_HANDY) toast("Serveur du Hub injoignable : lance lancer_hub.bat", "err");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
