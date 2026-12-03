/* settings.js — fenêtre « Paramètres / Clés API » reliée à GET/POST /settings/env. */
(function () {
  "use strict";

  var KEYS = [
    { id: "Gemini", key: "gemini" },
    { id: "Anthropic", key: "anthropic" },
    { id: "Brave", key: "brave" }
  ];
  var lastStatus = null, onChange = function () {};

  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }

  function openModal(id) {
    var m = $(id);
    m.hidden = false;
    requestAnimationFrame(function () { m.classList.add("show"); });
    var first = m.querySelector("input:not([type=checkbox]):not([type=radio]), textarea, button");
    if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function closeModal(m) {
    if (typeof m === "string") m = $(m);
    m.classList.remove("show");
    setTimeout(function () { m.hidden = true; }, 160);
  }
  window.hubModal = { open: openModal, close: closeModal };

  function fill(s) {
    lastStatus = s;
    document.querySelectorAll("#settingsForm input[name=provider]").forEach(function (r) { r.checked = r.value === s.provider; });
    $("geminiModel").textContent = s.models.gemini;
    $("claudeModel").textContent = s.models.claude;
    $("envPath").textContent = s.env_file;
    KEYS.forEach(function (k) {
      var info = s.keys[k.key], dot = $("dot" + k.id), state = $("state" + k.id);
      dot.className = "dot " + (info.set ? "on" : "off");
      dot.title = info.set ? "Clé configurée" : "Aucune clé";
      var txt;
      if (!info.set) txt = "Absente";
      else if (info.source === "Windows") txt = "Variable Windows " + info.hint;
      else txt = "Dans .env " + info.hint;
      if (k.key === "gemini" && info.count > 1) txt += " · " + info.count + " clés (rotation auto)";
      state.textContent = txt;
      state.className = "key-state " + (info.set ? "ok" : "off");
      $("clear" + k.id).checked = false;
    });
    $("inGemini").value = ""; $("inAnthropic").value = ""; $("inBrave").value = "";
  }

  function load() {
    return fetch("/settings/env").then(function (r) { return r.json(); }).then(fill);
  }

  function submit(e) {
    e.preventDefault();
    var body = {};
    var prov = document.querySelector("#settingsForm input[name=provider]:checked");
    if (prov && (!lastStatus || prov.value !== lastStatus.provider)) body.provider = prov.value;
    var gem = $("inGemini").value.trim(), ant = $("inAnthropic").value.trim(), brv = $("inBrave").value.trim();
    if ($("clearGemini").checked) body.gemini_keys = ""; else if (gem) body.gemini_keys = gem;
    if ($("clearAnthropic").checked) body.anthropic_key = ""; else if (ant) body.anthropic_key = ant;
    if ($("clearBrave").checked) body.brave_key = ""; else if (brv) body.brave_key = brv;
    if (!Object.keys(body).length) { closeModal("settingsModal"); return; }
    var btn = $("saveSettingsBtn");
    btn.disabled = true; btn.textContent = "Enregistrement…";
    fetch("/settings/env", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.detail || "HTTP " + r.status); return d; }); })
      .then(function (s) {
        fill(s);
        toast("Paramètres enregistrés dans .env", "ok");
        onChange(s);
        closeModal("settingsModal");
      })
      .catch(function (err) { toast(err.message, "err"); })
      .finally(function () { btn.disabled = false; btn.textContent = "Enregistrer"; });
  }

  window.HubSettings = {
    open: function () { load().then(function () { openModal("settingsModal"); }).catch(function () { toast("Serveur injoignable", "err"); }); },
    init: function (changed) {
      onChange = changed || onChange;
      $("settingsBtn").addEventListener("click", window.HubSettings.open);
      $("settingsForm").addEventListener("submit", submit);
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
