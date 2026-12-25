/* reponses.js — « Réponses » : l'accueil du Hub.
   1. On pose une question : le Hub donne le passage des textes gardés qui répond, la phrase exacte surlignée.
      - pendant la frappe : recherche instantanée sur le PC (GET /recherche) ;
      - Entrée ou « Chercher » : l'IA lit ces passages et répond en une phrase (POST /recherche/demander).
   2. Sans question : toutes les réponses de Claude rangées par jour, filtrées par mot-clé, projet ou sujet.
   À droite, le texte complet. Données : /reponses (reponses.py) et /recherche (recherche.py). */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function ic(n) { return window.HubIcon(n); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function req(url, body) {
    var opt = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(typeof d.detail === "string" ? d.detail : "Erreur " + r.status); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function garde(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch (e) {} return ""; }

  var S = { d: { projets: [], types: {}, counts: {}, reponses: [], total: 0 }, mots: [], projet: garde("hub.rep.projet"), type: "", tri: "", mot: "",
            q: "", res: null, choisi: 0, cur: null, edit: false, index: false, tour: 0, lecture: 0, main: false, haut: 0 };

  /* ---------- Dates ---------- */
  function jourDe(at) { var d = new Date(at * 1000); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function nomJour(t) {
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    var n = Math.round((auj.getTime() - t) / 864e5);
    if (n === 0) return "Aujourd'hui";
    if (n === 1) return "Hier";
    var d = new Date(t), s = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() === auj.getFullYear() ? undefined : "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function heure(at) { var d = new Date(at * 1000); return String(d.getHours()).padStart(2, "0") + "h" + String(d.getMinutes()).padStart(2, "0"); }
  function dateLongue(at) { return new Date(at * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) + " à " + heure(at); }
  function dateCourte(at) { return new Date(at * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); }

  /* ---------- Liste des réponses ---------- */
  function adresse() {
    var p = [];
    if (S.mot) p.push("mot=" + encodeURIComponent(S.mot));
    if (S.projet) p.push("projet=" + encodeURIComponent(S.projet));
    if (S.type) p.push("type=" + encodeURIComponent(S.type));
    if (S.tri) p.push("tri=" + S.tri);
    return "/reponses" + (p.length ? "?" + p.join("&") : "");
  }
  function charger() {
    return req(adresse()).then(function (d) {
      S.d = d;
      if (S.projet && d.projets.indexOf(S.projet) < 0) { S.projet = ""; garde("hub.rep.projet", ""); return charger(); }
      window.HubVues.compter("repCount", d.total);
      filtres();
      if (!S.q) { liste(); if (!S.cur && !S.main && large() && d.reponses.length) ouvrir({ src: "reponse", id: d.reponses[0].id, seul: true }); }
    }).catch(function () {
      $("repList").innerHTML = '<p class="vide">Le Hub ne répond pas. Relance <code>lancer_hub.bat</code>, cette page se remplira toute seule.</p>';
    });
  }
  function chargerMots() {
    return req("/recherche/mots" + (S.projet ? "?projet=" + encodeURIComponent(S.projet) : "")).then(function (d) { S.mots = d.mots || []; mots(); }).catch(function (e) { S.mots = []; mots(); if (e.status === 404) ancien(); });
  }
  // Le Hub a été mis à jour pendant qu'il tournait : la page est neuve, son moteur est encore l'ancien
  function ancien() {
    $("repAncien").hidden = false; $("repAide").hidden = true;
    if (S.q) { bloc(""); $("repTitreListe").textContent = "Réponses"; $("repList").innerHTML = '<p class="vide">La recherche s\'allume dès que le Hub a redémarré.</p>'; }
  }
  function options(liste, choisi, premier) {
    return '<option value="">' + esc(premier) + "</option>" + liste.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === choisi ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  }
  function filtres() {
    var d = S.d;
    $("repProjets").innerHTML = options(d.projets.map(function (p) { return [p, p + " (" + (d.counts[p] || 0) + ")"]; }), S.projet, "Tous les projets");
    $("repTypes").innerHTML = options(Object.keys(d.types || {}).map(function (k) { return [k, d.types[k]]; }), S.type, "Tous les sujets");
    $("repSort").value = S.tri;
  }
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }
  function liste() {
    var r = S.d.reponses, h = "", jour = null;
    $("repTitreListe").textContent = pluriel(r.length, "réponse");
    $("repMotActif").hidden = !S.mot;
    $("repMotActif").innerHTML = S.mot ? "Mot-clé : <b>" + esc(S.mot) + '</b><button type="button" class="icon-btn" id="repMotEnlever" title="Enlever le mot-clé" aria-label="Enlever le mot-clé ' + esc(S.mot) + '">' + ic("fermer") + "</button>" : "";
    $("repSort").hidden = false;
    r.forEach(function (x) {
      var g = x.epingle ? "p" : jourDe(x.at);
      if (g !== jour) { h += (jour === null ? "" : "</div>") + '<h3 class="rep-jour">' + (g === "p" ? "Épinglées" : esc(nomJour(g))) + '</h3><div class="rep-rangs">'; jour = g; }
      h += '<button type="button" class="rep-rang" data-src="reponse" data-id="' + esc(x.id) + '"' + (S.cur && S.cur.id === x.id ? ' aria-current="true"' : "") + '><span class="rep-heure">' + (x.epingle ? ic("epingle") : heure(x.at)) +
        '</span><span class="rep-corps"><span class="rep-titre">' + esc(x.titre) + '</span><span class="rep-sous">' + esc(x.projet) + (x.epingle ? "<span>" + dateCourte(x.at) + "</span>" : "") + (x.maj ? "<span>mise à jour</span>" : "") + "</span></span></button>";
    });
    $("repList").innerHTML = h ? h + "</div>" : '<p class="vide">' + (S.mot || S.type || S.projet ? "Aucune réponse avec ces filtres." : "Aucune réponse pour l'instant. Chaque réponse de Claude arrive ici toute seule à la fin de son travail.") + "</p>";
  }

  /* ---------- Mots-clés ---------- */
  function boutonMot(m) { return '<button type="button" class="mot" data-mot="' + esc(m.mot) + '" aria-pressed="' + (S.mot === m.mot) + '">' + esc(m.mot) + (m.n ? " <span>" + m.n + "</span>" : "") + "</button>"; }
  function mots() {
    var m = S.mots, zone = $("repMots");
    zone.hidden = !m.length || !!S.q;
    if (!m.length) return;
    var courts = m.slice(0, 12);
    if (S.mot && !courts.some(function (x) { return x.mot === S.mot; })) courts.unshift(m.filter(function (x) { return x.mot === S.mot; })[0] || { mot: S.mot, n: 0 });
    zone.innerHTML = courts.map(boutonMot).join("") + '<button type="button" class="mot mot-index" id="repIndexBtn" aria-expanded="' + S.index + '" aria-controls="repIndex">' + ic("index") + (S.index ? "Fermer l'index" : "Tout l'index") + "</button>";
    var ix = $("repIndex");
    ix.hidden = !S.index || !!S.q;
    if (ix.hidden) return;
    var lettres = {};
    m.forEach(function (x) { var c = x.mot.normalize("NFD").charAt(0).toUpperCase(); if (!/[A-Z]/.test(c)) c = "0-9"; (lettres[c] = lettres[c] || []).push(x); });
    ix.innerHTML = Object.keys(lettres).sort().map(function (c) {
      return '<section><h2>' + c + "</h2>" + lettres[c].sort(function (a, b) { return a.mot.localeCompare(b.mot, "fr"); }).map(boutonMot).join("") + "</section>";
    }).join("");
  }
  function choisirMot(m) {
    S.mot = S.mot === m ? "" : m; S.index = false; S.cur = null; S.main = false;
    if (S.q) vider(true);
    mots(); charger();
    $("repDefile").classList.remove("lit");
  }

  /* ---------- Dernières questions ---------- */
  function questions() { try { return JSON.parse(garde("hub.rep.questions") || "[]"); } catch (e) { return []; } }
  function retenir(q) { garde("hub.rep.questions", JSON.stringify([q].concat(questions().filter(function (x) { return x !== q; })).slice(0, 6))); }
  function dernieres() {
    var l = S.q ? [] : questions().slice(0, 4);
    $("repDernieres").hidden = !l.length;
    $("repDernieres").innerHTML = l.length ? "<span>Dernières questions</span>" + l.map(function (q) { return '<button type="button" data-question="' + esc(q) + '">' + esc(q) + "</button>"; }).join("") : "";
  }

  /* ---------- Chercher ---------- */
  function params() { return "q=" + encodeURIComponent(S.q) + (S.projet ? "&projet=" + encodeURIComponent(S.projet) : "") + (S.type ? "&type=" + encodeURIComponent(S.type) : ""); }
  function instantane() {
    var t = ++S.tour, q = S.q;
    return req("/recherche?" + params()).then(function (d) { if (t !== S.tour) return null; S.res = d; S.resQ = q; S.choisi = -1; passages(); return d; })
      .catch(function (e) { if (t !== S.tour) return null; if (e.status === 404) ancien(); else $("repList").innerHTML = '<p class="vide">Le Hub ne répond pas. Relance <code>lancer_hub.bat</code>.</p>'; return null; });
  }
  function demander() {
    S.q = $("repQ").value.trim();
    if (!S.q) { $("repQ").focus(); return; }
    retenir(S.q); etat();
    S.main = false;
    var t = ++S.tour, q = S.q;
    bloc("attente");
    // Les passages trouvés sur le PC s'affichent tout de suite, l'IA les lit pendant ce temps
    req("/recherche?" + params()).then(function (d) {
      if (t !== S.tour) return;
      S.res = d; S.resQ = q; S.choisi = 0; passages(); if (large()) montrer(0, true);
    }).catch(function () {});
    req("/recherche/demander", { q: q, projet: S.projet, type: S.type }).then(function (d) {
      if (t !== S.tour) return;
      var lu = S.main && S.res && S.res.passages[S.choisi];
      S.res = d; S.resQ = q;
      bloc(d.reponse ? "ia" : "sans_ia");
      if (lu) { S.choisi = d.passages.findIndex(function (x) { return x.src === lu.src && x.doc === lu.doc && x.texte === lu.texte; }); passages(); }   // on lisait déjà un passage : il reste ouvert
      else { S.choisi = 0; passages(); if (large()) montrer(0, true); }
    }).catch(function (e) {
      if (t !== S.tour) return;
      if (e.status === 404) { ancien(); return; }
      if (S.res && S.resQ === q) { S.res.ia = "indisponible"; bloc("sans_ia"); } else bloc("erreur", e.message);
    });
  }
  function etat() {
    var a = !!S.q;
    boutons();
    $("repAide").hidden = a || !$("repAncien").hidden; $("repMots").hidden = a || !S.mots.length; $("repIndex").hidden = a || !S.index;
    $("repPanel").classList.toggle("en-recherche", a);
    taille(); dernieres();
    if (!a) { bloc(""); $("repCompris").hidden = true; }
  }
  function vider(muet) {
    ++S.tour; S.q = ""; S.res = null; $("repQ").value = ""; taille(); etat();
    $("repDefile").classList.remove("lit");
    if (!muet) { mots(); liste(); $("repQ").focus(); }
  }
  function compris(d) {
    var c = d.compris || {}, l = [];
    if (c.periode) l.push("Période cherchée : <b>" + esc(c.periode) + "</b>");
    (c.corriges || []).forEach(function (x) { l.push("J'ai lu <b>" + esc(x[1]) + "</b> pour « " + esc(x[0]) + " »"); });
    if (S.projet) l.push("Seulement dans <b>" + esc(S.projet) + "</b>");
    $("repCompris").hidden = !l.length; $("repCompris").innerHTML = l.map(function (x) { return "<span>" + x + "</span>"; }).join("");
  }
  function passages() {
    var d = S.res; if (!d) return;
    compris(d);
    var preuves = d.preuves || 0, p = d.passages;
    $("repMotActif").hidden = true; $("repSort").hidden = true;
    $("repTitreListe").textContent = !p.length ? "Aucun passage" : d.trouve ? "Passages trouvés" : "Ce qui s'en rapproche le plus";
    var h = '<div class="rep-rangs">';
    p.forEach(function (x, i) {
      if (preuves && i === preuves) h += '</div><h3 class="rep-jour">Autres passages</h3><div class="rep-rangs">';
      h += '<button type="button" class="rep-rang rep-passage" data-i="' + i + '"' + (i === S.choisi ? ' aria-current="true"' : "") + '><span class="rep-cite">' + dit(x).slice(0, 2).map(function (c) { return "<span>" + esc(insecable(c)) + "</span>"; }).join(" ") +
        '</span><span class="rep-source">' + (x.src === "idee" ? ic("idees") + "Idée : " : x.src === "fiche" ? ic("fiche") + "Fiche : " : "") + esc(x.titre) + '</span><span class="rep-sous">' + esc(x.projet) + "<span>" + nomJour(jourDe(x.at)).toLowerCase() + "</span></span></button>";
    });
    $("repList").innerHTML = p.length ? h + "</div>" : '<p class="vide">Rien dans tes textes ne parle de ça.</p>';
    if ((d.proches || []).length) $("repList").insertAdjacentHTML("beforeend", '<div class="rep-proches"><p>Essaie avec un de ces mots-clés :</p>' + d.proches.map(function (m) { return boutonMot({ mot: typeof m === "string" ? m : m.mot, n: 0 }); }).join("") + "</div>");
  }
  function insecable(t) { return String(t).replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0").replace(/(\d) (?=(FCFA|%|€|h|min|jours?|mois|ans?)\b)/g, "$1\u00a0").replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0"); }
  function dit(x) { return x.lire && x.lire.length ? x.lire : x.cite || []; }
  function niveau(t) { return t.length <= 120 ? "n1" : t.length <= 260 ? "n2" : "n3"; }
  function bloc(sorte, message) {
    var z = $("repReponse"), d = S.res || {}, t = "", h = "";
    z.hidden = !sorte;
    if (sorte === "attente") h = '<p class="rep-attente"><span class="typing"><span></span><span></span><span></span></span>Je lis les passages qui en parlent…</p>';
    else if (sorte === "ia") {
      t = d.reponse.texte; var n = d.preuves || 0;
      h = '<p class="rep-grand ' + niveau(t) + '">' + esc(insecable(t)) + "</p><p class=\"rep-note\"><span>" + (d.trouve && n
        ? "Réponse écrite par l'IA d'après " + (n > 1 ? n + " passages" : "un passage") + " de tes textes. " + (t.indexOf("•••") >= 0 ? "Les codes lui sont cachés : tu les vois dans le passage surligné." : "La phrase d'origine est surlignée.")
        : "Aucun de tes textes ne répond vraiment à cette question.") + '</span><button type="button" class="lien" data-copier="1">' + ic("copier") + "Copier</button></p>";
    } else if (sorte === "sans_ia") {
      var p = (d.passages || [])[0]; t = p && dit(p)[0] || "";
      if (t) h = '<p class="rep-grand ' + niveau(t) + '">' + esc(insecable(t)) + "</p>";
      h += '<p class="rep-note"><span>' + (d.ia === "sans_cle" ? "Aucune clé d'IA n'est enregistrée : " + (t ? "voici la phrase de tes textes qui s'en rapproche le plus." : "la recherche marche sans elle, mais ne rédige pas la réponse.")
        : d.ia === "rien_a_lire" ? "Rien dans tes textes ne parle de ça." : "L'IA n'a pas répondu. " + (t ? "Voici la phrase de tes textes qui s'en rapproche le plus." : "")) + "</span>" +
        (d.ia === "sans_cle" ? '<button type="button" class="lien" data-cle="1">Ajouter une clé</button>' : d.ia === "indisponible" ? '<button type="button" class="lien" data-encore="1">' + ic("actualiser") + "Réessayer</button>" : "") + "</p>";
    } else if (sorte === "erreur") h = '<p class="rep-note"><span>La recherche a échoué : ' + esc(message) + '</span><button type="button" class="lien" data-encore="1">' + ic("actualiser") + "Réessayer</button></p>";
    z.innerHTML = h; z.dataset.texte = t;
  }

  /* ---------- Lire un texte en entier ---------- */
  function large() { return $("repPanel").clientWidth >= 860; }
  function enHaut() { $("repDefile").scrollTop = 0; $("repGauche").scrollTop = 0; }
  function montrer(i, seul) {
    var p = S.res && S.res.passages[i]; if (!p) return;
    S.choisi = i;
    $("repList").querySelectorAll("[data-i]").forEach(function (b) { if (+b.dataset.i === i) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    var autres = S.res.passages.slice(0, S.res.preuves || 0).filter(function (x) { return x !== p && x.src === p.src && x.doc === p.doc; });
    ouvrir({ src: p.src, id: p.doc, cites: autres.reduce(function (l, x) { return l.concat(x.cite); }, p.cite.slice()), debut: p.texte, seul: seul });
  }
  /* o : {src, id, cites, debut, seul} — seul : ouvert par le Hub, pas par un clic */
  function ouvrir(o) {
    var t = ++S.lecture;
    var url = o.src === "reponse" ? "/reponses/one/" + encodeURIComponent(o.id) : "/recherche/doc?src=" + encodeURIComponent(o.src) + "&id=" + encodeURIComponent(o.id);
    return req(url).then(function (r) {
      if (t !== S.lecture) return;
      r.src = o.src; r.id = o.id; r.texte = o.src === "reponse" ? r.reponse : r.texte;
      S.cur = r; S.cites = o.cites; S.debut = o.debut; S.edit = false;
      lire();
      $("repList").querySelectorAll(".rep-rang[data-id]").forEach(function (b) { if (b.dataset.id === o.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
      if (!o.seul && !large()) { S.haut = $("repDefile").scrollTop; $("repDefile").classList.add("lit"); $("repDefile").scrollTop = 0; $("repArticle").focus({ preventScroll: true }); }
      viser();
    }).catch(function () { toast("Ce texte est introuvable", "err"); });
  }
  function media(f) { return (window.HUB_API || "") + "/reponses/media/" + encodeURIComponent(f); }
  function lire() {
    var r = S.cur, rep = r.src === "reponse", a = $("repArticle");
    $("repBar").hidden = !rep || S.edit;
    if (S.edit) {
      a.innerHTML = '<form id="repEdForm" class="rep-edition"><label>Titre<input type="text" id="repEdTitre" value="' + esc(r.titre) + '"></label><label>Mots-clés, séparés par des virgules<input type="text" id="repEdTags" value="' + esc((r.tags || []).join(", ")) + '"></label>' +
        '<label>Texte<textarea id="repEdTexte" rows="18">' + esc(r.texte) + '</textarea></label><div class="rangee"><button type="submit" class="btn btn-primary" id="repEdSave">Enregistrer</button><button type="button" class="btn" id="repEdCancel">Annuler</button></div></form>';
      return;
    }
    if (rep) { $("repPin").innerHTML = ic("epingle") + (r.epingle ? "Désépingler" : "Épingler"); $("repPin").setAttribute("aria-pressed", String(!!r.epingle)); }
    var cles = r.mots && r.mots.length ? r.mots : r.tags || [];
    var images = (r.images || []).map(function (f, i) { return '<a href="' + esc(media(f)) + '" target="_blank" rel="noopener"><img src="' + esc(media(f)) + '" alt="Image ' + (i + 1) + ' jointe à la réponse" loading="lazy"></a>'; }).join("");
    a.innerHTML = '<h2>' + esc(r.titre) + '</h2><p class="rep-infos"><span>' + dateLongue(r.at) + "</span>" + (rep ? '<select id="repMove" aria-label="Projet où cette réponse est rangée" title="Ranger dans un autre projet">' + S.d.projets.map(function (p) { return "<option" + (p === r.projet ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("") + "</select>" : "<span>" + esc(r.projet) + "</span>") + (rep ? "<span>" + esc(S.d.types[r.type] || "Autre") + "</span>" : "<span>" + (r.src === "idee" ? "Idée" : "Fiche de suivi") + "</span>") + "</p>" +
      questionHtml(r.question) +
      '<div class="md rep-body">' + window.HubMd(r.texte) + "</div>" +
      (images ? '<div class="rep-imgs">' + images + "</div>" : "") +
      (rep && cles.length ? '<div class="rep-cles"><p>Mots-clés</p>' + cles.map(function (m) { return boutonMot({ mot: m }); }).join("") + "</div>" : "") +
      (r.src === "idee" ? '<button type="button" class="btn" data-idees="1">' + ic("idees") + "Voir dans Idées</button>" : "");
    var corps = a.querySelector(".rep-body"), premier = corps.firstElementChild;
    if (premier && /^\s*R[ée]ponse du \d/i.test(premier.textContent) && premier.textContent.length < 60) premier.remove();   // la date est déjà affichée au-dessus
    if (window.HubChat) window.HubChat.decorateCode(corps);
  }
  function questionHtml(q) {
    q = String(q || "").trim(); if (!q) return "";
    if (q.length <= 170) return '<div class="rep-question"><b>Ta question</b><p>' + esc(q) + "</p></div>";
    return '<details class="rep-question"><summary><b>Ta question</b><span>' + esc(q.slice(0, 170).replace(/\s+\S*$/, "")) + "…</span></summary><p>" + esc(q) + "</p></details>";
  }
  function viser() {
    var zone = large() ? $("repDroite") : $("repDefile"), corps = $("repArticle").querySelector(".rep-body"), m = null;
    zone.scrollTop = 0;
    if (S.cites && S.cites.length && corps) m = window.HubSurligner(corps, S.cites, S.debut);
    if (!m) return;
    var haut = m.getBoundingClientRect().top - zone.getBoundingClientRect().top;
    if (haut > zone.clientHeight * .45) zone.scrollTop = haut - zone.clientHeight * .28;
  }
  function retour() { $("repDefile").classList.remove("lit"); $("repDefile").scrollTop = S.haut; var b = $("repList").querySelector('[aria-current="true"]'); if (b) b.focus({ preventScroll: true }); }

  /* ---------- Boîte de question ---------- */
  // Dès qu'il y a du texte, « Effacer » prend la place du micro : la question garde toute sa largeur
  function boutons() { var plein = !!$("repQ").value; $("repVider").hidden = !plein; $("repDicter").hidden = plein || !window.HubDictation; }
  function taille() { var t = $("repQ"); t.style.height = "auto"; t.style.height = Math.min(180, t.scrollHeight) + "px"; }
  var timer = 0;
  function frappe() {
    boutons(); taille();
    clearTimeout(timer);
    var v = $("repQ").value.trim();
    if (v === S.q) return;
    timer = setTimeout(function () {
      S.q = v.length >= 2 ? v : "";
      etat(); bloc("");
      if (S.q) instantane(); else { ++S.tour; S.res = null; mots(); liste(); }
    }, 180);
  }
  function filtrer() { S.cur = null; S.main = false; chargerMots(); charger().then(function () { if (S.q) instantane(); }); }

  function init() {
    if (!$("repPanel")) return;
    boutons();
    if (window.innerWidth <= 760) $("repQ").placeholder = "Une question, un mot…";
    $("repForm").addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(timer); demander(); });
    $("repQ").addEventListener("input", frappe);
    $("repQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); clearTimeout(timer); demander(); }
      else if (e.key === "Escape" && $("repQ").value) { e.preventDefault(); vider(); }
    });
    $("repVider").addEventListener("click", function () { vider(); });
    $("repRedemarrer").addEventListener("click", function () {
      var b = this; b.disabled = true; b.textContent = "Le Hub redémarre…";
      window.hubRedemarrer().catch(function (e) {
        b.disabled = false; b.textContent = "Redémarrer le Hub";
        toast(e.status === 404 || e.status === 405 ? "Ferme la fenêtre noire du Hub, puis double-clique sur lancer_hub.bat" : "Le Hub ne répond pas : double-clique sur lancer_hub.bat", "err");
      });
    });
    $("repDicter").addEventListener("click", function () { window.HubDictation.start($("repQ")); });
    $("repDernieres").addEventListener("click", function (e) { var b = e.target.closest("[data-question]"); if (b) { $("repQ").value = b.dataset.question; taille(); demander(); } });
    $("repProjets").addEventListener("change", function () { S.projet = this.value; garde("hub.rep.projet", S.projet); filtrer(); });
    $("repTypes").addEventListener("change", function () { S.type = this.value; filtrer(); });
    $("repSort").addEventListener("change", function () { S.tri = this.value; charger(); });
    $("repPanel").addEventListener("click", function (e) {
      var b = e.target.closest("[data-mot],#repIndexBtn,#repMotEnlever,[data-copier],[data-encore],[data-cle],[data-idees]"); if (!b) return;
      if (b.dataset.mot) { choisirMot(b.dataset.mot); enHaut(); }
      else if (b.id === "repIndexBtn") { S.index = !S.index; mots(); $("repIndexBtn").focus(); }
      else if (b.id === "repMotEnlever") choisirMot(S.mot);
      else if (b.dataset.copier) window.hubCopy($("repReponse").dataset.texte).then(function () { toast("Réponse copiée", "ok"); }, function () { toast("Copie impossible : sélectionne le texte", "err"); });
      else if (b.dataset.encore) demander();
      else if (b.dataset.cle) window.HubSettings.open();
      else if (b.dataset.idees) window.HubIdeas.montrer(S.cur.id);
    });
    $("repList").addEventListener("click", function (e) {
      var b = e.target.closest(".rep-rang"); if (!b) return;
      S.main = true;
      if (b.dataset.i !== undefined) montrer(+b.dataset.i); else ouvrir({ src: "reponse", id: b.dataset.id });
    });
    $("repBack").addEventListener("click", retour);
    $("repEditBtn").addEventListener("click", function () { S.edit = true; lire(); $("repEdTitre").focus(); });
    $("repPin").addEventListener("click", function () {
      req("/reponses/pin", { id: S.cur.id, epingle: !S.cur.epingle }).then(function (d) { toast(d.message, "ok"); S.cur.epingle = !S.cur.epingle; lire(); charger(); }).catch(function (e) { toast(e.message, "err"); });
    });
    $("repCopy").addEventListener("click", function () {
      window.hubCopy("# " + S.cur.titre + "\n\n" + S.cur.texte).then(function () { toast("Texte copié", "ok"); }, function () { toast("Copie impossible : sélectionne le texte", "err"); });
    });
    $("repArticle").addEventListener("change", function (e) {
      if (e.target.id !== "repMove") return;
      var v = e.target.value;
      req("/reponses/update", { id: S.cur.id, projet: v }).then(function () { toast("Déplacée dans « " + v + " »", "ok"); S.cur.projet = v; lire(); charger(); chargerMots(); }).catch(function (e) { toast(e.message, "err"); });
    });
    $("repDelBtn").addEventListener("click", function () {
      if (!S.cur || !confirm("Supprimer cette réponse ? Elle ne pourra pas être récupérée.")) return;
      req("/reponses/delete", { id: S.cur.id }).then(function (d) { toast(d.message, "ok"); S.cur = null; S.main = false; $("repArticle").innerHTML = ""; $("repBar").hidden = true; retour(); charger(); chargerMots(); }).catch(function (e) { toast(e.message, "err"); });
    });
    $("repArticle").addEventListener("click", function (e) { if (e.target.id === "repEdCancel") { S.edit = false; lire(); } });
    $("repArticle").addEventListener("submit", function (e) {
      e.preventDefault();
      req("/reponses/update", { id: S.cur.id, titre: $("repEdTitre").value, tags: $("repEdTags").value, reponse: $("repEdTexte").value })
        .then(function (d) { toast(d.message, "ok"); ouvrir({ src: "reponse", id: S.cur.id, seul: true }); charger(); chargerMots(); }).catch(function (er) { toast(er.message, "err"); });
    });
    document.addEventListener("keydown", function (e) {
      if (window.HubVues.actuelle() !== "reponses" || document.querySelector(".modal-backdrop:not([hidden])")) return;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); focus(); }
      else if (e.key === "Escape" && $("repDefile").classList.contains("lit")) retour();
    });
    if (window.ResizeObserver) {   // la fenêtre s'élargit : la colonne de droite ne reste pas vide
      var avant = large();
      new ResizeObserver(function () {
        var l = large(); taille();
        if (l === avant) return;
        avant = l;
        if (!l || S.cur) return;
        if (S.q && S.res && S.res.passages.length) montrer(Math.max(0, S.choisi || 0), true);
        else if (!S.q && S.d.reponses.length) ouvrir({ src: "reponse", id: S.d.reponses[0].id, seul: true });
      }).observe($("repPanel"));
    }
    setTimeout(function () { if (!S.d.total) charger(); }, 900);   // le nombre de réponses dans le menu
    document.addEventListener("hub:vue", function (e) { if (e.detail.vue === "reponses") { chargerMots(); charger(); dernieres(); } });
    document.addEventListener("hub:vue-rappel", function (e) { if (e.detail.vue === "reponses") { S.mot = ""; S.index = false; S.cur = null; S.main = false; vider(true); mots(); charger(); enHaut(); } });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && window.HubVues.actuelle() === "reponses" && !S.q && !S.edit) charger(); });   // une réponse a pu arriver entre-temps
  }
  function focus() { $("repDefile").classList.remove("lit"); enHaut(); $("repQ").focus(); $("repQ").select(); }
  window.HubReponses = {
    open: function () { window.HubVues.aller("reponses"); }, reload: charger, focus: focus,
    demander: function (q) { window.HubVues.aller("reponses"); $("repQ").value = q; taille(); demander(); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
