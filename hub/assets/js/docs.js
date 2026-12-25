/* docs.js — onglet « Docs_MD » de la colonne gauche : parcourir Docs_MD/<Projet>/ (CODE_COMPLET + md_extraits). */
(function () {
  "use strict";

  var BIG_FILE = 300 * 1024;   // au-delà : affichage en texte brut (rendu Markdown trop lent)
  var data = { projects: [] }, open = {}, current = null, loaded = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " Mo" : Math.max(1, Math.round(n / 1024)) + " Ko"; }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }

  function render() {
    var q = ($("docsFilter").value || "").trim().toLowerCase();
    var box = $("docsList");
    if (!data.exists) {
      box.innerHTML = '<p class="muted docs-empty">Le dossier <code>Docs_MD/</code> n\'existe pas encore.<br>Clique « Copier les projets » en haut pour le créer.</p>';
      return;
    }
    var html = "";
    data.projects.forEach(function (p) {
      var files = p.md.filter(function (f) { return !q || f.toLowerCase().indexOf(q) >= 0 || p.name.toLowerCase().indexOf(q) >= 0; });
      var hit = !q || p.name.toLowerCase().indexOf(q) >= 0 || files.length;
      if (!hit) return;
      var isOpen = open[p.name] || !!q;
      html += '<div class="docs-proj' + (isOpen ? " open" : "") + '" data-proj="' + esc(p.name) + '">' +
        '<button class="docs-proj-head" data-toggle="' + esc(p.name) + '" aria-expanded="' + isOpen + '"><span class="caret">' + window.HubIcon("chevron-droite") + '</span><span class="docs-proj-name">' + esc(p.name) + "</span>" +
        '<span class="docs-proj-meta">' + p.md.length + " .md</span></button>";
      if (isOpen) {
        html += '<div class="docs-files">';
        if (p.code_complet) {
          html += '<button class="docs-file code" data-path="' + esc(p.name + "/" + p.code_complet) + '" data-size="' + p.code_size + '">' + window.HubIcon("code") + esc(p.code_complet) + ' <small>' + kb(p.code_size) + "</small></button>";
        }
        files.forEach(function (f) {
          html += '<button class="docs-file" data-path="' + esc(p.name + "/md_extraits/" + f) + '">' + window.HubIcon("fichier") + esc(f) + "</button>";
        });
        if (!files.length && !p.code_complet) html += '<p class="muted">Aucun fichier.</p>';
        html += '<button class="docs-file folder" data-openfolder="' + esc(p.name) + '">' + window.HubIcon("dossier-ouvert") + 'Ouvrir ce dossier</button></div>';
      }
      html += "</div>";
    });
    box.innerHTML = html || '<p class="muted docs-empty">Aucun résultat.</p>';
  }

  function load() {
    return fetch("/docs").then(function (r) { return r.json(); }).then(function (d) {
      data = d; loaded = true;
      $("docsCount").textContent = d.projects.length ? d.projects.length : "";
      render();
    }).catch(function () { $("docsList").innerHTML = '<p class="muted docs-empty">Serveur injoignable.</p>'; });
  }

  function showFile(path, size) {
    current = { path: path, text: "" };
    $("docsViewer").hidden = false;
    $("docsList").hidden = true;
    $("docsViewerTitle").textContent = path;
    var body = $("docsViewerBody");
    body.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
    fetch("/docs/file?path=" + encodeURIComponent(path)).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (text) {
      current.text = text;
      if ((size && size > BIG_FILE) || text.length > BIG_FILE) {
        body.innerHTML = '<p class="muted">Gros fichier : affichage en texte brut.</p><pre class="raw"><code></code></pre>';
        body.querySelector("code").textContent = text;
      } else {
        body.innerHTML = window.HubChat.renderMarkdown(text);
        window.HubChat.decorateCode(body);
      }
      body.scrollTop = 0;
    }).catch(function (e) { body.innerHTML = '<p class="muted">Lecture impossible : ' + esc(e.message) + "</p>"; });
  }
  function closeFile() {
    current = null;
    $("docsViewer").hidden = true;
    $("docsList").hidden = false;
  }

  function setTab(which) {
    var tabs = { chat: ["tabChat", "chatBody"], docs: ["tabDocs", "docsBody"], code: ["tabCode", "codeBody"] };
    if (!tabs[which]) which = "chat";
    if (window.HubVues) window.HubVues.aller("atelier");
    Object.keys(tabs).forEach(function (k) {
      var on = k === which, t = $(tabs[k][0]), b = $(tabs[k][1]);
      if (!t || !b) return;
      b.hidden = !on; t.classList.toggle("active", on); t.setAttribute("aria-selected", String(on));
    });
    if (which === "docs" && !loaded) load();
    if (which === "code" && window.HubCode) window.HubCode.shown();
    if (which === "chat") $("questionInput").focus();
  }

  function openFolder(target, sub) {
    fetch("/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: target, sub: sub || null }) })
      .then(function (r) { if (!r.ok) throw 0; toast("Dossier ouvert dans l'Explorateur", "ok"); })
      .catch(function () { toast("Impossible d'ouvrir le dossier", "err"); });
  }

  window.HubDocs = {
    reload: load,
    setTab: setTab,
    toggle: function () { setTab($("docsBody").hidden ? "docs" : "chat"); },
    current: function () { return !$("docsBody").hidden ? "docs" : (!$("codeBody").hidden ? "code" : "chat"); },
    openFolder: openFolder,
    init: function () {
      $("tabChat").addEventListener("click", function () { setTab("chat"); });
      $("tabChat").parentNode.addEventListener("keydown", function (e) {   // flèches gauche et droite entre les onglets
        var ids = ["tabChat", "tabDocs", "tabCode"], i = ids.indexOf(e.target.id), n = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (i < 0 || !n) return;
        e.preventDefault();
        var t = $(ids[(i + n + ids.length) % ids.length]); t.click(); t.focus();
      });
      $("tabDocs").addEventListener("click", function () { setTab("docs"); });
      $("docsFilter").addEventListener("input", render);
      $("docsRefresh").addEventListener("click", function () { load().then(function () { toast("Docs_MD relu", "ok"); }); });
      $("docsOpenFolder").addEventListener("click", function () { openFolder("docs"); });
      $("docsBack").addEventListener("click", closeFile);
      $("docsCopy").addEventListener("click", function () {
        if (!current || !current.text) return;
        navigator.clipboard.writeText(current.text).then(function () { toast("Fichier copié (" + kb(current.text.length) + ")", "ok"); });
      });
      $("docsAsk").addEventListener("click", function () {
        if (!current) return;
        var proj = current.path.split("/")[0];
        setTab("chat");
        window.HubChat.prefill(proj === "Hub_Projets_IA_App" ? "__self__" : proj, "À propos de « " + current.path.split("/").pop() + " » : ");
      });
      $("docsList").addEventListener("click", function (e) {
        var t = e.target.closest("[data-toggle],[data-path],[data-openfolder]");
        if (!t) return;
        if (t.dataset.toggle) { open[t.dataset.toggle] = !open[t.dataset.toggle]; render(); }
        else if (t.dataset.openfolder) openFolder("docs", t.dataset.openfolder);
        else showFile(t.dataset.path, +t.dataset.size || 0);
      });
      fetch("/docs").then(function (r) { return r.json(); }).then(function (d) {
        $("docsCount").textContent = d.projects.length ? d.projects.length : "";
      }).catch(function () {});
    }
  };
})();
