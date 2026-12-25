/* chat.js — colonne gauche : assistant IA, sources, jauge de tokens. */
(function () {
  "use strict";

  var SESSION_BUDGET = 100000;     // repère visuel de la jauge (tokens par conversation)
  var HISTORY_SENT = 4;            // le backend tronque aussi, on n'envoie que le strict utile

  var els = {};
  var state = { history: [], sessionTokens: 0, busy: false, selfProject: "__Hub_Projets_IA_Self__", projects: [] };

  /* ---------- Utilitaires ---------- */
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return (n || 0).toLocaleString("fr-FR"); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(msg, kind) {
    var t = document.createElement("div");
    t.className = "toast " + (kind || "");
    t.textContent = msg;
    $("toastHost").appendChild(t);
    setTimeout(function () { t.remove(); }, 3800);
  }
  window.hubToast = toast;

  /* Presse-papiers : API moderne, sinon repli sur execCommand */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? resolve() : reject(); } catch (e) { reject(e); }
      ta.remove();
    });
  }
  window.hubCopy = copyText;

  function renderMarkdown(md) {
    if (window.marked && window.DOMPurify) {
      var html = window.marked.parse(md || "", { gfm: true, breaks: false });
      return window.DOMPurify.sanitize(html);
    }
    return window.HubMd ? window.HubMd(md) : "<pre><code>" + esc(md) + "</code></pre>";   // sans internet : md.js
  }
  function decorateCode(root) {
    root.querySelectorAll("pre code").forEach(function (code) {
      if (window.hljs) { try { window.hljs.highlightElement(code); } catch (e) {} }
      var pre = code.parentElement;
      var lang = (code.className.match(/language-([\w-]+)/) || [])[1];
      if (lang) { var l = document.createElement("span"); l.className = "code-lang"; l.textContent = lang; pre.appendChild(l); }
      var b = document.createElement("button");
      b.className = "copy-btn"; b.type = "button"; b.textContent = "Copier";
      b.addEventListener("click", function () {
        copyText(code.innerText).then(function () {
          b.textContent = "Copié"; b.classList.add("done");
          setTimeout(function () { b.textContent = "Copier"; b.classList.remove("done"); }, 1400);
        }).catch(function () { toast("Copie impossible", "err"); });
      });
      pre.appendChild(b);
    });
  }

  /* ---------- Cible ---------- */
  function targetLabel(value) {
    if (value === "ALL") return "Tous les projets";
    if (value === state.selfProject) return "Ce Hub";
    return value;
  }
  function fillTargets(projects, selfProject) {
    state.projects = projects; state.selfProject = selfProject;
    var sel = els.target, prev = sel.value || localStorage.getItem("hub.target") || "ALL";
    sel.innerHTML = "";
    function opt(v, label) { var o = document.createElement("option"); o.value = v; o.textContent = label; sel.appendChild(o); }
    var totalChunks = projects.reduce(function (s, p) { return s + (p.chunks || 0); }, 0);
    opt("ALL", "Tous les projets" + (totalChunks ? " (" + fmt(totalChunks) + " blocs)" : ""));
    projects.forEach(function (p) {
      var label = (p.is_self_app ? "Ce Hub" : p.name) + (p.chunks ? " (" + fmt(p.chunks) + " blocs)" : " (pas encore indexé)");
      opt(p.name, label);
    });
    sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === prev; }) ? prev : "ALL";
    var badge = $("indexBadge");
    badge.textContent = totalChunks ? "Index : " + fmt(totalChunks) + " blocs" : "Index vide";
    badge.className = "pill " + (totalChunks ? "ok" : "warn");
    pasLu();
  }
  // Un projet jamais lu ne peut rien répondre : on le dit avant de dépenser une question
  function pasLu() {
    var v = els.target.value, p = state.projects.filter(function (x) { return v === "ALL" || x.name === v; });
    $("targetHint").hidden = !p.length || p.some(function (x) { return x.chunks; });
  }
  function loadProjects() {
    return fetch("/projects").then(function (r) { return r.json(); }).then(function (d) { fillTargets(d.projects, d.self_project); });
  }
  document.addEventListener("hub:projects-changed", function () { loadProjects(); });

  /* ---------- Indexation ---------- */
  var pollTimer = 0, watching = false;
  function pollIndex() {
    fetch("/index/status").then(function (r) { return r.json(); }).then(function (s) {
      var box = $("indexProgress");
      if (s.running) {
        watching = true;
        box.hidden = false;
        els.reindex.disabled = true; els.reindex.classList.add("spinning");
        var pct = s.files_total ? Math.round(100 * s.files_done / s.files_total) : 5;
        $("indexProgressFill").style.width = pct + "%";
        $("indexProgressText").textContent = "Indexation" + (s.current_project ? " de " + targetLabel(s.current_project) : "") + " : " + s.files_done + "/" + s.files_total + " fichiers";
        pollTimer = setTimeout(pollIndex, 700);
        return;
      }
      box.hidden = true;
      els.reindex.disabled = false; els.reindex.classList.remove("spinning");
      if (!watching) return;  // simple chargement de page : pas de notification
      watching = false;
      if (s.error) toast("Indexation échouée : " + s.error, "err");
      else if (s.last_result && s.last_result.projects) {
        var upd = s.last_result.projects.reduce(function (a, p) { return a + p.updated_files; }, 0);
        toast("Index à jour en " + s.last_result.seconds + " s, " + upd + (upd > 1 ? " fichiers relus" : " fichier relu"), "ok");
      }
      loadProjects();
    }).catch(function () { pollTimer = setTimeout(pollIndex, 1500); });
  }
  function reindex() {
    clearTimeout(pollTimer);
    fetch("/index", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d.started) toast("Une indexation est déjà en cours"); watching = true; pollIndex(); })
      .catch(function () { toast("Serveur injoignable", "err"); });
  }

  /* ---------- Messages ---------- */
  function hideEmpty() { var e = $("emptyState"); if (e) e.remove(); }
  function scrollDown() { els.messages.scrollTop = els.messages.scrollHeight; }

  function addUser(text, target) {
    hideEmpty();
    var d = document.createElement("div");
    d.className = "msg msg-user";
    d.innerHTML = '<span class="msg-target">' + esc(targetLabel(target)) + (els.brave.checked ? ", avec recherche web" : "") + "</span>" + esc(text);
    els.messages.appendChild(d); scrollDown();
  }
  function addPending() {
    var d = document.createElement("div");
    d.className = "msg msg-bot";
    d.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
    els.messages.appendChild(d); scrollDown();
    return d;
  }
  function fillBot(node, data) {
    node.classList.toggle("error", !!data.error);
    var html = '<div class="md">' + renderMarkdown(data.answer) + "</div>";
    var meta = "";
    if (data.sources && data.sources.length) {
      meta += '<div class="msg-meta-row"><span class="meta-label">Fichiers lus</span>' + data.sources.map(function (s, i) {
        var proj = s.is_self_app ? "Hub" : s.project;
        var full = s.project + "/" + s.file_path + ":" + s.start_line;
        return '<button type="button" class="badge' + (s.is_self_app ? " self" : "") + '" title="' + esc(full) + " (similarité " + s.score + '), clic pour copier le chemin" data-copy="' + esc(full) + '">' +
          "[" + (i + 1) + '] <span class="proj">' + esc(proj) + "</span>/" + esc(s.file_path) + ":" + s.start_line + "</button>" +
          '<button class="badge-edit" title="Modifier ce fichier (onglet Code)" aria-label="Modifier ce fichier" data-edit-project="' + esc(s.is_self_app ? "__Hub_Projets_IA_Self__" : s.project) +
          '" data-edit-path="' + esc(s.file_path) + '" data-edit-line="' + esc(s.start_line) + '">' + window.HubIcon("modifier") + "</button>";
      }).join("") + "</div>";
    }
    if (data.web_links && data.web_links.length) {
      meta += '<div class="msg-meta-row"><span class="meta-label">Web</span>' + data.web_links.map(function (w, i) {
        return '<a class="badge web" href="' + esc(w.url) + '" target="_blank" rel="noopener" title="' + esc(w.url) + '">[W' + (i + 1) + "] " + esc(w.title || w.url) + "</a>";
      }).join("") + "</div>";
    } else if (data.brave_used && data.web_error) {
      meta += '<div class="msg-meta-row"><span class="meta-label">Web</span><span class="badge">' + window.HubIcon("alerte") + esc(data.web_error) + "</span></div>";
    }
    if (data.goto && data.goto.project) {
      var where = data.goto.url || (data.goto.project + " (local) /" + (data.goto.path || ""));
      meta += '<div class="msg-meta-row"><span class="meta-label">Page</span><button class="badge goto" data-goto="' + esc(JSON.stringify(data.goto)) +
        '" title="Afficher cette page dans le navigateur à droite">' + window.HubIcon("page") + esc(where) + "</button></div>";
    }
    var t = data.tokens || {};
    meta += '<div class="token-line"><span><b>' + fmt(t.input) + "</b> tokens envoyés, <b>" + fmt(t.output) + "</b> reçus, <b>" + fmt(t.total) + "</b> au total</span>" +
      (t.model ? "<span>" + esc(t.model) + "</span>" : "") + (t.estimated_input && !t.input ? "<span>environ " + fmt(t.estimated_input) + " de contexte</span>" : "") + "</div>";
    node.innerHTML = html + '<div class="msg-meta">' + meta + "</div>";
    decorateCode(node);
    node.querySelectorAll("[data-goto]").forEach(function (b) {
      b.addEventListener("click", function () { if (window.HubLink) window.HubLink.go(JSON.parse(b.dataset.goto), "user"); });
    });
    node.querySelectorAll("[data-copy]").forEach(function (b) {
      b.addEventListener("click", function () { copyText(b.dataset.copy).then(function () { toast("Chemin copié : " + b.dataset.copy); }); });
    });
    scrollDown();
  }

  function updateGauge(last) {
    state.sessionTokens += last || 0;
    $("tokenSession").textContent = fmt(state.sessionTokens);
    $("tokenLast").textContent = last ? ", dont " + fmt(last) + " pour la dernière question" : "";
    var pct = Math.min(100, 100 * state.sessionTokens / SESSION_BUDGET);
    var fill = $("tokenGaugeFill");
    fill.style.width = pct + "%";
    fill.style.background = pct < 50 ? "var(--ok)" : pct < 80 ? "var(--warn)" : "var(--err)";
    $("tokenGauge").title = fmt(state.sessionTokens) + " / " + fmt(SESSION_BUDGET) + " tokens (repère par conversation)";
  }

  function ask(question) {
    question = (question || "").trim();
    if (!question || state.busy) return;
    state.busy = true; els.send.disabled = true;
    var target = els.target.value;
    addUser(question, target);
    els.input.value = ""; autosize();
    var pending = addPending();
    fetch("/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: question, project_filter: target, use_brave_search: els.brave.checked,
        history: state.history.slice(-HISTORY_SENT)
      })
    }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || ("HTTP " + r.status)); return d; });
    }).then(function (d) {
      fillBot(pending, d);
      if (d.goto && window.HubLink) window.HubLink.fromAnswer(d.goto);   // l'appli s'ouvre à la bonne page (si « Lier »)
      updateGauge((d.tokens || {}).total || 0);
      if (!d.error) state.history.push({ role: "user", content: question }, { role: "assistant", content: d.answer });
    }).catch(function (err) {
      fillBot(pending, { answer: "**Erreur** : " + err.message, error: true });
    }).finally(function () {
      state.busy = false; els.send.disabled = false; els.input.focus();
    });
  }

  function newChat() {
    state.history = []; state.sessionTokens = 0; updateGauge(0);
    els.messages.innerHTML = '<div class="empty-state" id="emptyState"><h2>Nouvelle conversation</h2><p>L\'historique envoyé au modèle est remis à zéro.</p></div>';
  }

  function autosize() { els.input.style.height = "auto"; els.input.style.height = Math.min(180, els.input.scrollHeight) + "px"; }

  /* ---------- Initialisation ---------- */
  function setBraveAvailable(ok) {
    var braveSwitch = els.brave.closest(".switch");
    els.brave.disabled = !ok;
    braveSwitch.classList.toggle("disabled", !ok);
    braveSwitch.title = ok ? "Ajoute 5 résultats web condensés au contexte" : "Ajoute la clé Brave dans Réglages pour activer la recherche web";
    if (!ok) els.brave.checked = false;
    else els.brave.checked = localStorage.getItem("hub.brave") === "1";
  }

  window.HubChat = {
    renderMarkdown: renderMarkdown,
    decorateCode: decorateCode,
    reloadProjects: function () { return loadProjects(); },
    reindex: function () { reindex(); },
    watchIndex: function () { clearTimeout(pollTimer); watching = true; pollIndex(); },
    newChat: function () { newChat(); },
    focus: function () { els.input.focus(); },
    setBraveAvailable: function (ok) { setBraveAvailable(ok); },
    prefill: function (target, text) {
      if (target === "__self__") target = state.selfProject;
      if (Array.prototype.some.call(els.target.options, function (o) { return o.value === target; })) {
        els.target.value = target; localStorage.setItem("hub.target", target); pasLu();
      }
      els.input.value = text; autosize(); els.input.focus();
      els.input.setSelectionRange(text.length, text.length);
    },
    init: function (cfg) {
      els = {
        target: $("targetSelect"), reindex: $("reindexBtn"), brave: $("braveToggle"),
        messages: $("messages"), input: $("questionInput"), send: $("sendBtn")
      };
      state.selfProject = cfg.self_project;

      // Brave : désactivé proprement si pas de clé
      setBraveAvailable(!!cfg.has_brave_key);
      els.brave.addEventListener("change", function () { localStorage.setItem("hub.brave", els.brave.checked ? "1" : "0"); });
      els.target.addEventListener("change", function () { localStorage.setItem("hub.target", els.target.value); pasLu(); });

      els.reindex.addEventListener("click", reindex);
      $("newChatBtn").addEventListener("click", newChat);
      $("askForm").addEventListener("submit", function (e) { e.preventDefault(); ask(els.input.value); });
      els.input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(els.input.value); }
      });
      els.input.addEventListener("input", autosize);
      document.querySelectorAll("#quickPrompts .chip").forEach(function (chip) {
        chip.addEventListener("click", function () {
          if (chip.dataset.target === "__self__") { els.target.value = state.selfProject; pasLu(); }
          ask(chip.dataset.prompt);
        });
      });

      loadProjects().then(function () {
        var total = state.projects.reduce(function (s, p) { return s + (p.chunks || 0); }, 0);
        if (!total) toast("Index vide : clique « Ré-indexer le code » (le 1er passage télécharge le modèle d'embeddings, ~90 Mo)");
      });
      pollIndex();
      updateGauge(0);
    }
  };
})();
