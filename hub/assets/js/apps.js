/* apps.js — panneau « 🚀 Applis » : lancer n'importe quel projet et l'afficher dans le navigateur du Hub.
   Le Hub choisit tout seul comment lancer (npm run dev, petit serveur de fichiers, python…) : voir launcher.py. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function toast(m, k) { if (window.hubToast) window.hubToast(m, k); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "Erreur " + r.status); return d; });
    });
  }

  var KIND = { npm: "Node (npm)", static: "Page web", python: "Python", none: "rien à lancer" };
  var STATE = { stopped: "", starting: "⏳ démarrage…", running: "● en marche", crashed: "✕ a planté" };
  var timer = null, logsOf = "", waitingFor = {};

  function render(apps) {
    $("appsList").innerHTML = apps.map(function (a) {
      var can = a.launch !== "none", on = a.state === "running", busy = a.state === "starting";
      return '<div class="app-row s-' + esc(a.state) + '">' +
        '<div class="app-main"><b>' + esc(a.name) + '</b> <span class="app-kind">' + esc(KIND[a.launch] || a.launch) +
        (a.needs_install && !on ? " · 1ʳᵉ fois : installation" : "") + "</span>" +
        (STATE[a.state] ? ' <span class="app-state">' + STATE[a.state] + "</span>" : "") +
        (on && a.url ? '<br><a href="#" class="app-url" data-open="' + esc(a.url) + '">' + esc(a.url) + "</a>" :
          (a.last && a.state !== "stopped" ? '<br><span class="muted app-last">' + esc(a.last) + "</span>" : "")) +
        '</div><div class="app-btns">' +
        (on ? '<button class="btn btn-sm" data-open="' + esc(a.url) + '">Afficher</button>' : "") +
        (on || busy ? '<button class="btn btn-sm" data-stop="' + esc(a.name) + '">Arrêter</button>'
          : '<button class="btn btn-sm btn-primary" data-start="' + esc(a.name) + '"' + (can ? "" : " disabled title=\"Ni page web ni serveur dans ce projet\"") + ">Lancer</button>") +
        (a.state !== "stopped" || a.kind ? '<button class="btn btn-sm" data-logs="' + esc(a.name) + '" title="Ce que l\'appli affiche">Logs</button>' : "") +
        "</div></div>";
    }).join("");
  }

  function refresh() {
    return fetch("/apps").then(function (r) { return r.json(); }).then(function (d) {
      render(d.apps);
      d.apps.forEach(function (a) {
        if (waitingFor[a.name] && a.state === "running" && a.url) {
          delete waitingFor[a.name];
          toast(a.name + " est lancée", "ok");
          window.HubBrowser.navigate(a.url);
        } else if (waitingFor[a.name] && a.state === "crashed") {
          delete waitingFor[a.name];
          toast(a.name + " n'a pas démarré : regarde les logs", "err");
          showLogs(a.name);
        }
      });
      if (logsOf) showLogs(logsOf, true);
      var busy = d.apps.some(function (a) { return a.state === "starting"; });
      clearTimeout(timer);
      if (!$("appsPanel").hidden) timer = setTimeout(refresh, busy ? 1500 : 5000);
    }).catch(function () { $("appsList").innerHTML = '<p class="muted">Le Hub ne répond pas.</p>'; });
  }

  function showLogs(name, quiet) {
    logsOf = name;
    fetch("/apps/logs?name=" + encodeURIComponent(name)).then(function (r) { return r.json(); }).then(function (d) {
      var box = $("appsLogs"), atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 10;
      box.hidden = false;
      box.textContent = "— " + name + " —\n" + ((d.logs || []).join("\n") || "(rien pour l'instant)");
      if (atEnd || !quiet) box.scrollTop = box.scrollHeight;
    });
  }

  function open() { $("appsPanel").hidden = false; refresh(); }
  function close() { $("appsPanel").hidden = true; clearTimeout(timer); logsOf = ""; $("appsLogs").hidden = true; }

  function init() {
    $("appsBtn").addEventListener("click", function () { if ($("appsPanel").hidden) open(); else close(); });
    $("appsClose").addEventListener("click", close);
    $("appsList").addEventListener("click", function (e) {
      var t = e.target.closest("[data-start],[data-stop],[data-open],[data-logs]");
      if (!t) return;
      e.preventDefault();
      if (t.dataset.start) {
        var n = t.dataset.start;
        t.disabled = true; t.textContent = "…";
        waitingFor[n] = true;
        post("/apps/start", { name: n }).then(function (a) {
          if (a.state === "running" && a.url) { delete waitingFor[n]; toast(n + " est lancée", "ok"); window.HubBrowser.navigate(a.url); }
          else showLogs(n);
          refresh();
        }).catch(function (er) { delete waitingFor[n]; toast(er.message, "err"); refresh(); });
      } else if (t.dataset.stop) {
        post("/apps/stop", { name: t.dataset.stop }).then(function () { toast(t.dataset.stop + " arrêtée"); refresh(); });
      } else if (t.dataset.open) {
        window.HubBrowser.navigate(t.dataset.open);
      } else if (t.dataset.logs) {
        showLogs(t.dataset.logs);
      }
    });
  }

  window.HubApps = { open: open, close: close, refresh: refresh };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
