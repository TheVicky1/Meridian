(function () {
  "use strict";

  // Allow overriding Explorer app base URL via ?explorer=https://...
  var params = new URLSearchParams(window.location.search);
  var explorerBase = (params.get("explorer") || "http://localhost:3000").replace(/\/+$/, "");
  document.querySelectorAll("[data-explorer-path]").forEach(function (el) {
    var path = el.getAttribute("data-explorer-path") || "/";
    el.setAttribute("href", explorerBase + path);
  });

  var AXES = [
    { label: "Reads/Edit", base: 1.0, drift: 0.30 },
    { label: "Thinking", base: 1.0, drift: 0.30 },
    { label: "Tests", base: 1.0, drift: 0.82 },
    { label: "Checks", base: 1.0, drift: 0.78 },
    { label: "Steps", base: 1.0, drift: 0.70 },
    { label: "Cost", base: 1.0, drift: 0.65 },
    { label: "Refusal", base: 1.0, drift: 0.98 },
    { label: "Latency", base: 1.0, drift: 0.85 },
  ];

  var radarSvg = document.getElementById("radar-svg");
  var btnHigh = document.getElementById("btn-effort-high");
  var btnMedium = document.getElementById("btn-effort-medium");
  var pill = document.getElementById("demo-status-pill");
  var heroBadge = document.getElementById("hero-ecg-badge");
  var ecgPath = document.getElementById("ecg-path");
  var swatch = document.getElementById("swatch-current");
  var confEl = document.getElementById("demo-confidence");
  var readsEl = document.getElementById("metric-reads");
  var thinkingEl = document.getElementById("metric-thinking");
  var passkEl = document.getElementById("metric-passk");
  var blameEl = document.getElementById("metric-blame");
  var calloutEl = document.getElementById("demo-callout");

  function polarPoint(cx, cy, radius, idx, total) {
    var angle = (Math.PI * 2 * idx) / total - Math.PI / 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  }

  function renderRadar(isDrifted) {
    if (!radarSvg) return;
    var cx = 180;
    var cy = 160;
    var maxR = 105;
    var n = AXES.length;

    var html = [];
    // Concentric rings (0.5, 1.0)
    [0.5, 1.0].forEach(function (scale) {
      var pts = AXES.map(function (_, i) {
        return polarPoint(cx, cy, maxR * scale, i, n).join(",");
      }).join(" ");
      html.push('<polygon points="' + pts + '" fill="none" stroke="#D6D3C9" stroke-width="1" />');
    });

    // Spokes & labels
    AXES.forEach(function (axis, i) {
      var edge = polarPoint(cx, cy, maxR, i, n);
      var lbl = polarPoint(cx, cy, maxR + 22, i, n);
      html.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + edge[0] + '" y2="' + edge[1] + '" stroke="#D6D3C9" stroke-width="1" />');
      html.push(
        '<text x="' + lbl[0] + '" y="' + lbl[1] + '" text-anchor="middle" dominant-baseline="middle" font-size="10" font-family="ui-monospace, monospace" fill="#525252">' +
          axis.label +
        "</text>"
      );
    });

    // Baseline polygon (1.0)
    var basePts = AXES.map(function (a, i) {
      return polarPoint(cx, cy, maxR * a.base, i, n).join(",");
    }).join(" ");
    html.push('<polygon points="' + basePts + '" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="2" />');

    // Current polygon
    var currPts = AXES.map(function (a, i) {
      var val = isDrifted ? a.drift : a.base * 0.98;
      return polarPoint(cx, cy, maxR * val, i, n).join(",");
    }).join(" ");
    var strokeColor = isDrifted ? "#dc2626" : "#0e8a16";
    var fillColor = isDrifted ? "rgba(220,38,38,0.28)" : "rgba(14,138,22,0.24)";
    html.push('<polygon points="' + currPts + '" fill="' + fillColor + '" stroke="' + strokeColor + '" stroke-width="2.5" />');

    radarSvg.innerHTML = html.join("");
  }

  function setMode(isDrifted) {
    renderRadar(isDrifted);
    if (btnHigh && btnMedium) {
      btnHigh.classList.toggle("active", !isDrifted);
      btnMedium.classList.toggle("active", isDrifted);
    }
    if (pill) {
      pill.textContent = isDrifted ? "RED · DRIFT DETECTED (99.2%)" : "GREEN · WITHIN NOISE FLOOR";
      pill.className = "status-pill " + (isDrifted ? "status-drift" : "status-stable");
    }
    if (heroBadge && ecgPath) {
      heroBadge.textContent = isDrifted ? "DRIFT ALERT" : "CALIBRATED";
      heroBadge.className = "status-pill " + (isDrifted ? "status-drift" : "status-stable");
      ecgPath.setAttribute("stroke", isDrifted ? "#dc2626" : "#0E8A16");
    }
    if (swatch) {
      swatch.className = "swatch " + (isDrifted ? "swatch-bad" : "swatch-good");
    }
    if (confEl) confEl.textContent = isDrifted ? "p = 0.0040 · E = 48.5" : "p = 0.4200 · E = 1.1";
    if (readsEl) readsEl.textContent = isDrifted ? "2.0 (-70%)" : "6.6";
    if (thinkingEl) thinkingEl.textContent = isDrifted ? "930 tok (-70%)" : "3,100 tok";
    if (passkEl) passkEl.textContent = isDrifted ? "68%" : "94%";
    if (blameEl) blameEl.textContent = isDrifted ? "Effort (91%)" : "None";
    if (calloutEl) {
      calloutEl.className = "callout " + (isDrifted ? "callout-bad" : "callout-good");
      calloutEl.textContent = isDrifted
        ? "Behaviour drift detected: files read before editing dropped 6.6 -> 2.0. Thinking length down 70%. Cause: provider-side reasoning_effort shift (high -> medium), not your code."
        : "All 8 action axes are within the calibrated Noise Floor. 0 behaviour rule violations detected.";
    }
  }

  if (btnHigh) btnHigh.addEventListener("click", function () { setMode(false); });
  if (btnMedium) btnMedium.addEventListener("click", function () { setMode(true); });

  var copyBtn = document.getElementById("copy-snippet-btn");
  var snippetEl = document.getElementById("proxy-snippet");
  if (copyBtn && snippetEl) {
    copyBtn.addEventListener("click", function () {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(snippetEl.textContent || "");
      }
      copyBtn.textContent = "Copied!";
      setTimeout(function () { copyBtn.textContent = "Copy snippet"; }, 1800);
    });
  }

  setMode(false);
})();
