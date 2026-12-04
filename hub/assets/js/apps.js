/* apps.js — « 🚀 Projets » : liens de chaque projet, lancement en local, ouverture dans le vrai navigateur,
   et LIAISON des deux fenêtres :
     droite -> gauche : la page ouverte à droite sélectionne son projet à gauche (onglet Code + cible de l'assistant)
                        et ouvre le fichier qui la fabrique ;
     gauche -> droite : choisir un projet / un fichier .html à gauche l'affiche à droite ;
     assistant        : si la question parle d'un écran (« les paramètres de Ma Carte U »), l'IA renvoie l'adresse
                        et le navigateur y va tout seul.
   Liens : liens_projets.json à la racine du Hub (modifiable). Lancement local : launcher.py. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(typeof d.detail === "string" ? d.detail : "Erreur " + r.status); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var KIND = { npm: "Node (npm)", static: "Page web", python: "Python", none: "" };
  var STATE = { stopped: "", starting: "⏳ démarrage…", running: "● en local", crashed: "✕ a planté" };
  var S = { projects: [], byName: {}, old: false, loaded: null, timer: null, logsOf: "", muteNav: "", muteLeft: false };

  function linked() { return $("linkToggle").checked; }
  function strip(u) { return String(u || "").split("#")[0].split("?")[0]; }

  /* ---------- Données ---------- */
  function fetchLinks() {
    return fetch("/links").then(function (r) {
      if (r.status === 404) { S.old = true; return fetch("/apps").then(function (r2) { return r2.ok ? r2.json() : { apps: [] }; }).then(function (d) { return { projects: (d.apps || []).map(function (a) { return Object.assign({ links: [], pages: {} }, a); }) }; }); }
      return r.json();
    }).then(function (d) {
      S.projects = d.projects || [];
      S.byName = {}; S.projects.forEach(function (p) { S.byName[p.name] = p; });
      fillJump();
      return S.projects;
    });
  }
  function ensure() { if (!S.loaded) S.loaded = fetchLinks().catch(function (e) { S.loaded = null; throw e; }); return S.loaded; }

  /* ---------- Liste déroulante ---------- */
  function fillJump() {
    var sel = $("projectJump"), html = '<option value="">🔗 Ouvrir un projet…</option>';
    S.projects.forEach(function (p) {
      var opts = (p.links || []).map(function (l, i) {
        return '<option value="' + esc(JSON.stringify({ project: p.name, url: l.url })) + '">' + esc(l.nom) + (i ? "" : "  · en ligne") + "</option>";
      });
      if (p.launch && p.launch !== "none") opts.push('<option value="' + esc(JSON.stringify({ project: p.name, local: true })) + '">▶ ' + esc(p.name) + " · en local (" + esc(KIND[p.launch]) + ")</option>");
      if (opts.length) html += '<optgroup label="' + esc(p.name) + '">' + opts.join("") + "</optgroup>";
    });
    sel.innerHTML = html;
  }

  /* ---------- Correspondances adresse <-> fichiers ---------- */
  function projectForUrl(url) {
    var best = null, len = -1, u = strip(url);
    S.projects.forEach(function (p) {
      if (p.state === "running" && p.url) {
        try { if (new URL(p.url).origin === new URL(url).origin) { best = p.name; len = 9999; } } catch (e) {}
      }
      (p.links || []).forEach(function (l) {
        var base = strip(l.url);
        if (u.indexOf(base) === 0 && base.length > len) { best = p.name; len = base.length; }
        var origin = ""; try { origin = new URL(l.url).origin + "/"; } catch (e) {}
        if (origin && u.indexOf(origin) === 0 && origin.length > len) { best = p.name; len = origin.length; }
      });
    });
    return best;
  }
  function candidatesFor(p, url) {
    var path = "";
    try { path = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, ""); } catch (e) {}
    var dir = p.static_dir && p.static_dir !== "." ? p.static_dir.replace(/\/+$/, "") + "/" : "";
    var local = p.state === "running" && p.url && strip(url).indexOf(new URL(p.url).origin) === 0;
    var bases = local ? [dir, ""] : ["", "public/", "src/", dir];
    var out = [];
    bases.forEach(function (b) {
      if (!path || /\/$/.test(path)) out.push(b + path + "index.html");
      else { out.push(b + path, b + path + ".html", b + path + "/index.html"); }
    });
    out.push(dir + "index.html", "index.html", "public/index.html");
    return out;
  }
  function urlForFile(p, path) {
    if (!/\.html?$/i.test(path)) return "";
    var rel = path, dir = p.static_dir && p.static_dir !== "." ? p.static_dir.replace(/\/+$/, "") + "/" : "";
    var local = p.state === "running" && p.url;
    if (dir && rel.indexOf(dir) === 0) rel = rel.slice(dir.length);
    else if (!local) rel = rel.replace(/^(public|src|dist)\//, "");
    rel = rel.replace(/(^|\/)index\.html?$/i, "$1");
    if (local) return new URL(rel, p.url.replace(/\/?$/, "/")).href;
    if (p.links && p.links.length) { try { return new URL(rel, new URL(p.links[0].url).origin + "/").href; } catch (e) {} }
    return "";
  }

  /* ---------- Actions ---------- */
  function navRight(url) { S.muteNav = url; window.HubBrowser.navigate(url); }
  function setTarget(project) {
    var t = $("targetSelect");
    if (!t || t.value === project || !t.querySelector('option[value="' + project.replace(/"/g, "") + '"]')) return;
    S.muteLeft = true; t.value = project; t.dispatchEvent(new Event("change", { bubbles: true })); S.muteLeft = false;
  }
  function syncLeft(project, url, show) {
    if (!linked() && !show) return;
    var p = S.byName[project]; if (!p) return;
    setTarget(project);
    if (window.HubCode) window.HubCode.follow(project, url ? candidatesFor(p, url) : [], !!show);
  }
  function startLocal(name) {
    return post("/apps/start", { name: name }).then(function (a) {
      if (a.state === "running" && a.url) return a;
      toast(name + " démarre…");
      var tries = 0;
      return (function wait() {
        return sleep(1500).then(function () { return fetch("/apps").then(function (r) { return r.json(); }); }).then(function (d) {
          var x = (d.apps || []).filter(function (y) { return y.name === name; })[0] || {};
          if (x.state === "running" && x.url) return x;
          if (x.state === "crashed" || ++tries > 120) { showLogs(name); throw new Error(name + " n'a pas démarré : regarde les logs"); }
          return wait();
        });
      })();
    }).then(function (a) { var p = S.byName[name]; if (p) Object.assign(p, { state: "running", url: a.url }); refreshSoon(); return a; });
  }
  /* target = {project, url} ou {project, path} ou {project, local:true} */
  function go(target, source) {
    return ensure().then(function () {
      var p = S.byName[target.project] || { name: target.project, links: [] };
      var urlP;
      if (target.url) urlP = Promise.resolve(target.url);
      else if (p.state === "running" && p.url) urlP = Promise.resolve(new URL(target.path || "", p.url.replace(/\/?$/, "/")).href);
      else if (target.local || target.path != null) {
        if (!p.launch || p.launch === "none") return toast("Rien à lancer en local pour " + p.name, "err");
        urlP = startLocal(p.name).then(function (a) { return new URL(target.path || "", a.url.replace(/\/?$/, "/")).href; });
      } else if (p.links && p.links.length) urlP = Promise.resolve(p.links[0].url);
      else return;
      return urlP.then(function (url) {
        navRight(url);
        if (source !== "left") syncLeft(p.name, url, source === "user");
        return url;
      });
    }).catch(function (e) { toast(e.message, "err"); });
  }
  function openProjectRight(name) {
    var p = S.byName[name]; if (!p) return;
    if ((p.state === "running" && p.url) || (p.links && p.links.length) || p.launch === "static") go({ project: name, local: !(p.links && p.links.length) && p.state !== "running" }, "left");
  }
  function openExternal(url) {
    post("/open-url", { url: url }).then(function () { toast("Ouvert dans ton navigateur", "ok"); })
      .catch(function () { window.open(url, "_blank", "noopener"); });
  }
  function restartHub() {
    if (!confirm("Redémarrer le Hub ? (une nouvelle fenêtre s'ouvre, l'ancienne se ferme ; ~10 s)")) return;
    post("/hub/restart").then(function (d) { toast(d.message || "Redémarrage…", "ok"); })
      .catch(function (e) {
        if (e.status === 404 || e.status === 405) alert("Ton Hub tourne encore en ANCIENNE version : il ne sait pas se redémarrer.\n\nFerme sa fenêtre noire, puis double-clique sur lancer_hub.bat (dans D:\\Desktop\\Hub_Projets_IA).\nC'est à faire une seule fois : ensuite ce bouton 🔄 suffira.");
        else toast(e.message, "err");
      });
  }

  /* ---------- Panneau ---------- */
  function render() {
    var f = ($("appsFilter").value || "").toLowerCase().trim();
    var warn = S.old ? '<div class="apps-warn">⚠️ Ton Hub tourne en <b>ancienne version</b> : les liens et le lanceur ne marchent pas encore.<br>Ferme sa fenêtre noire et relance <code>lancer_hub.bat</code> (une seule fois).</div>' : "";
    $("appsList").innerHTML = warn + S.projects.filter(function (a) {
      return !f || (a.name + " " + (a.links || []).map(function (l) { return l.nom + " " + l.url; }).join(" ")).toLowerCase().indexOf(f) >= 0;
    }).map(function (a) {
      var can = a.launch && a.launch !== "none", on = a.state === "running", busy = a.state === "starting";
      var links = (a.links || []).map(function (l) {
        return '<span class="app-link"><a href="#" data-nav="' + esc(l.url) + '" data-proj="' + esc(a.name) + '" title="' + esc(l.url) + '">' + esc(l.nom) +
          '</a><button class="app-ext" data-ext="' + esc(l.url) + '" title="Ouvrir dans le vrai navigateur du PC">↗</button></span>';
      }).join("");
      return '<div class="app-row s-' + esc(a.state) + '">' +
        '<div class="app-main"><b>' + esc(a.name) + '</b> <span class="app-kind">' + esc(KIND[a.launch] || "") +
        (a.needs_install && !on ? " · 1ʳᵉ fois : installation" : "") + "</span>" +
        (STATE[a.state] ? ' <span class="app-state">' + STATE[a.state] + "</span>" : "") +
        (links ? '<div class="app-links">' + links + "</div>" : (can ? "" : '<div class="muted app-last">Pas de lien ni de page à afficher (outil, script…)</div>')) +
        (on && a.url ? '<div class="app-links"><span class="app-link"><a href="#" data-nav="' + esc(a.url) + '" data-proj="' + esc(a.name) + '">' + esc(a.url) + '</a><button class="app-ext" data-ext="' + esc(a.url) + '" title="Ouvrir dans le vrai navigateur du PC">↗</button></span></div>' :
          (a.last && busy ? '<span class="muted app-last">' + esc(a.last) + "</span>" : "")) +
        '</div><div class="app-btns">' +
        (on || busy ? '<button class="btn btn-sm" data-stop="' + esc(a.name) + '">Arrêter</button>'
          : (can ? '<button class="btn btn-sm btn-primary" data-start="' + esc(a.name) + '" title="Lancer sur ce PC et l\'afficher à droite">▶ Local</button>' : "")) +
        (a.kind ? '<button class="btn btn-sm" data-logs="' + esc(a.name) + '" title="Ce que l\'appli affiche">Logs</button>' : "") +
        '<button class="btn btn-sm" data-files="' + esc(a.name) + '" title="Voir ses fichiers à gauche (onglet Code)">✎</button>' +
        "</div></div>";
    }).join("");
  }
  function refresh() {
    S.loaded = fetchLinks();
    return S.loaded.then(function () {
      render();
      if (S.logsOf) showLogs(S.logsOf, true);
      var busy = S.projects.some(function (a) { return a.state === "starting"; });
      clearTimeout(S.timer);
      if (!$("appsPanel").hidden) S.timer = setTimeout(refresh, busy ? 1500 : 6000);
    }).catch(function () { $("appsList").innerHTML = '<p class="muted">Le Hub ne répond pas.</p>'; });
  }
  function refreshSoon() { if (!$("appsPanel").hidden) { clearTimeout(S.timer); S.timer = setTimeout(refresh, 300); } }
  function showLogs(name, quiet) {
    S.logsOf = name;
    fetch("/apps/logs?name=" + encodeURIComponent(name)).then(function (r) { return r.json(); }).then(function (d) {
      var box = $("appsLogs"), atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 10;
      box.hidden = false;
      box.textContent = "— " + name + " —\n" + ((d.logs || []).join("\n") || "(rien pour l'instant)");
      if (atEnd || !quiet) box.scrollTop = box.scrollHeight;
    });
  }
  function open() { $("appsPanel").hidden = false; refresh(); }
  function close() { $("appsPanel").hidden = true; clearTimeout(S.timer); S.logsOf = ""; $("appsLogs").hidden = true; }

  /* ---------- Réponse de l'assistant : « 🧭 » ---------- */
  function fromAnswer(g) {
    if (!g || !g.project) return;
    if (linked()) go(g, "ai");
  }

  function init() {
    try { var v = localStorage.getItem("hub.link"); if (v !== null) $("linkToggle").checked = v === "1"; } catch (e) {}
    $("linkToggle").addEventListener("change", function () {
      try { localStorage.setItem("hub.link", this.checked ? "1" : "0"); } catch (e) {}
      toast(this.checked ? "Fenêtres liées : gauche ⇄ droite" : "Fenêtres indépendantes");
    });
    setTimeout(function () {
      ensure().then(function () { if (S.old) toast("Ton Hub tourne en ancienne version : ferme sa fenêtre noire et relance lancer_hub.bat", "err"); }, function () {});
    }, 1500);
    $("appsBtn").addEventListener("click", function () { if ($("appsPanel").hidden) open(); else close(); });
    $("appsClose").addEventListener("click", close);
    $("hubRestartBtn").addEventListener("click", restartHub);
    $("appsFilter").addEventListener("input", render);
    $("projectJump").addEventListener("focus", function () { ensure().catch(function () {}); });
    $("projectJump").addEventListener("change", function () {
      var v = this.value; this.value = "";
      if (v) go(JSON.parse(v), "user");
    });
    $("appsList").addEventListener("click", function (e) {
      var t = e.target.closest("[data-start],[data-stop],[data-nav],[data-ext],[data-logs],[data-files]");
      if (!t) return;
      e.preventDefault();
      if (t.dataset.start) { t.disabled = true; t.textContent = "…"; go({ project: t.dataset.start, local: true }, "user"); refreshSoon(); }
      else if (t.dataset.stop) post("/apps/stop", { name: t.dataset.stop }).then(function () { toast(t.dataset.stop + " arrêtée"); refresh(); });
      else if (t.dataset.nav) go({ project: t.dataset.proj, url: t.dataset.nav }, "user");
      else if (t.dataset.ext) openExternal(t.dataset.ext);
      else if (t.dataset.logs) showLogs(t.dataset.logs);
      else if (t.dataset.files) { syncLeft(t.dataset.files, "", true); }
    });

    // droite -> gauche : adresse tapée / raccourci / navigation
    document.addEventListener("hub:navigated", function (e) {
      var url = e.detail && e.detail.url;
      if (!url || !linked()) return;
      if (S.muteNav === url) { S.muteNav = ""; return; }     // déjà traité par go()
      ensure().then(function () { var p = projectForUrl(url); if (p) syncLeft(p, url, false); });
    });
    // gauche -> droite : projet choisi dans l'onglet Code ou comme cible de l'assistant
    $("codeProject").addEventListener("change", function () { if (linked()) ensure().then(function () { openProjectRight($("codeProject").value); }); });
    var tgt = $("targetSelect");
    if (tgt) tgt.addEventListener("change", function () {
      if (S.muteLeft || !linked() || !tgt.value || tgt.value === "ALL" || tgt.value.indexOf("__") === 0) return;
      ensure().then(function () { openProjectRight(tgt.value); if (window.HubCode) window.HubCode.follow(tgt.value, [], false); });
    });
    // gauche -> droite : fichier .html ouvert dans l'onglet Code
    $("codeList").addEventListener("click", function (e) {
      var b = e.target.closest("[data-path]");
      if (!b || !linked()) return;
      ensure().then(function () {
        var p = S.byName[$("codeProject").value]; if (!p) return;
        var u = urlForFile(p, b.dataset.path);
        if (u) navRight(u);
      });
    });
  }

  window.HubApps = { open: open, close: close, refresh: refresh };
  window.HubLink = { go: go, fromAnswer: fromAnswer, projectForUrl: projectForUrl, openExternal: openExternal, ensure: ensure };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
