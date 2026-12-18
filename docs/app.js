/* ==========================================================================
   SIRQV Studio — Interactive Frontend Controller
   ========================================================================== */
(() => {
  "use strict";

  const STATE_META = {
    S: { name: "Healthy", full: "Healthy — can catch the virus", color: "#3b82f6", dash: [] },
    I: { name: "Sick", full: "Sick — spreads to neighbors", color: "#ef4444", dash: [] },
    R: { name: "Recovered", full: "Recovered — healed & immune", color: "#10b981", dash: [7, 4] },
    Q: { name: "Quarantined", full: "Quarantined — isolated & still", color: "#f59e0b", dash: [7, 3, 2, 3] },
    V: { name: "Vaccinated", full: "Vaccinated — protected", color: "#8b5cf6", dash: [2, 4] },
  };

  const SCENARIO_ORDER = [
    "No Intervention",
    "Quarantine Only",
    "Vaccine Only",
    "Both",
  ];

  const SCENARIO_COLORS = {
    "No Intervention": "#ef4444",
    "Quarantine Only": "#f59e0b",
    "Vaccine Only": "#8b5cf6",
    "Both": "#10b981",
  };

  const SLIDER_KEYS = [
    "initial_infected",
    "infection_prob",
    "recovery_prob",
    "quarantine_rate",
    "quarantine_day",
    "vaccination_rate",
    "vaccination_day",
    "move_prob",
    "max_days",
  ];

  const appState = {
    backendMode: "client", // auto-upgrades to "python" if web_app.py API responds
    defaults: null,
    presets: [],
    gifAvailable: true,
    activeView: "single",
    theme: "light",

    // Single simulation
    singleData: null,
    singleDay: 0,
    singlePlaying: false,
    singleTimer: null,
    singleVisibleSeries: { S: true, I: true, R: true, Q: true, V: true },
    singleHoveredCell: null,
    singleHoverChartDay: null,
    singleChartBounds: null,

    // 4-Scenario comparison
    compareData: null,
    compareDay: 0,
    comparePlaying: false,
    compareTimer: null,
    compareMetric: "I",
    compareHoverChartDay: null,
    compareChartBounds: null,

    // Startup preview & tour
    startupVisible: true,
    previewTimer: null,
    previewFrame: 0,
    tourIndex: -1,

    // Toast timeout
    toastTimer: null,
  };

  const $ = (id) => document.getElementById(id);

  // ==================== Utilities ====================

  function showToast(message, isError = false, duration = 3200) {
    const el = $("toast");
    el.textContent = message;
    el.classList.toggle("error", isError);
    el.classList.remove("hidden");
    clearTimeout(appState.toastTimer);
    if (duration > 0) {
      appState.toastTimer = setTimeout(() => el.classList.add("hidden"), duration);
    }
  }

  function getThemeColors() {
    const dark = appState.theme === "dark";
    return {
      surface: dark ? "#111827" : "#ffffff",
      gridBg: dark ? "#0f172a" : "#e2e8f0",
      axis: dark ? "#334155" : "#cbd5e1",
      gridLine: dark ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.08)",
      text: dark ? "#e2e8f0" : "#0f172a",
      textMuted: dark ? "#94a3b8" : "#64748b",
      playhead: dark ? "rgba(241, 245, 249, 0.65)" : "rgba(15, 23, 42, 0.45)",
    };
  }

  function formatPct(num, total) {
    if (!total) return "0%";
    return `${((num / total) * 100).toFixed(1)}%`;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== Parameter Controls ====================

  function readParamsFromUI() {
    const rows = Math.max(2, Math.min(100, parseInt($("num-rows").value, 10) || 20));
    const cols = Math.max(2, Math.min(100, parseInt($("num-cols").value, 10) || 20));
    const maxCells = rows * cols;
    const initInf = Math.max(1, Math.min(maxCells, parseInt($("num-initial_infected").value, 10) || 1));

    return {
      rows,
      cols,
      initial_infected: initInf,
      infection_prob: clampFloat($("num-infection_prob").value, 0, 1, 0.3),
      recovery_prob: clampFloat($("num-recovery_prob").value, 0, 1, 0.1),
      quarantine_rate: clampFloat($("num-quarantine_rate").value, 0, 1, 0.2),
      vaccination_rate: clampFloat($("num-vaccination_rate").value, 0, 1, 0.15),
      quarantine_day: Math.max(0, parseInt($("num-quarantine_day").value, 10) || 0),
      vaccination_day: Math.max(0, parseInt($("num-vaccination_day").value, 10) || 0),
      move_prob: clampFloat($("num-move_prob").value, 0, 1, 0.2),
      max_days: Math.max(1, Math.min(500, parseInt($("num-max_days").value, 10) || 100)),
    };
  }

  function clampFloat(val, min, max, fallback) {
    const parsed = parseFloat(val);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  }

  function readSeedFromUI() {
    const raw = $("input-seed").value.trim();
    return raw === "" ? null : parseInt(raw, 10);
  }

  function applyParamsToUI(params) {
    $("num-rows").value = params.rows;
    $("num-cols").value = params.cols;
    updateGridDerivedLimits();

    for (const key of SLIDER_KEYS) {
      const numEl = $(`num-${key}`);
      const rangeEl = $(`range-${key}`);
      if (numEl) numEl.value = params[key];
      if (rangeEl) rangeEl.value = Math.min(parseFloat(rangeEl.max), params[key]);
    }
  }

  function updateGridDerivedLimits() {
    const rows = Math.max(2, Math.min(100, parseInt($("num-rows").value, 10) || 20));
    const cols = Math.max(2, Math.min(100, parseInt($("num-cols").value, 10) || 20));
    const total = rows * cols;
    $("pop-badge").textContent = `${total.toLocaleString()} people`;

    const initNum = $("num-initial_infected");
    const initRange = $("range-initial_infected");
    initNum.max = String(total);
    initRange.max = String(Math.min(total, Math.max(100, Math.round(total * 0.5))));
    if (parseInt(initNum.value, 10) > total) {
      initNum.value = String(total);
      initRange.value = String(Math.min(total, parseInt(initRange.max, 10)));
    }
  }

  function bindParameterEvents() {
    $("num-rows").addEventListener("input", updateGridDerivedLimits);
    $("num-cols").addEventListener("input", updateGridDerivedLimits);

    for (const key of SLIDER_KEYS) {
      const numEl = $(`num-${key}`);
      const rangeEl = $(`range-${key}`);
      if (!numEl || !rangeEl) continue;

      rangeEl.addEventListener("input", () => {
        numEl.value = rangeEl.value;
      });
      numEl.addEventListener("input", () => {
        const v = parseFloat(numEl.value);
        if (!Number.isNaN(v)) {
          rangeEl.value = Math.min(parseFloat(rangeEl.max), Math.max(parseFloat(rangeEl.min), v));
        }
      });
    }

    $("preset-select").addEventListener("change", (e) => {
      const preset = appState.presets.find((p) => p.id === e.target.value);
      if (!preset) return;
      $("preset-desc").textContent = preset.description;
      applyParamsToUI(preset.params);
      if (appState.activeView === "compare") {
        runComparison();
      } else {
        runSingle();
      }
    });

    $("btn-seed-42").addEventListener("click", () => {
      $("input-seed").value = "42";
      showToast("Seed set to 42 (matches README reference outputs).");
    });

    $("btn-seed-random").addEventListener("click", () => {
      $("input-seed").value = "";
      showToast("Seed cleared — next run will use a fresh random seed.");
    });

    $("btn-seed-badge").addEventListener("click", () => {
      const displayed = $("active-seed-display").textContent;
      if (displayed && displayed !== "—") {
        $("input-seed").value = displayed;
        showToast(`Locked seed ${displayed} into sidebar for reproducibility.`);
      }
    });

    $("btn-reset").addEventListener("click", () => {
      if (!appState.defaults) return;
      $("preset-select").value = "default";
      const defPreset = appState.presets.find((p) => p.id === "default");
      if (defPreset) $("preset-desc").textContent = defPreset.description;
      applyParamsToUI(appState.defaults);
      $("input-seed").value = "42";
      showToast("Parameters reset to project defaults.");
      if (appState.activeView === "compare") {
        runComparison();
      } else {
        runSingle();
      }
    });

    $("btn-run").addEventListener("click", () => {
      if (appState.activeView === "compare") {
        runComparison(true);
      } else {
        runSingle(true);
      }
    });

    $("btn-run-compare").addEventListener("click", () => {
      if (appState.activeView === "compare") {
        switchView("single");
        runSingle(true);
      } else {
        switchView("compare");
        runComparison(true);
      }
    });
  }

  // ==================== API Calls ====================

  async function loadDefaults() {
    let data = null;
    try {
      const res = await fetch("./api/defaults", { cache: "no-store" });
      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) {
        data = await res.json();
        appState.backendMode = "python";
      }
    } catch (_) {
      // Static hosting (e.g. GitHub Pages) — fall back cleanly to client engine
    }

    if (!data && window.SIRQVEngine) {
      appState.backendMode = "client";
      data = {
        defaults: window.SIRQVEngine.DEFAULT_PARAMETERS,
        presets: window.SIRQVEngine.PRESETS,
        gif_available: true,
      };
    }

    if (!data) throw new Error("Could not initialize simulation engine.");

    appState.defaults = data.defaults;
    appState.presets = data.presets || [];
    appState.gifAvailable = Boolean(data.gif_available);

    const select = $("preset-select");
    select.innerHTML = "";
    for (const p of appState.presets) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    }
    applyParamsToUI(appState.defaults);
    if (!appState.gifAvailable) {
      $("btn-export-gif").disabled = true;
      $("btn-export-gif").title = "Install pillow to enable GIF export";
    }
  }

  function setLoading(isLoading) {
    const btn = $("btn-run");
    btn.disabled = isLoading;
    if (isLoading) {
      $("btn-run-label").textContent = "Simulating...";
    } else {
      $("btn-run-label").textContent =
        appState.activeView === "compare" ? "Compare 4 & Play" : "Run & Play Simulation";
    }
  }

  async function runSingle(autoPlay = false) {
    stopSinglePlayback();
    setLoading(true);
    try {
      const params = readParamsFromUI();
      const seed = readSeedFromUI();
      let data;

      if (appState.backendMode === "python") {
        const res = await fetch("./api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ params, seed }),
        });
        data = await res.json();
        if (!res.ok) throw new Error(data.error || "Simulation failed.");
      } else {
        data = window.SIRQVEngine.runSingle(params, seed);
      }

      appState.singleData = data;
      appState.singleDay = 0;
      $("active-seed-display").textContent = String(data.seed);
      renderSingleSummary();
      renderSingleDay(0);
      rebuildDataSourceOptions();
      renderDailyDataTable();
      if (appState.startupVisible) {
        startPreviewAnimation();
      } else if (autoPlay) {
        startSinglePlayback();
      }
    } catch (err) {
      showToast(err.message, true, 4500);
    } finally {
      setLoading(false);
    }
  }

  async function runComparison(autoPlay = false) {
    stopComparePlayback();
    setLoading(true);
    try {
      const params = readParamsFromUI();
      const seed = readSeedFromUI();
      let data;

      if (appState.backendMode === "python") {
        const res = await fetch("./api/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ params, seed }),
        });
        data = await res.json();
        if (!res.ok) throw new Error(data.error || "Comparison failed.");
      } else {
        data = window.SIRQVEngine.runComparison(params, seed);
      }

      appState.compareData = data;
      appState.compareDay = 0;
      $("active-seed-display").textContent = String(data.seed);
      renderCompareSummary();
      renderCompareDay(0);
      rebuildDataSourceOptions();
      renderDailyDataTable();
      if (autoPlay && !appState.startupVisible) {
        startComparePlayback();
      }
    } catch (err) {
      showToast(err.message, true, 4500);
    } finally {
      setLoading(false);
    }
  }

  // ==================== 2D Spatial Grid Renderer ====================

  function drawGridCanvas(canvas, rowStrings, hoveredCell = null) {
    if (!canvas || !rowStrings || !rowStrings.length) return;
    const rows = rowStrings.length;
    const cols = rowStrings[0].length;
    const dpr = window.devicePixelRatio || 1;

    const maxVisualDim =
      canvas.id === "startup-preview-canvas"
        ? 240
        : canvas.classList.contains("quad-canvas")
          ? Math.max(200, Math.round(canvas.clientWidth || 240))
          : 480;

    const cellLogical = Math.max(3, Math.floor(maxVisualDim / Math.max(rows, cols)));
    const gap = cellLogical >= 9 ? 1.5 : cellLogical >= 6 ? 1 : 0;
    const width = Math.round(cols * cellLogical + gap);
    const height = Math.round(rows * cellLogical + gap);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (!canvas.classList.contains("quad-canvas") && canvas.id !== "startup-preview-canvas") {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const theme = getThemeColors();
    ctx.fillStyle = theme.gridBg;
    ctx.fillRect(0, 0, width, height);

    const radius = cellLogical >= 12 ? 3 : cellLogical >= 8 ? 1.8 : 0;
    const size = Math.max(1, cellLogical - gap);

    for (let r = 0; r < rows; r++) {
      const rowStr = rowStrings[r];
      const y = r * cellLogical + gap;
      for (let c = 0; c < cols; c++) {
        const ch = rowStr[c];
        const x = c * cellLogical + gap;
        ctx.fillStyle = STATE_META[ch]?.color || "#94a3b8";

        if (radius > 0) {
          drawRoundedRect(ctx, x, y, size, size, radius);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, size, size);
        }
      }
    }

    if (hoveredCell && hoveredCell.r >= 0 && hoveredCell.r < rows && hoveredCell.c >= 0 && hoveredCell.c < cols) {
      const x = hoveredCell.c * cellLogical + gap;
      const y = hoveredCell.r * cellLogical + gap;
      ctx.strokeStyle = appState.theme === "dark" ? "#ffffff" : "#0f172a";
      ctx.lineWidth = Math.max(1.5, Math.min(2.5, cellLogical * 0.14));
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    }

    canvas._gridMeta = { rows, cols, cellLogical, gap, width, height };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // ==================== Interactive Line Chart Renderer ====================

  function drawLineChart(canvas, config) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.round(rect.width || 540));
    const cssH = Math.max(220, Math.round(rect.height || 380));
    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return renderChartToContext(ctx, cssW, cssH, config);
  }

  function renderChartToContext(ctx, cssW, cssH, config) {
    const {
      seriesList,
      maxDay,
      maxY,
      currentDay,
      hoverDay,
      markers = [],
      yLabel = "Population",
      xLabel = "Day",
      exportHeader = null,
    } = config;

    const theme = getThemeColors();
    ctx.fillStyle = theme.surface;
    ctx.fillRect(0, 0, cssW, cssH);

    const padTop = exportHeader ? 54 : 18;
    const padRight = 20;
    const padBottom = exportHeader ? 58 : 38;
    const padLeft = 52;
    const plotW = Math.max(40, cssW - padLeft - padRight);
    const plotH = Math.max(40, cssH - padTop - padBottom);

    if (exportHeader) {
      ctx.fillStyle = theme.text;
      ctx.font = '700 16px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(exportHeader.title, padLeft, 24);
      ctx.fillStyle = theme.textMuted;
      ctx.font = '500 12px "Inter", "Segoe UI", sans-serif';
      ctx.fillText(exportHeader.subtitle, padLeft, 42);
    }

    const safeMaxDay = Math.max(1, maxDay);
    const niceMaxY = computeNiceMax(Math.max(1, maxY));

    const xOf = (d) => padLeft + (d / safeMaxDay) * plotW;
    const yOf = (v) => padTop + plotH - (v / niceMaxY) * plotH;

    // Horizontal gridlines & Y ticks
    const yTicks = 5;
    ctx.font = '500 11px "JetBrains Mono", "Consolas", monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= yTicks; i++) {
      const val = Math.round((niceMaxY / yTicks) * i);
      const y = yOf(val);
      ctx.strokeStyle = i === 0 ? theme.axis : theme.gridLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = theme.textMuted;
      ctx.fillText(String(val), padLeft - 8, y);
    }

    // X ticks
    const xTicks = Math.min(8, safeMaxDay);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i <= xTicks; i++) {
      const dayVal = Math.round((safeMaxDay / xTicks) * i);
      const x = xOf(dayVal);
      ctx.fillStyle = theme.textMuted;
      ctx.fillText(String(dayVal), x, padTop + plotH + 8);
    }

    // Axis titles
    ctx.fillStyle = theme.textMuted;
    ctx.font = '600 11px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padLeft + plotW / 2, padTop + plotH + 24);

    ctx.save();
    ctx.translate(14, padTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    // Intervention vertical dashed markers (staggered vertically if labels are close)
    const sortedMarkers = [...markers].sort((a, b) => a.day - b.day);
    let prevLabelRightX = -Infinity;
    let labelRow = 0;

    for (const m of sortedMarkers) {
      if (m.day < 0 || m.day > safeMaxDay) continue;
      const mx = xOf(m.day);
      ctx.save();
      ctx.strokeStyle = m.color;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(mx, padTop);
      ctx.lineTo(mx, padTop + plotH);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = m.color;
      ctx.font = '700 10px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const textW = ctx.measureText(m.label).width;
      const labelX = Math.min(mx + 4, padLeft + plotW - textW - 4);
      if (labelX < prevLabelRightX + 8) {
        labelRow = (labelRow + 1) % 2;
      } else {
        labelRow = 0;
      }
      const labelY = padTop + 3 + labelRow * 14;
      ctx.fillText(m.label, labelX, labelY);
      prevLabelRightX = labelX + textW;
      ctx.restore();
    }

    // Series curves
    for (const s of seriesList) {
      if (!s.points || !s.points.length) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.3;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (s.dash && s.dash.length) ctx.setLineDash(s.dash);

      ctx.beginPath();
      s.points.forEach((pt, idx) => {
        const px = xOf(pt.day);
        const py = yOf(pt.value);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Playhead line (current animation day)
    if (currentDay != null && !exportHeader) {
      const clamped = Math.max(0, Math.min(safeMaxDay, currentDay));
      const px = xOf(clamped);
      ctx.save();
      ctx.strokeStyle = theme.playhead;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, padTop + plotH);
      ctx.stroke();

      for (const s of seriesList) {
        const pt = s.points[Math.min(clamped, s.points.length - 1)];
        if (!pt) continue;
        const py = yOf(pt.value);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(xOf(pt.day), py, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme.surface;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Hover crosshair
    if (hoverDay != null && !exportHeader) {
      const clamped = Math.max(0, Math.min(safeMaxDay, hoverDay));
      const hx = xOf(clamped);
      ctx.save();
      ctx.strokeStyle = theme.axis;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Optional legend at bottom for PNG export
    if (exportHeader) {
      let lx = padLeft;
      const ly = cssH - 18;
      ctx.font = '600 11.5px "Inter", "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (const s of seriesList) {
        ctx.fillStyle = s.color;
        ctx.fillRect(lx, ly - 5, 11, 11);
        ctx.fillStyle = theme.text;
        ctx.fillText(s.label, lx + 16, ly);
        lx += ctx.measureText(s.label).width + 32;
      }
    }

    return { padLeft, padTop, plotW, plotH, maxDay: safeMaxDay };
  }

  function computeNiceMax(val) {
    if (val <= 10) return Math.ceil(val / 2) * 2 || 2;
    const magnitude = Math.pow(10, Math.floor(Math.log10(val)));
    const normalized = val / magnitude;
    let nice = 10;
    if (normalized <= 1.2) nice = 1.2;
    else if (normalized <= 1.5) nice = 1.5;
    else if (normalized <= 2) nice = 2;
    else if (normalized <= 2.5) nice = 2.5;
    else if (normalized <= 3) nice = 3;
    else if (normalized <= 4) nice = 4;
    else if (normalized <= 5) nice = 5;
    else if (normalized <= 6) nice = 6;
    else if (normalized <= 8) nice = 8;
    return Math.ceil(nice * magnitude);
  }

  // ==================== Single View Rendering ====================

  function renderSingleSummary() {
    const data = appState.singleData;
    if (!data) return;
    const { summary, params } = data;
    const total = summary.total_population;

    $("kpi-early-badge").classList.toggle("hidden", !summary.ended_early);
    $("kpi-peak-i").textContent = summary.peak_infected.toLocaleString();
    $("kpi-peak-i-pct").textContent = formatPct(summary.peak_infected, total);
    $("kpi-peak-i-day").textContent = `Peaked on Day ${summary.peak_infected_day}`;

    $("kpi-attack-rate").textContent = `${summary.attack_rate_pct}%`;
    $("kpi-ever-infected").textContent = `${summary.ever_infected.toLocaleString()} of ${total.toLocaleString()} caught the virus`;

    $("kpi-final-v").textContent = summary.final_counts.V.toLocaleString();
    $("kpi-final-v-pct").textContent = formatPct(summary.final_counts.V, total);
    $("kpi-final-s-sub").textContent = `${summary.final_counts.S.toLocaleString()} stayed healthy unvaccinated`;

    $("note-q-day").textContent = params.quarantine_rate > 0 ? String(params.quarantine_day) : "Off";
    $("note-v-day").textContent = params.vaccination_rate > 0 ? String(params.vaccination_day) : "Off";

    const scrubber = $("single-scrubber");
    scrubber.max = String(summary.days_simulated);
    scrubber.value = String(appState.singleDay);

    // Timeline event dots
    const markersEl = $("single-markers");
    markersEl.innerHTML = "";
    if (summary.days_simulated > 0) {
      const addDot = (day, cls, title) => {
        if (day < 0 || day > summary.days_simulated) return;
        const pct = (day / summary.days_simulated) * 100;
        const dot = document.createElement("span");
        dot.className = `t-marker ${cls}`;
        dot.style.left = `${pct}%`;
        dot.title = title;
        markersEl.appendChild(dot);
      };
      if (params.quarantine_rate > 0) addDot(params.quarantine_day, "q", `Quarantine starts Day ${params.quarantine_day}`);
      if (params.vaccination_rate > 0) addDot(params.vaccination_day, "v", `Vaccination starts Day ${params.vaccination_day}`);
      addDot(summary.peak_infected_day, "peak", `Peak Infected Day ${summary.peak_infected_day}`);
    }
  }

  function renderSingleDay(dayIdx) {
    const data = appState.singleData;
    if (!data) return;
    const maxIdx = data.history.length - 1;
    const idx = Math.max(0, Math.min(maxIdx, dayIdx));
    appState.singleDay = idx;

    const stats = data.history[idx];
    const total = data.summary.total_population;

    $("kpi-day").textContent = `${stats.day} / ${data.summary.days_simulated}`;
    $("kpi-day-sub").textContent =
      stats.I === 0 && stats.Q === 0
        ? "Zero active cases left — outbreak over"
        : `${stats.I + stats.Q} active cases (${stats.I} sick + ${stats.Q} quarantined)`;

    updateSingleStory(stats, data);

    $("cnt-s").textContent = stats.S;
    $("cnt-i").textContent = stats.I;
    $("cnt-r").textContent = stats.R;
    $("cnt-q").textContent = stats.Q;
    $("cnt-v").textContent = stats.V;

    const barSegs = $("single-stacked-bar").children;
    barSegs[0].style.width = `${(stats.S / total) * 100}%`;
    barSegs[1].style.width = `${(stats.I / total) * 100}%`;
    barSegs[2].style.width = `${(stats.Q / total) * 100}%`;
    barSegs[3].style.width = `${(stats.R / total) * 100}%`;
    barSegs[4].style.width = `${(stats.V / total) * 100}%`;

    $("grid-meta-subtitle").textContent = `${data.params.rows} × ${data.params.cols} community (${total.toLocaleString()} people) · Day ${stats.day}`;
    $("single-scrubber").value = String(idx);
    $("single-day-pill").textContent = `Day ${stats.day}`;

    drawGridCanvas($("single-grid-canvas"), data.grids[idx], appState.singleHoveredCell);
    renderSingleChart();
  }

  function updateSingleStory(stats, data) {
    const { params, summary } = data;
    const total = summary.total_population;
    const tagEl = $("story-phase-tag");
    const textEl = $("story-text");
    const pulseEl = $("story-pulse");
    if (!tagEl || !textEl || !pulseEl) return;

    pulseEl.className = "story-pulse";
    const d = stats.day;

    if (stats.I === 0 && stats.Q === 0) {
      tagEl.textContent = "OUTBREAK OVER";
      pulseEl.classList.add("phase-done");
      textEl.textContent = `Day ${d}: The virus is completely gone! In total, ${summary.ever_infected.toLocaleString()} people recovered (${summary.attack_rate_pct}%), ${stats.V.toLocaleString()} were protected by vaccines, and ${stats.S.toLocaleString()} remained untouched.`;
      return;
    }

    if (d === 0) {
      tagEl.textContent = "DAY 0 · START";
      textEl.textContent = `The simulation starts with ${stats.I} sick ${stats.I === 1 ? "person" : "people"} (red) among ${stats.S.toLocaleString()} healthy neighbors (blue). Press Play to watch the virus spread.`;
      return;
    }

    if (params.vaccination_rate > 0 && d === params.vaccination_day) {
      tagEl.textContent = "VACCINES BEGIN";
      pulseEl.classList.add("phase-vaccine");
      textEl.textContent = `Day ${d}: Vaccine rollout begins! ${stats.V} healthy people just got protected (purple), while ${stats.I} people are sick and ${stats.Q} are in quarantine.`;
      return;
    }

    if (params.quarantine_rate > 0 && d === params.quarantine_day) {
      tagEl.textContent = "QUARANTINE BEGINS";
      pulseEl.classList.add("phase-quarantine");
      textEl.textContent = `Day ${d}: Quarantine measures start! ${stats.Q} sick people are now isolated (orange) so they can't move or infect neighbors.`;
      return;
    }

    if (d === summary.peak_infected_day && summary.peak_infected > params.initial_infected) {
      tagEl.textContent = "PEAK OF OUTBREAK";
      pulseEl.classList.add("phase-spread");
      textEl.textContent = `Day ${d}: Worst day of the outbreak — ${stats.I} people (${formatPct(stats.I, total)}) are actively spreading the virus right now, with ${stats.Q} isolated and ${stats.R} recovered.`;
      return;
    }

    if (d <= 2) {
      tagEl.textContent = "EARLY SPREAD";
      pulseEl.classList.add("phase-spread");
      textEl.textContent = `Day ${d}: The illness is spreading to nearby squares (${stats.I} sick so far). Infected people cannot recover yet during the first 2 days.`;
      return;
    }

    if (stats.I === 0 && stats.Q > 0) {
      tagEl.textContent = "CONTAINED";
      pulseEl.classList.add("phase-quarantine");
      textEl.textContent = `Day ${d}: No one is spreading the virus anymore! Only ${stats.Q} quarantined ${stats.Q === 1 ? "person remains" : "people remain"} waiting to recover.`;
      return;
    }

    if (d > summary.peak_infected_day) {
      tagEl.textContent = "SLOWING DOWN";
      pulseEl.classList.add("phase-vaccine");
      textEl.textContent = `Day ${d}: The outbreak is past its peak — ${stats.I} still sick, ${stats.Q} safely quarantined, ${stats.R} recovered, and ${stats.V} vaccinated.`;
      return;
    }

    tagEl.textContent = "SPREADING";
    pulseEl.classList.add("phase-spread");
    textEl.textContent = `Day ${d}: The outbreak is growing — ${stats.I} people are actively sick (${formatPct(stats.I, total)}), ${stats.Q} are quarantined, and ${stats.S} remain healthy.`;
  }

  function buildSingleChartConfig(forExport = false) {
    const data = appState.singleData;
    const { history, params, summary } = data;
    const seriesList = [];
    for (const key of ["S", "I", "R", "Q", "V"]) {
      if (!appState.singleVisibleSeries[key]) continue;
      seriesList.push({
        key,
        label: `${STATE_META[key].name} (${key})`,
        color: STATE_META[key].color,
        dash: STATE_META[key].dash,
        points: history.map((h) => ({ day: h.day, value: h[key] })),
      });
    }

    const markers = [];
    if (params.quarantine_rate > 0) {
      markers.push({ day: params.quarantine_day, color: STATE_META.Q.color, label: `Q (D${params.quarantine_day})` });
    }
    if (params.vaccination_rate > 0) {
      markers.push({ day: params.vaccination_day, color: STATE_META.V.color, label: `V (D${params.vaccination_day})` });
    }

    let maxY = 10;
    for (const s of seriesList) {
      for (const pt of s.points) {
        if (pt.value > maxY) maxY = pt.value;
      }
    }

    return {
      seriesList,
      maxDay: summary.days_simulated,
      maxY,
      currentDay: appState.singleDay,
      hoverDay: appState.singleHoverChartDay,
      markers,
      yLabel: "Population Count",
      xLabel: "Days",
      exportHeader: forExport
        ? {
            title: "SIRQV Epidemic Simulation — Population Curves",
            subtitle: `Grid ${params.rows}×${params.cols} | Seed ${data.seed} | Peak I: ${summary.peak_infected} (Day ${summary.peak_infected_day})`,
          }
        : null,
    };
  }

  function renderSingleChart() {
    if (!appState.singleData) return;
    appState.singleChartBounds = drawLineChart($("single-chart-canvas"), buildSingleChartConfig(false));
  }

  // ==================== Comparison View Rendering ====================

  function renderCompareSummary() {
    const data = appState.compareData;
    if (!data) return;

    const baseline = data.scenarios["No Intervention"].summary;
    const both = data.scenarios["Both"].summary;
    const peakDiff = baseline.peak_infected - both.peak_infected;
    const peakPct = baseline.peak_infected > 0 ? Math.round((peakDiff / baseline.peak_infected) * 100) : 0;
    const casesAverted = Math.max(0, baseline.ever_infected - both.ever_infected);

    $("compare-headline").textContent =
      peakPct > 0
        ? `Using both quarantine & vaccines cut worst-day sickness by ${peakPct}% and spared ${casesAverted.toLocaleString()} people`
        : `All 4 strategies ran on the exact same community (Pattern #${data.seed})`;

    $("compare-subline").textContent =
      `${data.base_params.rows}×${data.base_params.cols} people · Pattern #${data.seed} · Quarantine Day ${data.base_params.quarantine_day} (${Math.round(data.base_params.quarantine_rate * 100)}%) · Vaccines Day ${data.base_params.vaccination_day} (${Math.round(data.base_params.vaccination_rate * 100)}%)`;

    $("compare-peak-reduction").textContent = `${peakPct >= 0 ? "-" : "+"}${Math.abs(peakPct)}%`;
    $("compare-cases-averted").textContent = `${casesAverted.toLocaleString()} people`;

    $("compare-scrubber").max = String(data.max_day);
    $("compare-scrubber").value = String(appState.compareDay);

    // Populate impact summary table
    const tbody = $("compare-summary-tbody");
    tbody.innerHTML = "";
    SCENARIO_ORDER.forEach((name, idx) => {
      const s = data.scenarios[name].summary;
      const reduction =
        baseline.peak_infected > 0
          ? Math.round(((baseline.peak_infected - s.peak_infected) / baseline.peak_infected) * 100)
          : 0;

      let badgeHtml = `<span class="badge badge-indigo">Baseline</span>`;
      if (name !== "No Intervention") {
        const cls = reduction > 0 ? "badge-emerald" : reduction < 0 ? "badge-red" : "badge-amber";
        const sign = reduction > 0 ? "-" : reduction < 0 ? "+" : "";
        badgeHtml = `<span class="badge ${cls}">${sign}${Math.abs(reduction)}% peak</span>`;
      }

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><i class="strat-dot c${idx}" style="margin-right:6px;"></i>${name}</td>
        <td class="text-i">${s.peak_infected}</td>
        <td>Day ${s.peak_infected_day}</td>
        <td>${s.days_simulated}d</td>
        <td>${s.attack_rate_pct}%</td>
        <td class="text-v">${s.final_counts.V}</td>
        <td>${badgeHtml}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderCompareDay(dayIdx) {
    const data = appState.compareData;
    if (!data) return;
    const idx = Math.max(0, Math.min(data.max_day, dayIdx));
    appState.compareDay = idx;

    $("compare-scrubber").value = String(idx);
    $("compare-day-pill").textContent = `Day ${idx}`;

    SCENARIO_ORDER.forEach((name, i) => {
      const sc = data.scenarios[name];
      const clampedDay = Math.min(idx, sc.grids.length - 1);
      const ended = idx > sc.grids.length - 1;
      const stats = sc.history[clampedDay];
      const total = sc.summary.total_population;

      const dayEl = $(`qday-${i}`);
      dayEl.textContent = ended ? `Ended D${clampedDay}` : `Day ${clampedDay}`;
      dayEl.classList.toggle("ended", ended || (stats.I === 0 && stats.Q === 0));

      drawGridCanvas($(`quad-canvas-${i}`), sc.grids[clampedDay]);

      const barEl = $(`qbar-${i}`);
      barEl.innerHTML = `
        <div class="seg s" style="width:${(stats.S / total) * 100}%"></div>
        <div class="seg i" style="width:${(stats.I / total) * 100}%"></div>
        <div class="seg q" style="width:${(stats.Q / total) * 100}%"></div>
        <div class="seg r" style="width:${(stats.R / total) * 100}%"></div>
        <div class="seg v" style="width:${(stats.V / total) * 100}%"></div>
      `;

      $(`qcnt-${i}`).innerHTML = `
        <span>I:<strong class="text-i">${stats.I}</strong></span>
        <span>Q:<strong class="text-q">${stats.Q}</strong></span>
        <span>R:<strong class="text-r">${stats.R}</strong></span>
        <span>V:<strong class="text-v">${stats.V}</strong></span>
      `;
    });

    renderCompareChart();
  }

  function buildCompareChartConfig(forExport = false) {
    const data = appState.compareData;
    const metric = appState.compareMetric;
    const seriesList = [];
    let maxY = 10;

    for (const name of SCENARIO_ORDER) {
      const sc = data.scenarios[name];
      const points = sc.history.map((h) => {
        if (h[metric] > maxY) maxY = h[metric];
        return { day: h.day, value: h[metric] };
      });
      seriesList.push({
        key: name,
        label: name,
        color: SCENARIO_COLORS[name],
        dash: [],
        points,
      });
    }

    const bp = data.base_params;
    const markers = [];
    if (bp.quarantine_rate > 0) {
      markers.push({ day: bp.quarantine_day, color: STATE_META.Q.color, label: `Q (D${bp.quarantine_day})` });
    }
    if (bp.vaccination_rate > 0) {
      markers.push({ day: bp.vaccination_day, color: STATE_META.V.color, label: `V (D${bp.vaccination_day})` });
    }

    return {
      seriesList,
      maxDay: data.max_day,
      maxY,
      currentDay: appState.compareDay,
      hoverDay: appState.compareHoverChartDay,
      markers,
      yLabel: `Population Count (${STATE_META[metric].name})`,
      xLabel: "Days",
      exportHeader: forExport
        ? {
            title: `SIRQV 4-Scenario Comparison — ${STATE_META[metric].name} (${metric})`,
            subtitle: `Grid ${bp.rows}×${bp.cols} | Seed ${data.seed} | Quarantine D${bp.quarantine_day} (${bp.quarantine_rate}) | Vaccine D${bp.vaccination_day} (${bp.vaccination_rate})`,
          }
        : null,
    };
  }

  function renderCompareChart() {
    if (!appState.compareData) return;
    appState.compareChartBounds = drawLineChart($("compare-chart-canvas"), buildCompareChartConfig(false));
  }

  // ==================== Data Table View ====================

  function rebuildDataSourceOptions() {
    const sel = $("data-source-select");
    const prev = sel.value;
    sel.innerHTML = "";

    if (appState.singleData) {
      const opt = document.createElement("option");
      opt.value = "single";
      opt.textContent = `Single Run (Seed ${appState.singleData.seed})`;
      sel.appendChild(opt);
    }

    if (appState.compareData) {
      for (const name of SCENARIO_ORDER) {
        const opt = document.createElement("option");
        opt.value = `compare:${name}`;
        opt.textContent = `Comparison — ${name}`;
        sel.appendChild(opt);
      }
    }

    if ([...sel.options].some((o) => o.value === prev)) {
      sel.value = prev;
    }
  }

  function getSelectedTableHistory() {
    const val = $("data-source-select").value;
    if (val && val.startsWith("compare:") && appState.compareData) {
      const name = val.slice("compare:".length);
      const sc = appState.compareData.scenarios[name];
      return sc ? { history: sc.history, total: sc.summary.total_population, mode: "compare" } : null;
    }
    if (appState.singleData) {
      return {
        history: appState.singleData.history,
        total: appState.singleData.summary.total_population,
        mode: "single",
      };
    }
    return null;
  }

  function renderDailyDataTable() {
    const tbody = $("daily-data-tbody");
    tbody.innerHTML = "";
    const info = getSelectedTableHistory();
    if (!info) return;

    const frag = document.createDocumentFragment();
    for (const row of info.history) {
      const active = row.I + row.Q;
      const everInf = row.I + row.R + row.Q;
      const attack = ((everInf / info.total) * 100).toFixed(1);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>Day ${row.day}</td>
        <td>${row.S}</td>
        <td class="text-i">${row.I}</td>
        <td class="text-r">${row.R}</td>
        <td class="text-q">${row.Q}</td>
        <td class="text-v">${row.V}</td>
        <td>${active}</td>
        <td>${attack}%</td>
      `;
      tr.addEventListener("click", () => {
        if (info.mode === "compare") {
          switchView("compare");
          renderCompareDay(row.day);
        } else {
          switchView("single");
          renderSingleDay(row.day);
        }
      });
      frag.appendChild(tr);
    }
    tbody.appendChild(frag);
  }

  // ==================== Playback Engines ====================

  function setSinglePlayButtonUI(playing) {
    $("single-play-icon").classList.toggle("hidden", playing);
    $("single-pause-icon").classList.toggle("hidden", !playing);
    $("single-play-label").textContent = playing ? "Pause" : "Play";
  }

  function stopSinglePlayback() {
    appState.singlePlaying = false;
    clearInterval(appState.singleTimer);
    appState.singleTimer = null;
    setSinglePlayButtonUI(false);
  }

  function startSinglePlayback() {
    if (!appState.singleData) return;
    const maxDay = appState.singleData.history.length - 1;
    if (appState.singleDay >= maxDay) {
      appState.singleDay = 0;
      renderSingleDay(0);
    }
    appState.singlePlaying = true;
    setSinglePlayButtonUI(true);
    const intervalMs = parseInt($("single-speed").value, 10) || 250;
    clearInterval(appState.singleTimer);
    appState.singleTimer = setInterval(() => {
      if (appState.singleDay < maxDay) {
        renderSingleDay(appState.singleDay + 1);
      } else if ($("single-loop").checked) {
        renderSingleDay(0);
      } else {
        stopSinglePlayback();
      }
    }, intervalMs);
  }

  function setComparePlayButtonUI(playing) {
    $("compare-play-icon").classList.toggle("hidden", playing);
    $("compare-pause-icon").classList.toggle("hidden", !playing);
    $("compare-play-label").textContent = playing ? "Pause" : "Play";
  }

  function stopComparePlayback() {
    appState.comparePlaying = false;
    clearInterval(appState.compareTimer);
    appState.compareTimer = null;
    setComparePlayButtonUI(false);
  }

  function startComparePlayback() {
    if (!appState.compareData) return;
    const maxDay = appState.compareData.max_day;
    if (appState.compareDay >= maxDay) {
      appState.compareDay = 0;
      renderCompareDay(0);
    }
    appState.comparePlaying = true;
    setComparePlayButtonUI(true);
    const intervalMs = parseInt($("compare-speed").value, 10) || 250;
    clearInterval(appState.compareTimer);
    appState.compareTimer = setInterval(() => {
      if (appState.compareDay < maxDay) {
        renderCompareDay(appState.compareDay + 1);
      } else if ($("compare-loop").checked) {
        renderCompareDay(0);
      } else {
        stopComparePlayback();
      }
    }, intervalMs);
  }

  // ==================== Canvas Mouse Interactions ====================

  function bindCanvasInteractions() {
    // 2D Grid hover inspector
    const gridCanvas = $("single-grid-canvas");
    gridCanvas.addEventListener("mousemove", (e) => {
      const meta = gridCanvas._gridMeta;
      if (!meta || !appState.singleData) return;
      const rect = gridCanvas.getBoundingClientRect();
      const scaleX = meta.width / rect.width;
      const scaleY = meta.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      const c = Math.floor((x - meta.gap) / meta.cellLogical);
      const r = Math.floor((y - meta.gap) / meta.cellLogical);

      if (r >= 0 && r < meta.rows && c >= 0 && c < meta.cols) {
        const ch = appState.singleData.grids[appState.singleDay][r][c];
        const info = STATE_META[ch];
        $("cell-hover-info").textContent = `Row ${r + 1}, Col ${c + 1} · ${info.full}`;
        if (!appState.singleHoveredCell || appState.singleHoveredCell.r !== r || appState.singleHoveredCell.c !== c) {
          appState.singleHoveredCell = { r, c };
          drawGridCanvas(gridCanvas, appState.singleData.grids[appState.singleDay], appState.singleHoveredCell);
        }
      }
    });

    gridCanvas.addEventListener("mouseleave", () => {
      appState.singleHoveredCell = null;
      $("cell-hover-info").textContent = "Point at any square to inspect";
      if (appState.singleData) {
        drawGridCanvas(gridCanvas, appState.singleData.grids[appState.singleDay], null);
      }
    });

    // Interactive chart hover & click-scrub helper
    function attachChartScrub(canvasEl, tooltipEl, getBounds, onHover, onScrub, formatTooltip) {
      let dragging = false;

      function computeDay(e) {
        const b = getBounds();
        if (!b) return null;
        const rect = canvasEl.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const ratio = Math.max(0, Math.min(1, (x - b.padLeft) / b.plotW));
        return Math.round(ratio * b.maxDay);
      }

      function positionTooltip(e, html) {
        tooltipEl.innerHTML = html;
        tooltipEl.classList.remove("hidden");
        const rect = canvasEl.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const ttW = tooltipEl.offsetWidth || 150;
        const left = x + 16 + ttW > rect.width ? x - ttW - 14 : x + 14;
        const top = Math.max(8, Math.min(rect.height - tooltipEl.offsetHeight - 8, y - 20));
        tooltipEl.style.left = `${left}px`;
        tooltipEl.style.top = `${top}px`;
      }

      canvasEl.addEventListener("mousedown", (e) => {
        dragging = true;
        const day = computeDay(e);
        if (day != null) onScrub(day);
      });

      window.addEventListener("mouseup", () => {
        dragging = false;
      });

      canvasEl.addEventListener("mousemove", (e) => {
        const day = computeDay(e);
        if (day == null) return;
        onHover(day);
        if (dragging) onScrub(day);
        const html = formatTooltip(day);
        if (html) positionTooltip(e, html);
      });

      canvasEl.addEventListener("mouseleave", () => {
        onHover(null);
        tooltipEl.classList.add("hidden");
      });
    }

    attachChartScrub(
      $("single-chart-canvas"),
      $("single-chart-tooltip"),
      () => appState.singleChartBounds,
      (day) => {
        appState.singleHoverChartDay = day;
        renderSingleChart();
      },
      (day) => {
        stopSinglePlayback();
        renderSingleDay(day);
      },
      (day) => {
        if (!appState.singleData) return "";
        const entry = appState.singleData.history[Math.min(day, appState.singleData.history.length - 1)];
        const rows = ["S", "I", "R", "Q", "V"]
          .filter((k) => appState.singleVisibleSeries[k])
          .map(
            (k) => `
            <div class="chart-tooltip-row">
              <span class="chart-tooltip-label"><i class="swatch ${k.toLowerCase()}"></i>${STATE_META[k].name}</span>
              <strong class="mono">${entry[k]}</strong>
            </div>`
          )
          .join("");
        return `<div class="chart-tooltip-title">Day ${entry.day}</div>${rows}`;
      }
    );

    attachChartScrub(
      $("compare-chart-canvas"),
      $("compare-chart-tooltip"),
      () => appState.compareChartBounds,
      (day) => {
        appState.compareHoverChartDay = day;
        renderCompareChart();
      },
      (day) => {
        stopComparePlayback();
        renderCompareDay(day);
      },
      (day) => {
        if (!appState.compareData) return "";
        const m = appState.compareMetric;
        const rows = SCENARIO_ORDER.map((name, idx) => {
          const hist = appState.compareData.scenarios[name].history;
          const entry = hist[Math.min(day, hist.length - 1)];
          return `
            <div class="chart-tooltip-row">
              <span class="chart-tooltip-label"><i class="strat-dot c${idx}"></i>${name}</span>
              <strong class="mono">${entry[m]}</strong>
            </div>`;
        }).join("");
        return `<div class="chart-tooltip-title">Day ${day} · ${STATE_META[m].name} (${m})</div>${rows}`;
      }
    );
  }

  // ==================== Exports ====================

  async function exportCSV() {
    try {
      const isCompare = appState.activeView === "compare" && appState.compareData;
      const filename = isCompare ? "comparison_results.csv" : "simulation_results.csv";

      if (appState.backendMode === "python") {
        const payload = isCompare
          ? {
              mode: "compare",
              scenarios: Object.fromEntries(
                SCENARIO_ORDER.map((n) => [n, appState.compareData.scenarios[n].history])
              ),
            }
          : {
              mode: "single",
              history: appState.singleData?.history || [],
            };

        const res = await fetch("./api/export/csv", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "CSV export failed");
        }
        const blob = await res.blob();
        triggerDownload(blob, filename);
      } else {
        const csvText = isCompare
          ? window.SIRQVEngine.comparisonToCSV(
              Object.fromEntries(SCENARIO_ORDER.map((n) => [n, appState.compareData.scenarios[n].history]))
            )
          : window.SIRQVEngine.historyToCSV(appState.singleData?.history || []);
        triggerDownload(new Blob([csvText], { type: "text/csv;charset=utf-8" }), filename);
      }
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function exportChartPNG() {
    const isCompare = appState.activeView === "compare" && appState.compareData;
    if (!isCompare && !appState.singleData) {
      showToast("Run a simulation first to export a chart.", true);
      return;
    }

    const offscreen = document.createElement("canvas");
    const w = 1100;
    const h = 640;
    const scale = 2;
    offscreen.width = w * scale;
    offscreen.height = h * scale;
    const ctx = offscreen.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const cfg = isCompare ? buildCompareChartConfig(true) : buildSingleChartConfig(true);
    renderChartToContext(ctx, w, h, cfg);

    offscreen.toBlob((blob) => {
      if (!blob) return;
      const filename = isCompare ? "comparison_plot.png" : "simulation_plot.png";
      triggerDownload(blob, filename);
      showToast(`Downloaded ${filename}`);
    }, "image/png");
  }

  async function exportGIF() {
    const isCompare = appState.activeView === "compare";
    const activeData = isCompare ? appState.compareData : appState.singleData;
    if (!activeData) {
      showToast("Run a simulation first to export a GIF.", true);
      return;
    }
    const speedMs = parseInt($(isCompare ? "compare-speed" : "single-speed").value, 10) || 250;
    const fps = Math.max(2, Math.min(15, Math.round(1000 / speedMs)));
    const filename = isCompare ? "comparison_spread.gif" : "epidemic_spread.gif";

    showToast("Generating animated GIF...", false, 10000);
    try {
      let blob;
      if (appState.backendMode === "python") {
        const res = await fetch("./api/export/gif", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: isCompare ? "compare" : "single",
            params: isCompare ? activeData.base_params : activeData.params,
            seed: activeData.seed,
            fps,
          }),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "GIF generation failed");
        }
        blob = await res.blob();
      } else {
        blob = isCompare
          ? window.SIRQVEngine.buildComparisonGIFBlob(activeData, fps)
          : window.SIRQVEngine.buildSingleGIFBlob(activeData, fps);
      }
      triggerDownload(blob, filename);
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      showToast(err.message, true, 4500);
    }
  }

  // ==================== Navigation & Theme ====================

  function switchView(viewName) {
    appState.activeView = viewName;
    stopSinglePlayback();
    stopComparePlayback();

    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.dataset.view === viewName;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${viewName}`);
    });

    $("btn-run-label").textContent =
      viewName === "compare" ? "Compare 4 & Play" : "Run & Play Simulation";
    $("btn-run-compare").textContent =
      viewName === "compare" ? "Single Outbreak" : "Compare 4";

    if (viewName === "compare") {
      if (!appState.compareData) {
        runComparison();
      } else {
        $("active-seed-display").textContent = String(appState.compareData.seed);
        requestAnimationFrame(() => renderCompareDay(appState.compareDay));
      }
    } else if (viewName === "single" && appState.singleData) {
      $("active-seed-display").textContent = String(appState.singleData.seed);
      requestAnimationFrame(() => renderSingleDay(appState.singleDay));
    } else if (viewName === "data") {
      rebuildDataSourceOptions();
      renderDailyDataTable();
    }
  }

  function toggleTheme() {
    appState.theme = appState.theme === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", appState.theme);
    $("icon-sun").classList.toggle("hidden", appState.theme === "dark");
    $("icon-moon").classList.toggle("hidden", appState.theme === "light");

    if (appState.singleData) renderSingleDay(appState.singleDay);
    if (appState.compareData) renderCompareDay(appState.compareDay);
    if (appState.startupVisible && appState.singleData) {
      drawGridCanvas($("startup-preview-canvas"), appState.singleData.grids[appState.previewFrame]);
    }
  }

  // ==================== Startup Screen & Guided Tour ====================

  function startPreviewAnimation() {
    stopPreviewAnimation();
    if (!appState.singleData || !appState.singleData.grids.length) return;
    const grids = appState.singleData.grids;
    const maxPreview = Math.min(grids.length - 1, 36);
    appState.previewFrame = 0;

    const tick = () => {
      if (!appState.startupVisible || !appState.singleData) return;
      drawGridCanvas($("startup-preview-canvas"), grids[appState.previewFrame]);
      $("startup-preview-day").textContent = `Day ${appState.previewFrame}`;
      appState.previewFrame = appState.previewFrame >= maxPreview ? 0 : appState.previewFrame + 1;
    };

    tick();
    appState.previewTimer = setInterval(tick, 280);
  }

  function stopPreviewAnimation() {
    clearInterval(appState.previewTimer);
    appState.previewTimer = null;
  }

  function openStartupScreen() {
    stopSinglePlayback();
    stopComparePlayback();
    endTour();
    appState.startupVisible = true;
    $("startup-screen").classList.remove("dismissed");
    startPreviewAnimation();
  }

  function dismissStartupScreen() {
    appState.startupVisible = false;
    stopPreviewAnimation();
    $("startup-screen").classList.add("dismissed");
  }

  const TOUR_STEPS = [
    {
      targetId: "tour-sidebar",
      title: "1. Control the Outbreak",
      body: "Pick a ready-made scenario or drag any slider to change how contagious the virus is, when quarantine or vaccines begin, and how much people move around. Hover any '?' icon for a quick explanation.",
    },
    {
      targetId: "tour-grid",
      title: "2. Watch the Community Map",
      body: "Every colored square is one person: blue is healthy, red is sick, orange is quarantined (stationary), purple is vaccinated, and green is recovered. Press Play or drag the timeline slider, and hover any square to inspect it.",
    },
    {
      targetId: "tour-chart",
      title: "3. Read the Curves & Jump to Any Day",
      body: "This chart tracks every group from start to finish. Click or drag anywhere on the chart to jump the 2D map straight to that day, or click the colored pills above to hide/show individual lines.",
    },
    {
      targetId: "tour-nav",
      title: "4. Compare 4 Strategies Side by Side",
      body: "Switch to 'Compare 4 Strategies' to test No Action, Quarantine Only, Vaccine Only, and Both on identical communities — or open 'Data & Guide' for day-by-day numbers and exports (CSV, PNG, GIF).",
    },
  ];

  function startTour() {
    if (appState.startupVisible) dismissStartupScreen();
    if (appState.activeView !== "single") switchView("single");
    stopSinglePlayback();
    if (appState.singleData && appState.singleData.history.length > 10) {
      renderSingleDay(10);
    }
    appState.tourIndex = 0;
    $("tour-backdrop").classList.remove("hidden");
    $("tour-popover").classList.remove("hidden");
    renderTourStep();
  }

  function endTour() {
    appState.tourIndex = -1;
    document.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight"));
    $("tour-backdrop").classList.add("hidden");
    $("tour-popover").classList.add("hidden");
  }

  function renderTourStep() {
    document.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight"));
    const step = TOUR_STEPS[appState.tourIndex];
    if (!step) {
      endTour();
      return;
    }

    const target = $(step.targetId);
    if (target) {
      target.classList.add("tour-highlight");
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    $("tour-step-counter").textContent = `Step ${appState.tourIndex + 1} of ${TOUR_STEPS.length}`;
    $("tour-step-title").textContent = step.title;
    $("tour-step-body").textContent = step.body;
    $("tour-prev-btn").style.visibility = appState.tourIndex === 0 ? "hidden" : "visible";
    $("tour-next-btn").textContent = appState.tourIndex === TOUR_STEPS.length - 1 ? "Finish Tour" : "Next";

    positionTourPopover(target);
  }

  function positionTourPopover(target) {
    const pop = $("tour-popover");
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = pop.offsetWidth || 320;
    const popH = pop.offsetHeight || 190;

    if (!target) {
      pop.style.left = `${Math.max(12, (vw - popW) / 2)}px`;
      pop.style.top = `${Math.max(12, (vh - popH) / 2)}px`;
      return;
    }

    const r = target.getBoundingClientRect();
    let left = r.right + 16;
    let top = r.top + 20;

    if (left + popW > vw - 16) {
      left = r.left - popW - 16;
    }
    if (left < 16) {
      left = Math.max(16, Math.min(vw - popW - 16, r.left + (r.width - popW) / 2));
      top = r.bottom + 14;
    }
    if (top + popH > vh - 16) {
      top = Math.max(16, r.top - popH - 14);
    }
    top = Math.max(16, Math.min(vh - popH - 16, top));

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  // ==================== Event Wiring & Boot ====================

  function bindControls() {
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchView(tab.dataset.view));
    });

    $("btn-theme").addEventListener("click", toggleTheme);
    $("startup-theme-btn").addEventListener("click", toggleTheme);
    $("btn-home").addEventListener("click", openStartupScreen);
    $("btn-welcome").addEventListener("click", openStartupScreen);
    $("btn-tour").addEventListener("click", startTour);

    // Startup Screen choices
    $("start-single-btn").addEventListener("click", () => {
      dismissStartupScreen();
      switchView("single");
      if (appState.singleData) {
        renderSingleDay(0);
        startSinglePlayback();
      } else {
        runSingle(true);
      }
    });

    $("start-compare-btn").addEventListener("click", () => {
      dismissStartupScreen();
      switchView("compare");
      if (appState.compareData) {
        renderCompareDay(0);
        startComparePlayback();
      } else {
        runComparison(true);
      }
    });

    $("start-tour-btn").addEventListener("click", () => {
      startTour();
    });

    // Tour controls
    $("tour-close-btn").addEventListener("click", endTour);
    $("tour-backdrop").addEventListener("click", endTour);
    $("tour-prev-btn").addEventListener("click", () => {
      if (appState.tourIndex > 0) {
        appState.tourIndex -= 1;
        renderTourStep();
      }
    });
    $("tour-next-btn").addEventListener("click", () => {
      if (appState.tourIndex < TOUR_STEPS.length - 1) {
        appState.tourIndex += 1;
        renderTourStep();
      } else {
        endTour();
        showToast("You're all set! Press Play or try tweaking any slider.");
      }
    });

    $("btn-export-csv").addEventListener("click", exportCSV);
    $("btn-table-csv").addEventListener("click", exportCSV);
    $("btn-export-png").addEventListener("click", exportChartPNG);
    $("btn-export-gif").addEventListener("click", exportGIF);

    // Single playback
    $("single-first").addEventListener("click", () => { stopSinglePlayback(); renderSingleDay(0); });
    $("single-prev").addEventListener("click", () => { stopSinglePlayback(); renderSingleDay(appState.singleDay - 1); });
    $("single-next").addEventListener("click", () => { stopSinglePlayback(); renderSingleDay(appState.singleDay + 1); });
    $("single-last").addEventListener("click", () => {
      if (!appState.singleData) return;
      stopSinglePlayback();
      renderSingleDay(appState.singleData.history.length - 1);
    });
    $("single-play").addEventListener("click", () => {
      appState.singlePlaying ? stopSinglePlayback() : startSinglePlayback();
    });
    $("single-scrubber").addEventListener("input", (e) => {
      stopSinglePlayback();
      renderSingleDay(parseInt(e.target.value, 10));
    });
    $("single-speed").addEventListener("change", () => {
      if (appState.singlePlaying) startSinglePlayback();
    });

    // Single chart series filter pills
    $("single-series-toggles").querySelectorAll(".series-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.series;
        appState.singleVisibleSeries[key] = !appState.singleVisibleSeries[key];
        btn.classList.toggle("active", appState.singleVisibleSeries[key]);
        renderSingleChart();
      });
    });

    // Compare playback
    $("compare-first").addEventListener("click", () => { stopComparePlayback(); renderCompareDay(0); });
    $("compare-prev").addEventListener("click", () => { stopComparePlayback(); renderCompareDay(appState.compareDay - 1); });
    $("compare-next").addEventListener("click", () => { stopComparePlayback(); renderCompareDay(appState.compareDay + 1); });
    $("compare-last").addEventListener("click", () => {
      if (!appState.compareData) return;
      stopComparePlayback();
      renderCompareDay(appState.compareData.max_day);
    });
    $("compare-play").addEventListener("click", () => {
      appState.comparePlaying ? stopComparePlayback() : startComparePlayback();
    });
    $("compare-scrubber").addEventListener("input", (e) => {
      stopComparePlayback();
      renderCompareDay(parseInt(e.target.value, 10));
    });
    $("compare-speed").addEventListener("change", () => {
      if (appState.comparePlaying) startComparePlayback();
    });

    // Compare metric switcher
    $("compare-metric-pills").querySelectorAll(".metric-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        appState.compareMetric = btn.dataset.metric;
        $("compare-metric-pills").querySelectorAll(".metric-pill").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderCompareChart();
      });
    });

    // Data table dataset switch
    $("data-source-select").addEventListener("change", renderDailyDataTable);

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape" && appState.tourIndex >= 0) {
        endTour();
        return;
      }
      if (appState.startupVisible) return;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (appState.activeView === "single") {
          appState.singlePlaying ? stopSinglePlayback() : startSinglePlayback();
        } else if (appState.activeView === "compare") {
          appState.comparePlaying ? stopComparePlayback() : startComparePlayback();
        }
      } else if (e.code === "ArrowRight") {
        if (appState.activeView === "single") {
          stopSinglePlayback();
          renderSingleDay(appState.singleDay + 1);
        } else if (appState.activeView === "compare") {
          stopComparePlayback();
          renderCompareDay(appState.compareDay + 1);
        }
      } else if (e.code === "ArrowLeft") {
        if (appState.activeView === "single") {
          stopSinglePlayback();
          renderSingleDay(appState.singleDay - 1);
        } else if (appState.activeView === "compare") {
          stopComparePlayback();
          renderCompareDay(appState.compareDay - 1);
        }
      }
    });

    // Responsive redraw
    let resizeRaf = null;
    window.addEventListener("resize", () => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        if (appState.activeView === "single" && appState.singleData) renderSingleChart();
        if (appState.activeView === "compare" && appState.compareData) renderCompareDay(appState.compareDay);
        if (appState.tourIndex >= 0) {
          positionTourPopover($(TOUR_STEPS[appState.tourIndex].targetId));
        }
      });
    });
  }

  function bindFloatingTooltips() {
    const tipEl = document.createElement("div");
    tipEl.className = "floating-tooltip hidden";
    document.body.appendChild(tipEl);

    document.querySelectorAll(".info-tip[data-tip]").forEach((el) => {
      el.addEventListener("mouseenter", () => {
        tipEl.textContent = el.dataset.tip;
        tipEl.classList.remove("hidden");
        const r = el.getBoundingClientRect();
        const tw = tipEl.offsetWidth || 220;
        const th = tipEl.offsetHeight || 50;
        let left = r.right + 10;
        if (left + tw > window.innerWidth - 12) {
          left = Math.max(12, r.left - tw - 10);
        }
        let top = r.top - th / 2 + r.height / 2;
        top = Math.max(12, Math.min(window.innerHeight - th - 12, top));
        tipEl.style.left = `${Math.round(left)}px`;
        tipEl.style.top = `${Math.round(top)}px`;
      });
      el.addEventListener("mouseleave", () => {
        tipEl.classList.add("hidden");
      });
    });
  }

  async function init() {
    bindParameterEvents();
    bindControls();
    bindCanvasInteractions();
    bindFloatingTooltips();

    try {
      await loadDefaults();
      await runSingle();
    } catch (err) {
      showToast(`Startup error: ${err.message}`, true, 6000);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
