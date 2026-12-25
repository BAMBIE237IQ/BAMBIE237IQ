/* code.js — onglet « Code » : modifier les vrais fichiers d'un projet.
   Chaque enregistrement garde une copie datée de l'ancienne version + une fiche .md (workspace.py).
   Aussi : proposition de modification par l'IA (avec aperçu des différences), historique / restauration, Git. */
(function () {
  "use strict";

  var st = { projects: [], project: "", files: [], file: null, hash: "", original: "", pending: null, lastAi: "" };
  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function kb(n) { return n < 1024 ? n + " o" : (n / 1024).toFixed(n < 10240 ? 1 : 0) + " Ko"; }
  function api(url, body) {
    var opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(typeof d.detail === "string" ? d.detail : "Erreur " + r.status); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function q(o) { return Object.keys(o).map(function (k) { return k + "=" + encodeURIComponent(o[k]); }).join("&"); }
  function dirty() { return !!st.file && $("codeEditor").value !== st.original; }
  function showDirty() { $("codeDirty").hidden = !dirty(); }

  /* ---------- Projets et fichiers ---------- */
  function loadProjects() {
    return api("/files/projects").then(function (d) {
      st.projects = d.projects;
      var saved = localStorage.getItem("hub.codeProject");
      $("codeProject").innerHTML = d.projects.map(function (p) {
        return '<option value="' + esc(p.name) + '">' + esc(p.name) + (p.git ? " (git)" : "") + "</option>";
      }).join("");
      var pick = d.projects.some(function (p) { return p.name === saved; }) ? saved : (d.projects[0] || {}).name;
      $("codeProject").value = pick;
      return selectProject(pick);
    });
  }
  function selectProject(name) {
    if (dirty() && !confirm("Le fichier ouvert n'est pas enregistré. Changer de projet quand même ?")) { $("codeProject").value = st.project; return Promise.resolve(); }
    st.project = name; localStorage.setItem("hub.codeProject", name);
    closeFile();
    var p = st.projects.filter(function (x) { return x.name === name; })[0] || {};
    $("codeGitBtn").disabled = !p.git;
    $("codeGitBtn").title = p.git ? "Git : état, commit, pull, push" : "Ce projet n'est pas un dépôt git";
    $("codeList").innerHTML = '<p class="muted docs-empty">Chargement…</p>';
    return api("/files/tree?" + q({ project: name })).then(function (d) { st.files = d.files; renderList(); })
      .catch(function (e) { $("codeList").innerHTML = '<p class="muted docs-empty">' + esc(e.message) + "</p>"; });
  }
  function renderList() {
    var f = ($("codeFilter").value || "").toLowerCase().trim();
    var list = st.files.filter(function (x) { return !f || x.path.toLowerCase().indexOf(f) >= 0; });
    var shown = list.slice(0, 400);
    $("codeList").innerHTML = shown.length ? shown.map(function (x) {
      var cut = x.path.lastIndexOf("/");
      return '<button class="docs-file code-file" data-path="' + esc(x.path) + '"><span class="code-dir">' + esc(cut >= 0 ? x.path.slice(0, cut + 1) : "") +
        "</span>" + esc(x.path.slice(cut + 1)) + " <small>" + kb(x.size) + "</small></button>";
    }).join("") + (list.length > shown.length ? '<p class="muted docs-empty">… ' + (list.length - shown.length) + " autres : affine la recherche</p>" : "")
      : '<p class="muted docs-empty">Aucun fichier.</p>';
  }

  /* ---------- Ouvrir / enregistrer ---------- */
  function openFile(path, line) {
    if (dirty() && !confirm("Le fichier ouvert n'est pas enregistré. L'abandonner ?")) return Promise.resolve();
    return api("/files/read?" + q({ project: st.project, path: path })).then(function (d) {
      var ed = $("codeEditor");
      ed.value = d.content;
      st.file = path; st.hash = d.hash; st.original = ed.value;   // la zone de texte convertit CRLF en LF
      $("codeTitle").textContent = st.project + " / " + path;
      $("codeList").hidden = true; $("codeEditorWrap").hidden = false;
      showDirty();
      if (line > 1) {
        var pos = 0, n = 1;
        while (n < line && pos >= 0) { pos = d.content.indexOf("\n", pos) + 1; n++; if (!pos) break; }
        ed.focus(); ed.setSelectionRange(pos, pos);
        ed.scrollTop = Math.max(0, (line - 5) * parseFloat(getComputedStyle(ed).lineHeight || 18));
      } else { ed.scrollTop = 0; ed.focus(); ed.setSelectionRange(0, 0); }
    }).catch(function (e) { toast(e.message, "err"); });
  }
  function closeFile() {
    st.file = null; st.original = ""; st.hash = "";
    $("codeEditorWrap").hidden = true; $("codeList").hidden = false; $("codeDirty").hidden = true;
  }
  function save(content, reason, origin) {
    if (!st.file) return Promise.resolve();
    var body = { project: st.project, path: st.file, content: content, base_hash: st.hash, reason: reason || "Modification à la main" };
    if (origin) body.origin = origin;
    $("codeSaveBtn").disabled = true;
    return api("/files/write", body).then(function (d) {
      if (!d.saved) { toast("Aucun changement à enregistrer"); return d; }
      st.hash = d.hash; st.original = content;
      if ($("codeEditor").value !== content) $("codeEditor").value = content;
      showDirty();
      toast("Enregistré : +" + d.plus + " / -" + d.minus + " lignes, copie datée " + d.stamp.replace("_", " à "), "ok");
      return d;
    }).catch(function (e) {
      toast(e.message, "err");
      throw e;
    }).finally(function () { $("codeSaveBtn").disabled = false; });
  }

  /* ---------- IA ---------- */
  function colorDiff(diff) {
    return diff.split("\n").map(function (l) {
      var c = l.indexOf("+++") === 0 || l.indexOf("---") === 0 ? "dh" : l.charAt(0) === "+" ? "da" : l.charAt(0) === "-" ? "dd" : l.indexOf("@@") === 0 ? "dc" : "";
      return '<span class="' + c + '">' + esc(l) + "</span>";
    }).join("\n");
  }
  function askAi(e) {
    e.preventDefault();
    var instr = $("codeAiInput").value.trim();
    if (!st.file || instr.length < 3) { toast("Écris ce que l'IA doit changer dans ce fichier"); return; }
    var btn = $("codeAiBtn");
    btn.disabled = true; btn.textContent = "L'IA réfléchit…";
    api("/files/ai-edit", { project: st.project, path: st.file, instruction: instr, content: $("codeEditor").value }).then(function (d) {
      st.pending = { content: d.content, instruction: instr, model: d.model };
      $("diffInfo").textContent = "+" + d.plus + " / -" + d.minus + " lignes, " + (d.model || "IA") + ", " + (d.tokens || 0) + " tokens. Rien n'est écrit tant que tu n'acceptes pas.";
      $("diffView").innerHTML = d.diff ? colorDiff(d.diff) : "(aucune différence : l'IA n'a rien changé)";
      $("diffAcceptBtn").disabled = !d.diff; $("diffEditBtn").disabled = !d.diff; $("diffTitle").textContent = "Modification proposée";
      window.hubModal.open("diffModal");
    }).catch(function (er) { toast(er.message, "err"); })
      .finally(function () { btn.disabled = false; btn.textContent = "Proposer"; });
  }
  function acceptAi() {
    var p = st.pending; if (!p) return;
    save(p.content, "IA : " + p.instruction, "IA (" + (p.model || "modèle") + ")").then(function () {
      window.hubModal.close("diffModal"); $("codeAiInput").value = ""; st.pending = null;
    }, function () {});
  }
  function aiToEditor() {
    var p = st.pending; if (!p) return;
    $("codeEditor").value = p.content; st.lastAi = p.instruction; showDirty();
    window.hubModal.close("diffModal");
    toast("Proposition mise dans l'éditeur : relis puis Ctrl+S pour enregistrer");
  }

  /* ---------- Historique ---------- */
  function openHistory(all) {
    var params = { project: st.project };
    if (!all && st.file) params.path = st.file;
    api("/files/history?" + q(params)).then(function (d) {
      $("histFolder").textContent = d.folder;
      $("histTitle").textContent = params.path ? "Historique de " + params.path : "Modifications de " + st.project;
      $("histList").innerHTML = d.items.length ? d.items.map(function (it) {
        var when = it.stamp.replace(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})h(\d{2})m(\d{2})s$/, "$3/$2/$1 à $4:$5:$6");
        return '<div class="hist-item"><div><b>' + esc(when) + "</b> <code>" + esc(it.file) + "</code> <span>" + esc(it.lines) + "</span>" +
          "<br><span class=\"muted\">" + esc(it.reason) + '</span></div><div class="hist-btns">' +
          '<button class="btn btn-sm" data-fiche="' + esc(it.fiche) + '">Voir</button>' +
          (it.backup ? '<button class="btn btn-sm" data-restore="' + esc(it.backup) + '" data-file="' + esc(it.file) + '" title="Remettre la version d\'AVANT cette modification">Restaurer</button>' : "") +
          "</div></div>";
      }).join("") : '<p class="muted">Aucune modification enregistrée depuis le Hub pour l\'instant.</p>';
      window.hubModal.open("histModal");
    }).catch(function (e) { toast(e.message, "err"); });
  }
  function onHistClick(e) {
    var f = e.target.closest("[data-fiche]"), r = e.target.closest("[data-restore]");
    if (f) {
      api("/files/fiche?" + q({ project: st.project, name: f.dataset.fiche })).then(function (d) {
        var m = d.content.match(/```diff\n([\s\S]*?)\n```/);
        st.pending = null;
        $("diffInfo").textContent = d.content.split("\n").slice(2, 9).filter(Boolean).join(" ; ").replace(/\*\*|`|- /g, "");
        $("diffView").innerHTML = colorDiff(m ? m[1] : d.content);
        $("diffAcceptBtn").disabled = true; $("diffEditBtn").disabled = true; $("diffTitle").textContent = "Fiche de modification";
        window.hubModal.open("diffModal");
      }).catch(function (er) { toast(er.message, "err"); });
    } else if (r) {
      if (!confirm("Remettre « " + r.dataset.file + " » comme il était AVANT cette modification ?\n(La version actuelle sera elle aussi sauvegardée.)")) return;
      api("/files/restore", { project: st.project, path: r.dataset.file, backup: r.dataset.restore }).then(function () {
        toast("Version restaurée (et version actuelle sauvegardée)", "ok");
        window.hubModal.close("histModal");
        if (st.file === r.dataset.file) { st.original = $("codeEditor").value; openFile(st.file); }  // recharge sans demander
      }).catch(function (er) { toast(er.message, "err"); });
    }
  }

  /* ---------- Git ---------- */
  var GIT_CODES = { "M": "modifié", "A": "ajouté", "D": "supprimé", "R": "renommé", "?": "nouveau", "U": "conflit" };
  function gitLoad() {
    $("gitOut").hidden = true;
    $("gitHead").innerHTML = '<span class="muted">Lecture…</span>';
    return api("/git/status?" + q({ project: st.project })).then(function (d) {
      $("gitTitle").textContent = "Git : " + st.project;
      $("gitHead").innerHTML = "Branche <b>" + esc(d.branch) + "</b>" +
        (d.ahead ? ', <span class="ok">' + d.ahead + (d.ahead > 1 ? " commits" : " commit") + " à envoyer</span>" : "") +
        (d.behind ? ', <span class="warn">' + d.behind + " en retard</span>" : "") +
        (d.remote ? '<br><span class="muted">' + esc(d.remote) + "</span>" : '<br><span class="muted">Pas de dépôt distant (origin)</span>');
      $("gitFiles").innerHTML = d.files.length ? d.files.map(function (f) {
        var c = f.code.trim().charAt(0) || "M";
        return '<div class="git-file"><span class="git-code c' + esc(c === "?" ? "N" : c) + '">' + esc(GIT_CODES[c] || f.code) + "</span><code>" + esc(f.path) + "</code></div>";
      }).join("") : '<p class="muted">Rien à valider : tout est enregistré dans git.</p>';
      $("gitLog").innerHTML = d.commits.length ? '<div class="meta-label">Derniers commits</div>' + d.commits.map(function (c) {
        return '<div class="git-commit-row"><code>' + esc(c.hash) + "</code> <span class=\"muted\">" + esc(c.date) + "</span> " + esc(c.subject) + "</div>";
      }).join("") : "";
    }).catch(function (e) { $("gitHead").innerHTML = '<span class="warn">' + esc(e.message) + "</span>"; });
  }
  function gitRun(kind, body, label) {
    $("gitOut").hidden = false; $("gitOut").textContent = label + "…";
    return api("/git/" + kind, body).then(function (d) {
      $("gitOut").textContent = d.output || "OK"; toast(label + " : terminé", "ok"); return gitLoad().then(function () { $("gitOut").hidden = false; $("gitOut").textContent = d.output || "OK"; });
    }).catch(function (e) { $("gitOut").textContent = e.message; toast(label + " : échec", "err"); });
  }

  /* ---------- Démarrage ---------- */
  var loading = null;
  function ensure() { if (!loading) loading = loadProjects().catch(function (e) { loading = null; toast(e.message, "err"); throw e; }); return loading; }
  function init() {
    $("tabCode").addEventListener("click", function () { window.HubDocs.setTab("code"); });
    $("codeProject").addEventListener("change", function () { selectProject(this.value); });
    $("codeFilter").addEventListener("input", renderList);
    $("codeList").addEventListener("click", function (e) { var b = e.target.closest("[data-path]"); if (b) openFile(b.dataset.path); });
    $("codeBack").addEventListener("click", function () { if (!dirty() || confirm("Fichier non enregistré. Revenir à la liste quand même ?")) closeFile(); });
    $("codeSaveBtn").addEventListener("click", function () { save($("codeEditor").value, st.lastAi ? "IA (relu) : " + st.lastAi : "").then(function () { st.lastAi = ""; }, function () {}); });
    $("codeHistBtn").addEventListener("click", function () { openHistory(false); });
    $("codeHistAllBtn").addEventListener("click", function () { openHistory(true); });
    $("histList").addEventListener("click", onHistClick);
    $("histOpenBtn").addEventListener("click", function () { window.HubDocs.openFolder("modifs", st.project); });
    $("codeAiForm").addEventListener("submit", askAi);
    $("diffAcceptBtn").addEventListener("click", acceptAi);
    $("diffEditBtn").addEventListener("click", aiToEditor);
    $("codeGitBtn").addEventListener("click", function () { gitLoad(); window.hubModal.open("gitModal"); });
    document.addEventListener("hub:projects-changed", function () { loadProjects(); });   // projet ajouté / renommé / archivé
    $("gitRefreshBtn").addEventListener("click", gitLoad);
    $("gitCommitForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var m = $("gitMessage").value.trim();
      if (m.length < 2) { toast("Écris un message de commit"); return; }
      gitRun("commit", { project: st.project, message: m }, "Commit").then(function () { $("gitMessage").value = ""; });
    });
    $("gitPullBtn").addEventListener("click", function () { gitRun("pull", { project: st.project }, "Pull"); });
    $("gitPushBtn").addEventListener("click", function () {
      if (confirm("Envoyer les commits de « " + st.project + " » sur GitHub (git push) ?")) gitRun("push", { project: st.project }, "Push");
    });
    var ed = $("codeEditor");
    ed.addEventListener("input", showDirty);
    ed.addEventListener("keydown", function (e) {
      if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.shiftKey) {   // Tab = indentation ; Maj+Tab sort de l'éditeur au clavier
        e.preventDefault();
        var s = ed.selectionStart, en = ed.selectionEnd;
        ed.setRangeText("  ", s, en, "end"); showDirty();
      }
    });
    document.addEventListener("keydown", function (e) {
      var ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (ctrl && !e.shiftKey && k === "s" && !$("codeBody").hidden && st.file) { e.preventDefault(); $("codeSaveBtn").click(); }
      else if (ctrl && !e.shiftKey && k === "e") { e.preventDefault(); window.HubDocs.setTab("code"); }
    });
    window.addEventListener("beforeunload", function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });
    // Crayon sur les fichiers lus par l'assistant : ouvrir le fichier à la bonne ligne
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-edit-project]");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      window.HubCode.openFile(b.dataset.editProject, b.dataset.editPath, parseInt(b.dataset.editLine, 10) || 1);
    }, true);
  }

  window.HubCode = {
    shown: function () { ensure().catch(function () {}); },
    current: function () { return { project: st.project, file: st.file }; },
    /* Suivre la fenêtre de droite : choisir le projet et ouvrir le 1er fichier existant parmi « candidates ».
       show = afficher l'onglet Code (choix explicite de l'utilisateur). Jamais si un fichier n'est pas enregistré. */
    follow: function (project, candidates, show) {
      if (dirty()) return Promise.resolve(false);
      if (show) window.HubDocs.setTab("code");
      return ensure().then(function () {
        if (!st.projects.some(function (p) { return p.name === project; })) return false;
        var p = st.project === project ? Promise.resolve() : ($("codeProject").value = project, selectProject(project));
        return p.then(function () {
          var have = {}; st.files.forEach(function (f) { have[f.path.toLowerCase()] = f.path; });
          var hit = (candidates || []).map(function (c) { return have[String(c).replace(/^\/+/, "").toLowerCase()]; }).filter(Boolean)[0];
          if (hit && hit !== st.file) return openFile(hit).then(function () { return true; });
          return !!hit;
        });
      }, function () { return false; });
    },
    openFile: function (project, path, line) {
      // Les fichiers du Hub sont indexés sous « __Hub_Projets_IA_Self__ » avec un chemin relatif à app/
      if (project === "__Hub_Projets_IA_Self__") { project = "Hub_Projets_IA"; path = "app/" + path; }
      else project = String(project).replace(/ /g, "_");
      window.HubDocs.setTab("code");
      var go = function () {
        if (!st.projects.some(function (p) { return p.name === project; })) { toast("Projet non modifiable ici : " + project, "err"); return; }
        var p = st.project === project ? Promise.resolve() : ($("codeProject").value = project, selectProject(project));
        p.then(function () { openFile(path, line); });
      };
      ensure().then(go, function () {});
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
