/* settings.js — fenêtre « Paramètres / Clés API » : une carte par fournisseur (providers.py côté serveur).
   Routes : GET/POST /settings/env, POST /settings/key (ajout avec détection automatique), POST /settings/test. */
(function () {
  "use strict";

  var status = null, tests = {}, changedModels = {}, onChange = function () {};

  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) { var e = new Error(typeof d.detail === "string" ? d.detail : "HTTP " + r.status); e.status = r.status; throw e; } return d; }); });
  }

  /* Les fenêtres s'empilent : la dernière ouverte est devant, tout ce qui est derrière est bloqué, et on revient au bouton de départ à la fin */
  var pile = [], retour = null;
  function derriere() {
    var devant = pile[pile.length - 1];
    document.querySelectorAll("body > .saut, body > .menu, body > .contenu, body > .modal-backdrop").forEach(function (x) { x.inert = !!devant && x !== devant; });
  }
  function openModal(id) {
    var m = $(id);
    if (!pile.length) retour = document.activeElement;
    pile = pile.filter(function (x) { return x !== m; }).concat(m);
    m.style.zIndex = 50 + pile.length;
    m.hidden = false; derriere();
    requestAnimationFrame(function () { m.classList.add("show"); });
    var first = m.querySelector("input:not([type=checkbox]):not([type=radio]), textarea, button");
    if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function closeModal(m) {
    if (typeof m === "string") m = $(m);
    if (pile.indexOf(m) < 0) return;
    pile = pile.filter(function (x) { return x !== m; });
    m.classList.remove("show");
    var dedans = m.contains(document.activeElement) || document.activeElement === document.body;
    derriere();
    if (!pile.length) { if (dedans && retour && retour.isConnected && retour !== document.body) retour.focus({ preventScroll: true }); retour = null; }
    setTimeout(function () { if (pile.indexOf(m) < 0) m.hidden = true; }, 160);
  }
  window.hubModal = { open: openModal, close: closeModal, devant: function () { return pile[pile.length - 1] || null; } };

  /* ---------- Affichage ---------- */
  function cardState(p) {
    var t = tests[p.id];
    if (!p.set) return { cls: "off", dot: "sans", text: "Aucune clé" };
    var src = p.source === "Windows" ? "variable Windows " : "";
    if (!t) return { cls: "", dot: "", text: src + p.hint + (p.count > 1 ? ", " + p.count + " clés" : "") };
    if (t === "wait") return { cls: "wait", dot: "", text: "Vérification…" };
    var ok = t.results.filter(function (r) { return r.ok; }).length;
    if (ok === t.results.length) return { cls: "ok", dot: "on", text: (p.count > 1 ? ok + " clés valides" : "Clé valide") + (t.models.length ? ", " + t.models.length + " modèles" : "") };
    if (ok) return { cls: "bad", dot: "on", text: ok + "/" + t.results.length + " clés valides" };
    return { cls: "bad", dot: "off", text: "Clé refusée" };
  }

  function modelOptions(p) {
    var t = tests[p.id], list = (t && t !== "wait") ? t.models.slice() : [];
    var cur = changedModels[p.id] || p.model || "auto";
    if (cur !== "auto" && list.indexOf(cur) < 0) list.unshift(cur);
    var rec = t && t !== "wait" ? t.recommended : p.resolved_model;
    var html = '<option value="auto"' + (cur === "auto" ? " selected" : "") + ">Auto" + (rec && rec !== "auto" ? " (" + esc(rec) + ")" : "") + "</option>";
    list.forEach(function (m) { html += '<option value="' + esc(m) + '"' + (cur === m ? " selected" : "") + ">" + esc(m) + "</option>"; });
    return html;
  }

  function renderCards() {
    var box = $("providerCards"), openIds = {};
    box.querySelectorAll(".pc.open").forEach(function (c) { openIds[c.dataset.id] = 1; });
    // garde les choix de modèle non enregistrés quand la liste se redessine
    box.querySelectorAll(".pc-model").forEach(function (m) { changedModels[m.dataset.model] = m.value; });
    var order = status.providers.slice().sort(function (a, b) { return (b.set - a.set) || 0; });
    box.innerHTML = order.map(function (p) {
      var st = cardState(p), t = tests[p.id];
      var keys = "";
      if (t && t !== "wait") keys = '<div class="pc-keys">' + t.results.map(function (r) {
        return '<div class="pc-key ' + (r.ok ? "ok" : "bad") + '"><span>' + window.HubIcon(r.ok ? "ok" : "fermer") + "</span><span>" + esc(r.hint) + "</span><span>" + (r.ok ? (r.models ? r.models + " modèles" : "acceptée") : esc(r.error)) + "</span></div>";
      }).join("") + "</div>";
      else if (p.set) keys = '<div class="pc-keys"><div class="pc-key"><span>' + esc(p.hint) + "</span></div></div>";
      var custom = p.custom ? '<div class="pc-row"><label for="pcAdresse">Adresse du service</label><input type="text" class="pc-base" id="pcAdresse" spellcheck="false" placeholder="https://api.exemple.com/v1" value="' + esc(p.base_url) + '"></div>' : "";
      var model = p.llm ? '<div class="pc-row"><label for="pcModele_' + p.id + '">Modèle</label><select class="pc-model" id="pcModele_' + p.id + '" data-model="' + p.id + '">' + modelOptions(p) + "</select></div>" : "";
      return '<div class="pc' + (p.set ? " is-set" : "") + (openIds[p.id] ? " open" : "") + '" data-id="' + p.id + '">' +
        '<div class="pc-head" tabindex="0" role="button" aria-expanded="' + !!openIds[p.id] + '"><span class="dot ' + st.dot + '"></span><b>' + esc(p.label) + "</b>" +
        '<span class="pc-state ' + st.cls + '">' + esc(st.text) + '</span><span class="chev">' + window.HubIcon("chevron-bas") + "</span></div>" +
        '<div class="pc-body">' + keys + custom + model +
        '<div class="pc-row"><input type="password" class="pc-new" aria-label="Nouvelle clé pour ' + esc(p.label) + '" autocomplete="off" spellcheck="false" placeholder="' + esc(p.placeholder) + '  (ajouter une clé)">' +
        '<button type="button" class="btn pc-add">Ajouter</button></div>' +
        '<div class="pc-row">' + (p.set && p.kind !== "search" ? '<button type="button" class="btn pc-test">Tester</button>' : "") +
        (p.kind === "search" && p.set ? '<button type="button" class="btn pc-test">Tester (1 requête)</button>' : "") +
        (p.set ? '<button type="button" class="btn btn-ghost pc-clear">Effacer les clés</button>' : "") +
        (p.url ? '<a class="pc-link" href="' + esc(p.url) + '" target="_blank" rel="noopener">Obtenir une clé' + window.HubIcon("externe") + "</a>" : "") + "</div></div></div>";
    }).join("");
  }

  function renderActive() {
    var sel = $("activeProvider");
    var llm = status.providers.filter(function (p) { return p.llm; });
    sel.innerHTML = llm.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === status.provider ? " selected" : "") + (p.set ? "" : " disabled") + ">" +
        esc(p.label) + (p.set ? " (" + esc(p.resolved_model || "auto") + ")" : " (ajoute une clé)") + "</option>";
    }).join("");
    var act = status.providers.filter(function (p) { return p.id === status.provider; })[0];
    $("activeNote").textContent = act && act.set ? "" : "L'assistant choisi n'a pas de clé : ajoute-la ci-dessous.";
  }

  function fill(s) {
    status = s;
    $("envPath").textContent = s.env_file;
    renderActive(); renderCards();
  }

  function load() {
    return fetch("/settings/env").then(function (r) { return r.json(); }).then(function (s) { fill(s); testAll(); return s; });
  }

  /* ---------- Test des clés (gratuit : liste des modèles) ---------- */
  function testOne(id) {
    tests[id] = "wait"; renderCards();
    return post("/settings/test", { provider: id }).then(function (t) { tests[id] = t; }).catch(function (e) {
      tests[id] = { results: [{ hint: "", ok: false, error: e.message }], models: [], recommended: "" };
    }).then(function () { renderCards(); });
  }
  function testAll() {
    status.providers.forEach(function (p) {
      if (p.set && p.kind !== "search" && !tests[p.id]) testOne(p.id);
    });
  }

  /* ---------- Actions ---------- */
  function addKey(value, provider, name) {
    return post("/settings/key", { value: value, provider: provider || null, name: name || null }).then(function (d) {
      if (d.added_provider) delete tests[d.added_provider];
      fill(d);
      toast(d.added_provider ? "Clé " + d.label + " ajoutée dans .env" : "Clé rangée dans .env sous le nom " + d.stored_as, "ok");
      onChange(d);
      if (d.added_provider && d.added_provider !== "brave") testOne(d.added_provider);
      return d;
    });
  }

  function onAddTop() {
    var v = $("addKeyValue").value.trim(), extra = $("addKeyExtra");
    if (!v) { toast("Colle d'abord une clé"); return; }
    var prov = extra.hidden ? "" : $("addKeyProvider").value, name = extra.hidden ? "" : $("addKeyName").value.trim();
    addKey(v, prov, name).then(function () {
      $("addKeyValue").value = ""; extra.hidden = true; $("addKeyName").value = "";
    }).catch(function (e) {
      if (e.status === 422) {
        var sel = $("addKeyProvider");
        sel.innerHTML = '<option value="">— autre service —</option>' + status.providers.map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + "</option>"; }).join("");
        $("addKeyMsg").textContent = "Clé non reconnue. Choisis son service, ou donne-lui un nom :";
        extra.hidden = false;
      } else toast(e.message, "err");
    });
  }

  function onCardClick(e) {
    var card = e.target.closest(".pc");
    if (!card) return;
    var id = card.dataset.id;
    if (e.target.closest(".pc-head")) { e.target.closest(".pc-head").setAttribute("aria-expanded", String(card.classList.toggle("open"))); return; }
    if (e.target.closest(".pc-add")) {
      var inp = card.querySelector(".pc-new"), v = inp.value.trim();
      if (!v) { toast("Colle d'abord une clé"); return; }
      addKey(v, id).then(function () { inp.value = ""; }).catch(function (er) { toast(er.message, "err"); });
    } else if (e.target.closest(".pc-test")) {
      testOne(id);
    } else if (e.target.closest(".pc-clear")) {
      var label = status.providers.filter(function (p) { return p.id === id; })[0].label;
      if (!confirm("Effacer toutes les clés « " + label + " » du fichier .env ?")) return;
      var keys = {}; keys[id] = "";
      post("/settings/env", { keys: keys }).then(function (s) { delete tests[id]; fill(s); toast("Clés effacées", "ok"); onChange(s); })
        .catch(function (er) { toast(er.message, "err"); });
    }
  }

  function submit(e) {
    e.preventDefault();
    var body = {}, pending = $("addKeyValue").value.trim();
    var sel = $("activeProvider").value;
    if (sel && sel !== status.provider) body.provider = sel;
    var models = {};
    document.querySelectorAll(".pc-model").forEach(function (m) {
      var p = status.providers.filter(function (x) { return x.id === m.dataset.model; })[0];
      if (p && m.value !== (p.model || "auto")) models[p.id] = m.value;
    });
    if (Object.keys(models).length) body.models = models;
    var base = document.querySelector(".pc-base");
    if (base) {
      var cur = status.providers.filter(function (p) { return p.custom; })[0];
      if (cur && base.value.trim() !== (cur.base_url || "")) body.custom_base_url = base.value.trim();
    }
    if (pending) { toast("Une clé est collée mais pas ajoutée : clique « Ajouter »"); return; }
    if (!Object.keys(body).length) { closeModal("settingsModal"); return; }
    var btn = $("saveSettingsBtn");
    btn.disabled = true; btn.textContent = "Enregistrement…";
    post("/settings/env", body).then(function (s) {
      changedModels = {}; tests = {};
      fill(s); testAll();
      toast("Paramètres enregistrés dans .env", "ok");
      onChange(s);
      closeModal("settingsModal");
    }).catch(function (err) { toast(err.message, "err"); })
      .then(function () { btn.disabled = false; btn.textContent = "Enregistrer"; });
  }

  window.HubSettings = {
    open: function () {
      tests = {}; changedModels = {};
      load().then(function () { openModal("settingsModal"); }).catch(function () { toast("Serveur injoignable", "err"); });
    },
    init: function (changed) {
      onChange = changed || onChange;
      $("settingsBtn").addEventListener("click", window.HubSettings.open);
      $("settingsForm").addEventListener("submit", submit);
      $("addKeyBtn").addEventListener("click", onAddTop);
      $("addKeyValue").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); onAddTop(); } });
      $("providerCards").addEventListener("click", onCardClick);
      $("providerCards").addEventListener("keydown", function (e) {
        if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("pc-head")) { e.preventDefault(); e.target.click(); }
        if (e.key === "Enter" && e.target.classList.contains("pc-new")) { e.preventDefault(); e.target.closest(".pc").querySelector(".pc-add").click(); }
      });
      $("openEnvBtn").addEventListener("click", function () { window.HubDocs.openFolder("env"); });
      document.querySelectorAll("[data-reveal]").forEach(function (b) {
        b.addEventListener("click", function () {
          var inp = $(b.dataset.reveal);
          inp.type = inp.type === "password" ? "text" : "password";
          b.classList.toggle("active", inp.type === "text");
        });
      });
      document.querySelectorAll(".modal-backdrop").forEach(function (m) {
        m.addEventListener("mousedown", function (e) { if (e.target === m) closeModal(m); });
        m.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", function () { closeModal(m); }); });
      });
    }
  };
})();
