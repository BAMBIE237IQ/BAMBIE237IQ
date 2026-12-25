/* theme.js — chargé en premier dans <head> : pose le thème avant le premier affichage (pas de flash).
   Clair par défaut ; sombre quand le Hub est ouvert dans Handy Tracker, qui est sombre. Le choix fait à la main est gardé. */
(function () {
  "use strict";
  var racine = document.documentElement, dansHandy = location.pathname.indexOf("/hub/") === 0;
  function lu() { try { return localStorage.getItem("hub.theme") || ""; } catch (e) { return ""; } }
  function poser(t) {
    racine.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "sombre" ? "#121316" : "#ffffff");
    document.dispatchEvent(new CustomEvent("hub:theme", { detail: { theme: t } }));
  }
  if (dansHandy) racine.classList.add("in-handy");
  poser(lu() || (dansHandy ? "sombre" : "clair"));
  window.HubTheme = {
    actuel: function () { return racine.getAttribute("data-theme"); },
    basculer: function () {
      var t = this.actuel() === "sombre" ? "clair" : "sombre";
      try { localStorage.setItem("hub.theme", t); } catch (e) {}
      poser(t); return t;
    }
  };
})();
