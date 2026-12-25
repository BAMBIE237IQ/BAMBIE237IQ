/* vues.js — le menu du Hub : Réponses, Idées, Projets, Atelier (assistant + code + navigateur).
   Une seule vue visible à la fois ; la dernière ouverte est retrouvée au lancement.
   Chaque écran écoute l'événement « hub:vue » pour charger ses données quand il s'affiche. */
(function () {
  "use strict";
  var VUES = {
    reponses: { zone: "repPanel", bouton: "repBtn", titre: "Réponses" },
    idees: { zone: "ideasPanel", bouton: "ideasBtn", titre: "Idées" },
    projets: { zone: "appsPanel", bouton: "appsBtn", titre: "Projets" },
    atelier: { zone: "workspace", bouton: "atelierBtn", titre: "Atelier" }
  };
  var actuelle = "";
  function $(id) { return document.getElementById(id); }

  function aller(v) {
    if (!VUES[v]) v = "reponses";
    if (v === actuelle) return false;
    actuelle = v;
    Object.keys(VUES).forEach(function (k) {
      var on = k === v, b = $(VUES[k].bouton);
      $(VUES[k].zone).hidden = !on;
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    document.body.setAttribute("data-vue", v);
    document.title = VUES[v].titre + " | Hub Projets IA";
    try { localStorage.setItem("hub.vue", v); } catch (e) {}
    document.dispatchEvent(new CustomEvent("hub:vue", { detail: { vue: v } }));
    return true;
  }
  function theme() {
    var sombre = window.HubTheme.actuel() === "sombre", b = $("themeBtn");
    b.innerHTML = window.HubIcon(sombre ? "soleil" : "lune") + "<span>" + (sombre ? "Mode clair" : "Mode sombre") + "</span>";
    $("themeBtn2").innerHTML = window.HubIcon(sombre ? "soleil" : "lune") + (sombre ? "Passer en mode clair" : "Passer en mode sombre");
  }
  function compter(id, n) { var c = $(id); if (c) c.textContent = n || ""; }

  function init() {
    Object.keys(VUES).forEach(function (k) {
      $(VUES[k].bouton).addEventListener("click", function () {
        if (!aller(k)) document.dispatchEvent(new CustomEvent("hub:vue-rappel", { detail: { vue: k } }));   // clic sur la vue déjà ouverte : retour à son début
      });
    });
    [$("themeBtn"), $("themeBtn2")].forEach(function (b) { b.addEventListener("click", function () { window.HubTheme.basculer(); theme(); }); });
    theme();
    document.addEventListener("keydown", function (e) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var k = { Digit1: "reponses", Digit2: "idees", Digit3: "projets", Digit4: "atelier" }[e.code];
      if (k) { e.preventDefault(); aller(k); }
    });
    var h = (location.hash || "").slice(1), garde = "";
    try { garde = localStorage.getItem("hub.vue") || ""; } catch (e) {}
    aller(VUES[h] ? h : /^(docs|mobile|reindex)$/.test(h) ? "atelier" : garde || "reponses");
  }
  /* Barre de défilement : visible seulement pendant qu'on fait défiler */
  document.addEventListener("scroll", function (e) {
    var t = e.target === document ? document.documentElement : e.target;
    if (!t.classList) return;
    t.classList.add("en-defile"); clearTimeout(t.hubDefile);
    t.hubDefile = setTimeout(function () { t.classList.remove("en-defile"); }, 900);
  }, true);
  window.HubVues = { aller: aller, actuelle: function () { return actuelle; }, existe: function (v) { return !!VUES[v]; }, compter: compter, init: init };
})();
