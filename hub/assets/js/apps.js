/* apps.js — page « Projets » : liens de chaque projet, lancement en local, ouverture dans le vrai navigateur,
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

  function ic(n) { return window.HubIcon(n); }
  var KIND = { npm: "Node (npm)", static: "Page web", python: "Python", none: "" };
  var STATE = { stopped: "", starting: "démarre…", running: "en marche sur ce PC", crashed: "s'est arrêté avec une erreur" };
  var S = { plus: "", html: "", projects: [], byName: {}, old: false, loaded: null, timer: null, logsOf: "", muteNav: "", muteLeft: false };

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
      window.HubVues.compter("appsCount", S.projects.length);
      return S.projects;
    });
  }
  function ensure() { if (!S.loaded) S.loaded = fetchLinks().catch(function (e) { S.loaded = null; throw e; }); return S.loaded; }

  /* ---------- Liste déroulante ---------- */
  function fillJump() {
    var sel = $("projectJump"), html = '<option value="">Ouvrir un projet…</option>';
    S.projects.forEach(function (p) {
      var opts = (p.links || []).map(function (l, i) {
        return '<option value="' + esc(JSON.stringify({ project: p.name, url: l.url })) + '">' + esc(joli(l.nom)) + (i ? "" : " (en ligne)") + "</option>";
      });
      if (p.launch && p.launch !== "none") opts.push('<option value="' + esc(JSON.stringify({ project: p.name, local: true })) + '">Lancer sur ce PC (' + esc(KIND[p.launch]) + ")</option>");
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
  function navRight(url) { S.muteNav = url; window.HubVues.aller("atelier"); window.HubBrowser.navigate(url); }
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
    window.hubRedemarrer().catch(function (e) {
        if (e.status === 404 || e.status === 405) alert("Ton Hub tourne encore en ANCIENNE version : il ne sait pas se redémarrer.\n\nFerme sa fenêtre noire, puis double-clique sur lancer_hub.bat (dans D:\\Desktop\\Hub_Projets_IA).\nC'est à faire une seule fois : ensuite ce bouton suffira.");
        else toast(e.message, "err");
      });
  }

  /* ---------- La page ---------- */
  function render() {
    var f = ($("appsFilter").value || "").toLowerCase().trim();
    var warn = S.old ? '<p class="apps-warn">' + ic("alerte") + "<span>Ton Hub tourne en ancienne version : les liens et le lanceur ne marchent pas encore. Ferme sa fenêtre noire et relance <code>lancer_hub.bat</code>, une seule fois.</span></p>" : "";
    var shown = S.projects.filter(function (a) {
      return !f || (a.name + " " + groupOf(a.name) + " " + (a.links || []).map(function (l) { return l.nom + " " + l.url; }).join(" ")).toLowerCase().indexOf(f) >= 0;
    });
    var noms = Object.keys(S.groups || {}).sort(function (x, y) { return x.localeCompare(y, "fr"); });
    var html = warn + noms.concat("").map(function (g) {
      var rows = shown.filter(function (a) { return groupOf(a.name) === g; });
      return rows.length ? "<h2>" + (g ? esc(g) : noms.length ? "Sans groupe" : "Tous les projets") + " <small>" + rows.length + '</small></h2><div class="liste">' + rows.map(function (a) { return rowHtml(a, noms); }).join("") + "</div>" : "";
    }).join("");
    if (!shown.length) html += '<p class="vide">' + (f ? "Aucun projet ne correspond à « " + esc(f) + " »." : "Aucun projet pour l'instant. Ajoute un dossier ci-dessous.") + "</p>";
    html += manageHtml();
    if (html === S.html) return;                 // rien n'a changé : on ne referme pas un menu que tu lis
    S.html = html; $("appsList").innerHTML = html;
  }
  function joli(nom) { return String(nom || "").replace(/ · /g, " : "); }
  function lienHtml(a, url, nom) {
    return '<span class="app-link"><a href="#" data-nav="' + esc(url) + '" data-proj="' + esc(a.name) + '" title="Ouvrir dans l\'Atelier : ' + esc(url) + '">' + esc(nom) +
      '</a><button type="button" class="icon-btn" data-ext="' + esc(url) + '" title="Ouvrir dans le navigateur du PC" aria-label="Ouvrir ' + esc(nom) + ' dans le navigateur du PC">' + ic("externe") + "</button></span>";
  }
  function rowHtml(a, noms) {
    var can = a.launch && a.launch !== "none", on = a.state === "running", busy = a.state === "starting", nom = esc(a.name), g = groupOf(a.name);
    var links = (a.links || []).map(function (l) { return lienHtml(a, l.url, joli(l.nom)); }).join("") + (on && a.url ? lienHtml(a, a.url, a.url.replace(/^https?:\/\//, "").replace(/\/$/, "")) : "");
    var sous = links ? '<div class="app-links">' + links + "</div>" : '<p class="app-last">' + (can ? esc(KIND[a.launch]) + (a.needs_install ? ", à installer au premier lancement" : "") : "Pas de page à afficher") + "</p>";
    if (a.last && busy) sous += '<p class="app-last">' + esc(a.last) + "</p>";
    return '<div class="app-row s-' + esc(a.state) + '"><div class="app-main"><h3>' + nom + (STATE[a.state] ? ' <span class="app-state"><span class="dot ' + (on ? "on" : a.state === "crashed" ? "off" : "") + '"></span>' + STATE[a.state] + "</span>" : "") + "</h3>" + sous + '</div><div class="app-btns">' +
      (on || busy ? '<button type="button" class="btn btn-sm" data-stop="' + nom + '">' + ic("arreter") + "Arrêter</button>"
        : can ? '<button type="button" class="btn btn-sm" data-start="' + nom + '" title="Démarrer sur ce PC et l\'afficher dans l\'Atelier">' + ic("lancer") + "Lancer</button>" : "") +
      '<button type="button" class="btn btn-sm" data-files="' + nom + '" title="Voir et modifier son code dans l\'Atelier">' + ic("code") + "Fichiers</button>" +
      '<details class="plus" data-plus="' + nom + '"' + (S.plus === a.name ? " open" : "") + '><summary class="btn btn-sm btn-ghost">Plus' + ic("chevron-bas") + '</summary><div class="plus-menu">' +
      (a.kind ? '<button type="button" data-logs="' + nom + '">' + ic("journal") + "Voir le journal</button>" : "") +
      '<label>' + ic("dossier") + 'Groupe <select data-grp="' + nom + '"><option value="' + (g ? "__none" : "") + '">Aucun</option>' +
      noms.map(function (x) { return "<option" + (g === x ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + '<option value="__new">Nouveau groupe…</option></select></label>' +
      (a.name !== "Hub_Projets_IA" ? '<button type="button" data-ren="' + nom + '">' + ic("modifier") + 'Renommer le dossier</button><button type="button" data-arch="' + nom + '">' + ic("archiver") + "Archiver</button>" : "") +
      "</div></details></div></div>";
  }

  /* ---------- Ajouter / archivés ---------- */
  function loadGroups() {
    return fetch("/projects/groups").then(function (r) { return r.ok ? r.json() : { groupes: {} }; })
      .then(function (d) { S.groups = d.groupes || {}; render(); }).catch(function () { S.groups = {}; });
  }
  function groupOf(name) {
    var g = S.groups || {};
    for (var k in g) if (g[k].indexOf(name) >= 0) return k;
    return "";
  }
  function loadManage() {
    loadGroups();
    return fetch("/projects/manage").then(function (r) { if (!r.ok) throw new Error("old"); return r.json(); })
      .then(function (d) { S.manage = d; render(); }).catch(function () { S.manage = null; });
  }
  function manageHtml() {
    var m = S.manage;
    if (!m) return "";
    var sug = (m.suggestions || []).map(function (s) {
      return '<div class="pm-row"><span><b>' + esc(s.name) + "</b><small>" + esc(s.path) + '</small></span><button type="button" class="btn btn-sm" data-add="' + esc(s.path) + '">' + ic("plus") + "Ajouter</button></div>";
    }).join("");
    var arc = (m.archived || []).map(function (s) {
      return '<div class="pm-row"><span><b>' + esc(s.folder) + "</b><small>" + esc(s.path) + (s.exists ? "" : " (dossier introuvable)") + '</small></span><button type="button" class="btn btn-sm" data-unarch="' + esc(s.path) + '">' + ic("remettre") + "Remettre</button></div>";
    }).join("");
    return '<details class="pm-box" data-pm="add"' + (S.pmAdd ? " open" : "") + "><summary>" + ic("chevron-droite") + "Ajouter un projet <small>" + (m.suggestions || []).length + " trouvés sur ton PC</small></summary>" +
      '<div class="pm-path"><input type="text" id="pmPath" placeholder="D:\\Desktop\\Mon projet" aria-label="Chemin du dossier à ajouter" spellcheck="false"><button type="button" class="btn" data-addpath="1">Ajouter ce dossier</button></div>' +
      (sug ? '<div class="liste">' + sug + "</div>" : '<p class="muted">Aucun autre projet trouvé.</p>') + "</details>" +
      '<details class="pm-box" data-pm="arch"' + (S.pmArch ? " open" : "") + "><summary>" + ic("chevron-droite") + "Projets archivés <small>" + (m.archived || []).length + "</small></summary>" +
      (arc ? '<div class="liste">' + arc + "</div>" : '<p class="muted">Aucun projet archivé. « Archiver » retire un projet de la liste sans rien supprimer sur ton PC.</p>') + "</details>";
  }
  function pmAction(url, body) {
    return post(url, body).then(function (d) {
      toast(d.message || "C'est fait", "ok");
      S.loaded = null;
      document.dispatchEvent(new CustomEvent("hub:projects-changed"));
      return Promise.all([loadManage(), refresh()]);
    }).catch(function (e) {
      if (e.status === 404 && /\/projects\//.test(url) && !S.manage) alert("Redémarre le Hub pour avoir cette fonction.");
      else toast(e.message, "err");
    });
  }
  function refresh() {
    S.loaded = fetchLinks();
    return S.loaded.then(function () {
      render();
      if (S.logsOf) showLogs(S.logsOf, true);
      var busy = S.projects.some(function (a) { return a.state === "starting"; });
      clearTimeout(S.timer);
      if (!$("appsPanel").hidden) S.timer = setTimeout(refresh, busy ? 1500 : 6000);
    }).catch(function () { S.html = ""; $("appsList").innerHTML = '<p class="vide">Le Hub ne répond pas. Relance <code>lancer_hub.bat</code>.</p>'; });
  }
  function refreshSoon() { if (!$("appsPanel").hidden) { clearTimeout(S.timer); S.timer = setTimeout(refresh, 300); } }
  function showLogs(name, quiet) {
    S.logsOf = name;
    fetch("/apps/logs?name=" + encodeURIComponent(name)).then(function (r) { return r.json(); }).then(function (d) {
      var box = $("appsLogs"), atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 10;
      $("appsLogsBox").hidden = false; $("appsLogsNom").textContent = "Journal de " + name;
      box.textContent = (d.logs || []).join("\n") || "Rien pour l'instant.";
      if (atEnd || !quiet) box.scrollTop = box.scrollHeight;
    });
  }
  function open() { window.HubVues.aller("projets"); }
  function fermerLogs() { S.logsOf = ""; $("appsLogsBox").hidden = true; }

  /* ---------- Réponse de l'assistant : la page dont il parle ---------- */
  function fromAnswer(g) {
    if (!g || !g.project) return;
    if (linked()) go(g, "ai");
  }

  function init() {
    try { var v = localStorage.getItem("hub.link"); if (v !== null) $("linkToggle").checked = v === "1"; } catch (e) {}
    $("linkToggle").addEventListener("change", function () {
      try { localStorage.setItem("hub.link", this.checked ? "1" : "0"); } catch (e) {}
      toast(this.checked ? "Les deux fenêtres sont liées" : "Les deux fenêtres sont indépendantes");
    });
    setTimeout(function () {
      ensure().then(function () { if (S.old) toast("Ton Hub tourne en ancienne version : ferme sa fenêtre noire et relance lancer_hub.bat", "err"); }, function () {});
    }, 1500);
    document.addEventListener("hub:vue", function (e) { if (e.detail.vue === "projets") { refresh(); loadManage(); } else clearTimeout(S.timer); });
    $("appsLogsClose").addEventListener("click", fermerLogs);
    document.addEventListener("click", function (e) {   // un clic ailleurs referme le menu « Plus »
      document.querySelectorAll("#appsList .plus[open]").forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
    });
    $("hubRestartBtn").addEventListener("click", restartHub);
    $("appsFilter").addEventListener("input", render);
    $("projectJump").addEventListener("focus", function () { ensure().catch(function () {}); });
    $("projectJump").addEventListener("change", function () {
      var v = this.value; this.value = "";
      if (v) go(JSON.parse(v), "user");
    });
    $("appsList").addEventListener("click", function (e) {
      var t = e.target.closest("[data-start],[data-stop],[data-nav],[data-ext],[data-logs],[data-files],[data-ren],[data-arch],[data-add],[data-addpath],[data-unarch]");
      if (!t) return;
      e.preventDefault();
      if (t.dataset.start) { t.disabled = true; t.textContent = "Démarre…"; S.html = ""; go({ project: t.dataset.start, local: true }, "user"); refreshSoon(); }
      else if (t.dataset.stop) post("/apps/stop", { name: t.dataset.stop }).then(function () { toast(t.dataset.stop + " arrêtée"); refresh(); });
      else if (t.dataset.nav) go({ project: t.dataset.proj, url: t.dataset.nav }, "user");
      else if (t.dataset.ext) openExternal(t.dataset.ext);
      else if (t.dataset.logs) showLogs(t.dataset.logs);
      else if (t.dataset.files) { syncLeft(t.dataset.files, "", true); }
      else if (t.dataset.ren) {
        var cur = (S.manage && (S.manage.active || []).filter(function (x) { return x.name === t.dataset.ren; })[0] || {}).folder || t.dataset.ren;
        var nn = prompt("Nouveau nom du dossier « " + cur + " » :\n(le vrai dossier sur ton PC sera renommé aussi)", cur);
        if (nn && nn.trim() && nn.trim() !== cur) pmAction("/projects/rename", { name: t.dataset.ren, new_name: nn.trim() });
      }
      else if (t.dataset.arch) {
        if (confirm("Archiver « " + t.dataset.arch + " » ?\n\nIl disparaît de la liste du Hub, mais son dossier reste sur ton PC. Tu pourras le remettre dans « Projets archivés ».")) pmAction("/projects/archive", { name: t.dataset.arch });
      }
      else if (t.dataset.add) pmAction("/projects/add", { path: t.dataset.add });
      else if (t.dataset.addpath) { var v = ($("pmPath").value || "").trim(); if (v) pmAction("/projects/add", { path: v }); }
      else if (t.dataset.unarch) pmAction("/projects/unarchive", { path: t.dataset.unarch });
    });
    $("appsList").addEventListener("change", function (e) {
      var t = e.target; if (!t.dataset || !t.dataset.grp) return;
      var v = t.value; S.html = "";
      if (v === "__new") { v = (prompt("Nom du groupe (le projet) qui rassemble ce dossier :\nex. SaaS boutique, YouTube…") || "").trim(); if (!v) { render(); return; } }
      if (v === "__none") v = "";
      post("/projects/group", { name: t.dataset.grp, group: v }).then(function (d) { S.groups = d.groupes; toast(d.message, "ok"); render(); })
        .catch(function (er) { toast(er.status === 404 ? "Redémarre le Hub pour avoir les groupes." : er.message, "err"); render(); });
    });
    $("appsList").addEventListener("toggle", function (e) {
      var d = e.target; if (!d.dataset) return;
      if (d.dataset.plus) { if (d.open) S.plus = d.dataset.plus; else if (S.plus === d.dataset.plus) S.plus = ""; return; }
      if (!d.dataset.pm) return;
      if (d.dataset.pm === "add") S.pmAdd = d.open; else S.pmArch = d.open;
    }, true);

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

  window.HubApps = { open: open, refresh: refresh };
  window.HubLink = { go: go, fromAnswer: fromAnswer, projectForUrl: projectForUrl, openExternal: openExternal, ensure: ensure };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
