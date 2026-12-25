/* ideas.js — page « Idées » : toutes les idées, rangées par catégorie (SaaS boutique, YouTube…) puis par avancement.
   Claude y envoie le résumé de chaque discussion (source « Claude »). Données : /ideas (ideas.py),
   copie lisible dans Idees/<Catégorie>.md. */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function ic(n) { return window.HubIcon(n); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(typeof d.detail === "string" ? d.detail : "Erreur " + r.status); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  var ST = { idee: "Idée", en_cours: "En cours", fait: "Fait" };
  var GROUPES = [["en_cours", "En cours"], ["idee", "Pas encore commencées"], ["fait", "Déjà faites"]], LONG = 340;
  var S = { d: { categories: [], ideas: [] }, cat: "", q: "", edit: "", lu: {}, vise: "" };
  try { S.cat = localStorage.getItem("hub.ideas.cat") || ""; } catch (e) {}

  function load() {
    return fetch("/ideas").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { S.d = d; if (S.cat && d.categories.indexOf(S.cat) < 0) S.cat = ""; window.HubVues.compter("ideasCount", d.ideas.length); render(); })
      .catch(function () { $("ideasList").innerHTML = '<p class="vide">Le Hub ne répond pas. Relance <code>lancer_hub.bat</code>.</p>'; });
  }
  function choisir(c) { S.cat = c; try { localStorage.setItem("hub.ideas.cat", c); } catch (e) {} render(); }
  function count(c) { return S.d.ideas.filter(function (i) { return !c || i.cat === c; }).length; }
  function sans(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function dateDe(at) { return new Date(at * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); }

  function ligne(i) {
    if (S.edit === i.id) {
      return '<div class="idea-row editing" data-id="' + esc(i.id) + '"><input type="text" data-f="titre" aria-label="Titre" value="' + esc(i.titre) + '">' +
        '<textarea data-f="texte" rows="8" aria-label="Détails">' + esc(i.texte) + "</textarea>" +
        '<div class="rangee"><button type="button" class="btn btn-primary" data-save="' + esc(i.id) + '">Enregistrer</button><button type="button" class="btn" data-cancel="1">Annuler</button></div></div>';
    }
    var long = (i.texte || "").length > LONG, plie = long && !S.lu[i.id];
    return '<div class="idea-row st-' + esc(i.statut) + '" data-id="' + esc(i.id) + '"><div class="idea-top"><h3><span>' + esc(i.titre) + "</span></h3>" +
      '<select data-st="' + esc(i.id) + '" aria-label="Avancement">' + Object.keys(ST).map(function (k) { return '<option value="' + k + '"' + (i.statut === k ? " selected" : "") + ">" + ST[k] + "</option>"; }).join("") + "</select></div>" +
      '<p class="idea-meta">' + (S.cat ? "" : "<span>" + esc(i.cat) + "</span>") + "<span>" + dateDe(i.at) + "</span><span>" + (/claude/i.test(i.source || "") ? "notée par Claude" : "notée par toi") + "</span></p>" +
      (i.texte ? '<p class="idea-txt' + (plie ? " plie" : "") + '">' + esc(i.texte) + "</p>" : "") +
      '<div class="idea-btns">' + (long ? '<button type="button" class="btn btn-ghost btn-sm" data-lire="' + esc(i.id) + '">' + (plie ? "Lire tout" : "Replier") + "</button>" : "") +
      '<button type="button" class="btn btn-ghost btn-sm" data-edit="' + esc(i.id) + '">' + ic("modifier") + 'Modifier</button><button type="button" class="btn btn-ghost btn-sm" data-del="' + esc(i.id) + '">' + ic("supprimer") + "Supprimer</button></div></div>";
  }
  function render() {
    var cats = S.d.categories;
    $("ideasCats").innerHTML = [""].concat(cats).map(function (c) {
      return '<button type="button" class="cat" data-cat="' + esc(c) + '" aria-pressed="' + (S.cat === c) + '"><span>' + esc(c || "Toutes") + "</span><small>" + count(c) + "</small></button>";
    }).join("") + '<div class="cat-actions"><button type="button" class="btn btn-ghost btn-sm" data-newcat="1">' + ic("plus") + "Nouvelle catégorie</button>" +
      (S.cat ? '<button type="button" class="btn btn-ghost btn-sm" data-rencat="1">' + ic("modifier") + "Renommer « " + esc(S.cat) + " »</button>" : "") + "</div>";
    $("ideaCat").innerHTML = cats.map(function (c) { return "<option" + ((S.cat || "SaaS boutique") === c ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("");
    var q = sans(S.q);
    var list = S.d.ideas.filter(function (i) { return (!S.cat || i.cat === S.cat) && (!q || sans(i.titre + " " + i.texte + " " + i.cat).indexOf(q) >= 0); })
      .sort(function (a, b) { return b.at - a.at; });
    $("ideasList").innerHTML = GROUPES.map(function (g) {
      var l = list.filter(function (i) { return (ST[i.statut] ? i.statut : "idee") === g[0]; });
      return l.length ? "<h2>" + g[1] + " <small>" + l.length + '</small></h2><div class="liste">' + l.map(ligne).join("") + "</div>" : "";
    }).join("") || '<p class="vide">' + (q ? "Aucune idée ne contient « " + esc(S.q) + " »." : "Rien ici pour l'instant. Écris ta première idée juste au-dessus.") + "</p>";
    if (S.vise) {
      var row = $("ideasList").querySelector('[data-id="' + S.vise.replace(/["\\]/g, "") + '"]'); S.vise = "";
      if (row) { row.classList.add("visee"); row.scrollIntoView({ block: "center" }); }
    }
  }
  function act(url, body) {
    return post(url, body).then(function (d) { if (d.message) toast(d.message, "ok"); return load().then(function () { return true; }); }).catch(function (e) { toast(e.message, "err"); return false; });
  }
  function open() { window.HubVues.aller("idees"); }
  /* Ouvre la page sur une idée précise (depuis un passage trouvé dans Réponses) */
  function montrer(id) { S.cat = ""; S.q = ""; $("ideasFilter").value = ""; S.vise = id; S.lu[id] = 1; if (!window.HubVues.aller("idees")) load(); }

  function init() {
    if (!$("ideasPanel")) return;
    document.addEventListener("hub:vue", function (e) { if (e.detail.vue === "idees") load(); });
    setTimeout(function () { if (!S.d.ideas.length) load(); }, 900);   // le nombre d'idées dans le menu
    $("ideasFilter").addEventListener("input", function () { S.q = this.value.trim(); render(); });
    $("ideaForm").addEventListener("focusin", function () { this.classList.add("ouvert"); });
    $("ideaForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var t = $("ideaTitle").value.trim();
      if (!t) { toast("Écris d'abord l'idée en quelques mots"); $("ideaTitle").focus(); return; }
      act("/ideas/add", { cat: $("ideaCat").value, titre: t, texte: $("ideaText").value.trim() }).then(function (ok) {
        if (ok) { $("ideaTitle").value = ""; $("ideaText").value = ""; $("ideaForm").classList.remove("ouvert"); if (document.activeElement) document.activeElement.blur(); }
      });
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest("#ideaForm") && !$("ideaTitle").value.trim() && !$("ideaText").value.trim()) $("ideaForm").classList.remove("ouvert");
    });
    $("ideasCats").addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat],[data-newcat],[data-rencat]"), n; if (!b) return;
      if (b.dataset.newcat) {
        n = (prompt("Nom de la nouvelle catégorie, par exemple un projet :") || "").trim();
        if (n) act("/ideas/category", { nom: n }).then(function (ok) { if (ok) choisir(n); });
      } else if (b.dataset.rencat) {
        n = (prompt("Nouveau nom de la catégorie « " + S.cat + " » :", S.cat) || "").trim();
        if (n && n !== S.cat) act("/ideas/category", { nom: S.cat, rename_to: n }).then(function (ok) { if (ok) choisir(n); });
      } else choisir(b.dataset.cat);
    });
    $("ideasList").addEventListener("click", function (e) {
      var b = e.target.closest("[data-edit],[data-del],[data-save],[data-cancel],[data-lire]"); if (!b) return;
      if (b.dataset.edit) { S.edit = b.dataset.edit; render(); var f = $("ideasList").querySelector('.editing [data-f="titre"]'); if (f) f.focus(); }
      else if (b.dataset.cancel) { S.edit = ""; render(); }
      else if (b.dataset.lire) { S.lu[b.dataset.lire] = !S.lu[b.dataset.lire]; render(); }
      else if (b.dataset.save) {
        var row = b.closest(".idea-row"), id = b.dataset.save;
        act("/ideas/update", { id: id, titre: row.querySelector('[data-f="titre"]').value, texte: row.querySelector('[data-f="texte"]').value }).then(function (ok) { if (ok) { S.edit = ""; render(); } });
      }
      else if (b.dataset.del && confirm("Supprimer cette idée ? Elle ne pourra pas être récupérée.")) act("/ideas/delete", { id: b.dataset.del });
    });
    $("ideasList").addEventListener("change", function (e) {
      var t = e.target; if (t.dataset && t.dataset.st) act("/ideas/update", { id: t.dataset.st, statut: t.value });
    });
  }
  window.HubIdeas = { open: open, reload: load, montrer: montrer };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
