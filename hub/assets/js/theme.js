/* theme.js — chargé en premier dans <head> : pose le thème avant le premier affichage (pas de flash).
   Rouge et noir par défaut, partout. Le thème clair reste possible à la main ; ce choix est gardé sur l'appareil. */
(function () {
  "use strict";
  var racine = document.documentElement, dansHandy = location.pathname.indexOf("/hub/") === 0;
  function lu() { try { return localStorage.getItem("hub.theme.v2") || ""; } catch (e) { return ""; } }
  function poser(t) {
    racine.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", t === "clair" ? "#ffffff" : "#0b0b0b");
    document.dispatchEvent(new CustomEvent("hub:theme", { detail: { theme: t } }));
  }
  if (dansHandy) racine.classList.add("in-handy");
  poser(lu() === "clair" ? "clair" : "sombre");
  window.HubTheme = {
    actuel: function () { return racine.getAttribute("data-theme"); },
    basculer: function () {
      var t = this.actuel() === "sombre" ? "clair" : "sombre";
      try { localStorage.setItem("hub.theme.v2", t); } catch (e) {}
      poser(t); return t;
    }
  };
})();
