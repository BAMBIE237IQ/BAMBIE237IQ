/* md.js — affiche les textes Markdown du Hub SANS internet, et surligne une phrase précise dans un texte affiché.
   Tout le texte est échappé avant d'être mis en forme : une réponse ne peut pas injecter de code dans la page.
   HubMd(texte)                 -> HTML sûr
   HubSurligner(zone, phrases, debut) -> entoure chaque phrase d'un <mark>, renvoie le premier (ou null) */
(function () {
  "use strict";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------- Dans une ligne : gras, italique, code, liens ---------- */
  function ligne(texte) {
    var garde = [];
    function met(html) { garde.push(html); return "\u0001" + (garde.length - 1) + "\u0002"; }
    var s = String(texte).replace(/[\u0001\u0002]/g, "");
    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g, function (m, c) { return met(esc(c)); });
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, function (m, t, c) { return met("<code>" + esc(c.replace(/^ (.+) $/, "$1")) + "</code>"); });
    s = s.replace(/<br\s*\/?>/gi, "\n");
    s = s.replace(/<(https?:\/\/[^\s<>]+)>/g, function (m, u) { return met(lien(u, esc(u))); });
    s = s.replace(/!?\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*(?:<([^>]*)>|((?:[^()\s]|\([^()]*\))+)|([^()]*?))(?:\s+"[^"]*")?\s*\)/g, function (m, t, a, b, c) {
      return met(lien(a || b || c || "", forme(esc(t))));
    });
    s = s.replace(/(^|[^\w@/])(https?:\/\/[^\s<>"'»«]+)/g, function (m, avant, u) {
      var fin = (u.match(/[.,;:!?)\]*_]+$/) || [""])[0];
      if (fin.charAt(0) === ")" && (u.match(/\(/g) || []).length >= (u.match(/\)/g) || []).length) fin = "";
      u = u.slice(0, u.length - fin.length);
      return avant + met(lien(u, esc(u))) + fin;
    });
    s = forme(esc(s)).replace(/ (?=[:;?!»](?:[\s<\u0001]|$))/g, "\u00a0").replace(/« /g, "«\u00a0")          // la ponctuation reste avec son mot
      .replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0").replace(/(\d) (?=(?:FCFA|%|€|Ko|Mo|Go)(?![\wÀ-ÿ]))/g, "$1\u00a0")   // et un montant ne se coupe pas
      .replace(/\n/g, "<br>");
    for (var k = 0; k < 4 && /\u0001\d+\u0002/.test(s); k++) s = s.replace(/\u0001(\d+)\u0002/g, function (m, n) { return garde[+n]; });
    return s;
  }
  function lien(u, contenu) {
    // Seules les vraies adresses sont cliquables ; un chemin de fichier s'affiche tel quel, avec le chemin au survol
    if (/^(https?:|mailto:|tel:)/i.test(u)) return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + contenu + "</a>";
    return '<span class="md-chemin" title="' + esc(u) + '">' + contenu + "</span>";
  }
  function forme(s) {
    return s
      .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
      .replace(/(^|[^\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, "$1<em>$2</em>")
      .replace(/(^|[^\w_])_(?=[^\s_])([^_]*?[^\s_])_(?![\w_])/g, "$1<em>$2</em>")
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
  }

  /* ---------- Les blocs : titres, listes, tableaux, code, citations ---------- */
  var PUCE = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/, TITRE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/, TRAIT = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  var CLOTURE = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)/, SEPARE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  function largeur(s) { return s.replace(/\t/g, "    ").length; }
  function retrait(l) { return largeur(/^\s*/.exec(l)[0]); }
  function sansRetrait(l, n) { l = l.replace(/^\t+/, function (t) { return t.replace(/\t/g, "    "); }); var i = 0; while (i < n && l.charAt(i) === " ") i++; return l.slice(i); }
  function estTableau(L, i) { return L[i].indexOf("|") >= 0 && i + 1 < L.length && L[i + 1].indexOf("|") >= 0 && SEPARE.test(L[i + 1]); }
  function debutBloc(L, i) { return CLOTURE.test(L[i]) || TITRE.test(L[i]) || TRAIT.test(L[i]) || /^\s{0,3}>/.test(L[i]) || PUCE.test(L[i]) || estTableau(L, i); }

  function cellules(l) {
    var s = l.trim().replace(/^\|/, "").replace(/\\\|/g, "\u0003"), out = [], cur = "", code = false;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "`") code = !code && s.indexOf("`", i + 1) >= 0;
      if (c === "|" && !code) { out.push(cur); cur = ""; } else cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out.map(function (x) { return x.trim().replace(/\u0003/g, "|"); });
  }
  function tableau(L, i, out) {
    var tete = cellules(L[i]), sens = cellules(L[i + 1]).map(function (c) { return /^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""; }), n = tete.length;
    function rang(cel, t) {
      var h = "";
      for (var k = 0; k < n; k++) h += "<" + t + (sens[k] ? ' style="text-align:' + sens[k] + '"' : "") + ">" + ligne(cel[k] || "") + "</" + t + ">";
      return "<tr>" + h + "</tr>";
    }
    var h = '<div class="md-table"><table><thead>' + rang(tete, "th") + "</thead><tbody>";
    i += 2;
    while (i < L.length && L[i].trim() && L[i].indexOf("|") >= 0) h += rang(cellules(L[i++]), "td");
    out.push(h + "</tbody></table></div>");
    return i;
  }
  function liste(L, i, out) {
    var m = PUCE.exec(L[i]), base = largeur(m[1]), ordre = /\d/.test(m[2]), items = [], aere = false, debut = ordre ? parseInt(m[2], 10) : 1, vide = false;
    var dedans = 0;
    while (i < L.length) {
      var l = L[i];
      if (!l.trim()) {
        var j = i; while (j < L.length && !L[j].trim()) j++;
        if (j >= L.length) { i = j; break; }
        var p = PUCE.exec(L[j]);
        if (retrait(L[j]) >= dedans || (p && Math.abs(largeur(p[1]) - base) <= 1 && /\d/.test(p[2]) === ordre)) { vide = true; if (items.length) items[items.length - 1].push(""); i = j; continue; }
        break;
      }
      m = PUCE.exec(l);
      if (m && largeur(m[1]) <= base + 1 && !(TRAIT.test(l))) {
        if (/\d/.test(m[2]) !== ordre || largeur(m[1]) < base - 1) break;
        if (vide && items.length) aere = true;
        dedans = largeur(m[1]) + m[2].length + Math.min(largeur(m[3]) || 1, 4);
        items.push([m[4]]); vide = false; i++; continue;
      }
      if (retrait(l) > base || (!vide && !debutBloc(L, i))) { if (vide && retrait(l) >= dedans && !PUCE.test(l)) aere = true; items[items.length - 1].push(sansRetrait(l, dedans)); vide = false; i++; continue; }
      break;
    }
    out.push((ordre ? "<ol" + (debut !== 1 ? ' start="' + debut + '"' : "") + ">" : "<ul>") + items.map(function (x) {
      var c = /^\[([ xX])\]\s+/.exec(x[0]);
      if (c) x[0] = x[0].slice(c[0].length);
      var h = blocs(x);
      if (!aere) h = h.replace(/^<p>([\s\S]*?)<\/p>/, "$1");
      return "<li" + (c ? ' class="md-case' + (c[1] === " " ? "" : " faite") + '"' : "") + ">" + h + "</li>";
    }).join("") + (ordre ? "</ol>" : "</ul>"));
    return i;
  }
  function blocs(L) {
    var out = [], i = 0, m;
    while (i < L.length) {
      var l = L[i];
      if (!l.trim()) { i++; continue; }
      if ((m = CLOTURE.exec(l))) {
        var fin = new RegExp("^\\s*" + (m[2].charAt(0) === "`" ? "`" : "~") + "{" + m[2].length + ",}\\s*$"), code = [], r = largeur(m[1]);
        i++;
        while (i < L.length && !fin.test(L[i])) code.push(sansRetrait(L[i++], r));
        i++;
        out.push("<pre><code" + (m[3] ? ' class="language-' + esc(m[3]) + '"' : "") + ">" + esc(code.join("\n")) + "</code></pre>");
        continue;
      }
      if ((m = TITRE.exec(l))) { out.push("<h" + m[1].length + ">" + ligne(m[2]) + "</h" + m[1].length + ">"); i++; continue; }
      if (TRAIT.test(l)) { out.push("<hr>"); i++; continue; }
      if (/^\s{0,3}>/.test(l)) {
        var q = [];
        while (i < L.length && (/^\s{0,3}>/.test(L[i]) || (L[i].trim() && !debutBloc(L, i)))) q.push(L[i++].replace(/^\s{0,3}>\s?/, ""));
        out.push("<blockquote>" + blocs(q) + "</blockquote>"); continue;
      }
      if (estTableau(L, i)) { i = tableau(L, i, out); continue; }
      if (PUCE.test(l)) { i = liste(L, i, out); continue; }
      var par = [l.replace(/^\s+/, "")]; i++;
      var niveau = 0;
      while (i < L.length && L[i].trim()) {
        if (/^\s{0,3}=+\s*$/.test(L[i])) { niveau = 1; i++; break; }
        if (/^\s{0,3}-{2,}\s*$/.test(L[i])) { niveau = 2; i++; break; }
        if (debutBloc(L, i) && !(PUCE.test(L[i]) && /^\s*\d/.test(L[i]) && !/^\s*1[.)]/.test(L[i]))) break;
        par.push(L[i++].replace(/^\s+/, ""));
      }
      out.push(niveau ? "<h" + niveau + ">" + ligne(par.join("\n")) + "</h" + niveau + ">" : "<p>" + ligne(par.join("\n").replace(/\s+$/, "")) + "</p>");
    }
    return out.join("\n");
  }
  window.HubMd = function (texte) { return blocs(String(texte == null ? "" : texte).replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")); };

  /* ---------- Surligneur : la phrase citée, retrouvée dans le texte affiché même si la mise en forme la coupe ---------- */
  function lettre(c) { return c.replace(/œ/g, "oe").replace(/Œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function plat(s) { var o = ""; for (var i = 0; i < s.length; i++) o += lettre(s.charAt(i)); return o; }
  function aplatir(zone) {
    var w = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), n, t = "", ou = [], noeuds = [];
    while ((n = w.nextNode())) {
      if (n.parentNode.closest && n.parentNode.closest(".copy-btn,.code-lang")) continue;
      noeuds.push(n);
      for (var i = 0; i < n.nodeValue.length; i++) { var c = lettre(n.nodeValue.charAt(i)); for (var k = 0; k < c.length; k++) { t += c.charAt(k); ou.push([noeuds.length - 1, i]); } }
    }
    return { texte: t, ou: ou, noeuds: noeuds };
  }
  function entourer(p, a, b) {
    // a et b : positions (incluses) dans le texte aplati -> un <mark> par morceau de texte traversé
    var d = p.ou[a], f = p.ou[b], premier = null;
    for (var k = d[0]; k <= f[0]; k++) {
      var n = p.noeuds[k], de = k === d[0] ? d[1] : 0, fin = k === f[0] ? f[1] + 1 : n.nodeValue.length;
      if (k === f[0]) while (fin < n.nodeValue.length && /[.!?…»)%€]/.test(n.nodeValue.charAt(fin))) fin++;
      if (!n.nodeValue.slice(de, fin).trim()) continue;
      var r = document.createRange(), mk = document.createElement("mark");
      r.setStart(n, de); r.setEnd(n, fin);
      try { r.surroundContents(mk); } catch (e) { continue; }
      premier = premier || mk;
    }
    return premier;
  }
  window.HubSurligner = function (zone, phrases, debut) {
    var premier = null;
    (phrases || []).forEach(function (ph) {
      var essais = [ph, String(ph).replace(/^\s*(\d{1,3}[.)]|[-*+•])\s+/, "")].concat(String(ph).split(/(?<=[.;:!?])\s+|\n/).filter(function (x) { return plat(x).length >= 18; }));
      for (var i = 0; i < essais.length; i++) {
        var cherche = plat(essais[i]); if (cherche.length < 4) continue;
        var p = aplatir(zone), depart = debut ? p.texte.indexOf(plat(debut).slice(0, 60)) : 0;
        var a = p.texte.indexOf(cherche, Math.max(0, depart)); if (a < 0) a = p.texte.indexOf(cherche);
        if (a >= 0) { var mk = entourer(p, a, a + cherche.length - 1); premier = premier || mk; break; }
      }
    });
    return premier;
  };
})();
