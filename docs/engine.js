/* ==========================================================================
   SIRQV Client-Side Simulation Engine (1:1 port of simulation.py)
   Enables full offline / GitHub Pages operation with zero backend required.
   ========================================================================== */
(function (global) {
  "use strict";

  const DEFAULT_PARAMETERS = {
    rows: 20,
    cols: 20,
    initial_infected: 5,
    infection_prob: 0.3,
    recovery_prob: 0.1,
    quarantine_rate: 0.2,
    vaccination_rate: 0.15,
    quarantine_day: 5,
    vaccination_day: 10,
    max_days: 100,
    move_prob: 0.2,
  };

  const PRESETS = [
    {
      id: "default",
      name: "Default (Balanced)",
      description: "Balanced outbreak with quarantine starting Day 5 and vaccines on Day 10.",
      params: { ...DEFAULT_PARAMETERS },
    },
    {
      id: "rapid_outbreak",
      name: "Rapid Outbreak",
      description: "High contagion and mobility with delayed interventions.",
      params: {
        rows: 25,
        cols: 25,
        initial_infected: 8,
        infection_prob: 0.55,
        recovery_prob: 0.08,
        quarantine_rate: 0.15,
        vaccination_rate: 0.1,
        quarantine_day: 10,
        vaccination_day: 18,
        move_prob: 0.45,
        max_days: 120,
      },
    },
    {
      id: "strict_containment",
      name: "Strict Containment",
      description: "Early, aggressive quarantine and low population mobility.",
      params: {
        rows: 20,
        cols: 20,
        initial_infected: 6,
        infection_prob: 0.35,
        recovery_prob: 0.12,
        quarantine_rate: 0.55,
        vaccination_rate: 0.1,
        quarantine_day: 3,
        vaccination_day: 14,
        move_prob: 0.05,
        max_days: 100,
      },
    },
    {
      id: "vaccine_blitz",
      name: "Early Vaccine Blitz",
      description: "Rapid immunization rollout starting on Day 4.",
      params: {
        rows: 24,
        cols: 24,
        initial_infected: 5,
        infection_prob: 0.35,
        recovery_prob: 0.1,
        quarantine_rate: 0.15,
        vaccination_rate: 0.3,
        quarantine_day: 8,
        vaccination_day: 4,
        move_prob: 0.2,
        max_days: 100,
      },
    },
    {
      id: "large_city",
      name: "Large Grid (40x40)",
      description: "Higher-resolution 1,600-person spatial wave visualization.",
      params: {
        rows: 40,
        cols: 40,
        initial_infected: 12,
        infection_prob: 0.32,
        recovery_prob: 0.09,
        quarantine_rate: 0.2,
        vaccination_rate: 0.12,
        quarantine_day: 6,
        vaccination_day: 14,
        move_prob: 0.25,
        max_days: 120,
      },
    },
  ];

  // Deterministic PRNG (Mulberry32) for reproducible browser seeds
  function createRNG(seed) {
    let a = (seed >>> 0) || 1;
    function nextFloat() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      random: nextFloat,
      randint(min, max) {
        return min + Math.floor(nextFloat() * (max - min + 1));
      },
      choice(arr) {
        return arr[Math.floor(nextFloat() * arr.length)];
      },
    };
  }

  function parseSeed(rawSeed) {
    if (rawSeed === null || rawSeed === undefined || String(rawSeed).trim() === "") {
      return Math.floor(Math.random() * 999999) + 1;
    }
    const parsed = parseInt(String(rawSeed).trim(), 10);
    if (Number.isNaN(parsed)) {
      throw new Error("Seed must be a whole number or left blank for random.");
    }
    return parsed;
  }

  function validateParams(raw) {
    const data = { ...DEFAULT_PARAMETERS, ...(raw || {}) };
    const parseIntBound = (key, minVal, maxVal) => {
      const val = parseInt(data[key], 10);
      if (Number.isNaN(val) || val < minVal || val > maxVal) {
        throw new Error(`'${key}' must be between ${minVal} and ${maxVal}.`);
      }
      return val;
    };
    const parseFloatBound = (key, minVal = 0, maxVal = 1) => {
      const val = parseFloat(data[key]);
      if (Number.isNaN(val) || val < minVal || val > maxVal) {
        throw new Error(`'${key}' must be between ${minVal} and ${maxVal}.`);
      }
      return Math.round(val * 1e6) / 1e6;
    };

    const rows = parseIntBound("rows", 2, 100);
    const cols = parseIntBound("cols", 2, 100);
    const total = rows * cols;

    return {
      rows,
      cols,
      initial_infected: parseIntBound("initial_infected", 1, total),
      infection_prob: parseFloatBound("infection_prob", 0, 1),
      recovery_prob: parseFloatBound("recovery_prob", 0, 1),
      quarantine_rate: parseFloatBound("quarantine_rate", 0, 1),
      vaccination_rate: parseFloatBound("vaccination_rate", 0, 1),
      quarantine_day: parseIntBound("quarantine_day", 0, 1000),
      vaccination_day: parseIntBound("vaccination_day", 0, 1000),
      move_prob: parseFloatBound("move_prob", 0, 1),
      max_days: parseIntBound("max_days", 1, 500),
    };
  }

  function getNeighbors(rows, cols, r, c) {
    const out = [];
    if (r - 1 >= 0) out.push([r - 1, c]);
    if (r + 1 < rows) out.push([r + 1, c]);
    if (c - 1 >= 0) out.push([r, c - 1]);
    if (c + 1 < cols) out.push([r, c + 1]);
    return out;
  }

  function createGrid(rows, cols, initialInfected, rng) {
    const grid = Array.from({ length: rows }, () => Array(cols).fill("S"));
    let placed = 0;
    while (placed < initialInfected) {
      const r = rng.randint(0, rows - 1);
      const c = rng.randint(0, cols - 1);
      if (grid[r][c] === "S") {
        grid[r][c] = "I";
        placed += 1;
      }
    }
    return grid;
  }

  function countStates(grid, day) {
    const counts = { day, S: 0, I: 0, R: 0, Q: 0, V: 0 };
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (counts[cell] !== undefined) counts[cell] += 1;
      }
    }
    return counts;
  }

  function moveCells(grid, moveProb, rng) {
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const moved = new Uint8Array(rows * cols);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (moved[idx] || grid[r][c] === "Q") continue;

        if (rng.random() < moveProb) {
          const valid = [];
          for (const [nr, nc] of getNeighbors(rows, cols, r, c)) {
            if (!moved[nr * cols + nc] && grid[nr][nc] !== "Q") {
              valid.push([nr, nc]);
            }
          }
          if (valid.length > 0) {
            const [nr, nc] = rng.choice(valid);
            const tmp = grid[r][c];
            grid[r][c] = grid[nr][nc];
            grid[nr][nc] = tmp;
            moved[idx] = 1;
            moved[nr * cols + nc] = 1;
          }
        }
      }
    }
  }

  function stepGrid(grid, day, params, rng) {
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const newGrid = grid.map((row) => row.slice());

    // Stage 1: Spread, Recovery, and Quarantine
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        if (cell === "I") {
          const neighbors = getNeighbors(rows, cols, r, c);
          for (let i = 0; i < neighbors.length; i++) {
            const [nr, nc] = neighbors[i];
            if (grid[nr][nc] === "S") {
              if (rng.random() < params.infection_prob) {
                newGrid[nr][nc] = "I";
              }
            }
          }

          if (rng.random() < params.recovery_prob && day > 2) {
            newGrid[r][c] = "R";
          } else if (day >= params.quarantine_day && rng.random() < params.quarantine_rate) {
            newGrid[r][c] = "Q";
          }
        } else if (cell === "Q") {
          if (rng.random() < params.recovery_prob) {
            newGrid[r][c] = "R";
          }
        }
      }
    }

    // Stage 2: Vaccination
    if (day >= params.vaccination_day) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng.random() < params.vaccination_rate && newGrid[r][c] === "S") {
            newGrid[r][c] = "V";
          }
        }
      }
    }

    // Stage 3: Cell Movement
    if (params.move_prob > 0) {
      moveCells(newGrid, params.move_prob, rng);
    }

    return newGrid;
  }

  function encodeGrid(grid) {
    return grid.map((row) => row.join(""));
  }

  function summarizeHistory(history, params) {
    const totalPop = params.rows * params.cols;
    const finalEntry = history[history.length - 1];
    let peakI = history[0];
    let peakActive = history[0];
    let peakQ = history[0];

    for (const h of history) {
      if (h.I > peakI.I) peakI = h;
      if (h.I + h.Q > peakActive.I + peakActive.Q) peakActive = h;
      if (h.Q > peakQ.Q) peakQ = h;
    }

    const everInfected = finalEntry.I + finalEntry.R + finalEntry.Q;
    const attackRate = totalPop ? Math.round((everInfected / totalPop) * 10000) / 100 : 0;
    const endedEarly = finalEntry.I === 0 && finalEntry.Q === 0 && finalEntry.day < params.max_days;

    return {
      total_population: totalPop,
      days_simulated: finalEntry.day,
      ended_early: endedEarly,
      peak_infected: peakI.I,
      peak_infected_day: peakI.day,
      peak_active: peakActive.I + peakActive.Q,
      peak_active_day: peakActive.day,
      peak_quarantined: peakQ.Q,
      peak_quarantined_day: peakQ.day,
      ever_infected: everInfected,
      attack_rate_pct: attackRate,
      final_counts: finalEntry,
    };
  }

  function runSingle(rawParams, rawSeed) {
    const params = validateParams(rawParams);
    const seed = parseSeed(rawSeed);
    const rng = createRNG(seed);

    let grid = createGrid(params.rows, params.cols, params.initial_infected, rng);
    const history = [countStates(grid, 0)];
    const grids = [encodeGrid(grid)];

    for (let day = 1; day <= params.max_days; day++) {
      grid = stepGrid(grid, day, params, rng);
      const stats = countStates(grid, day);
      history.push(stats);
      grids.push(encodeGrid(grid));
      if (stats.I === 0 && stats.Q === 0) break;
    }

    return {
      params,
      seed,
      history,
      grids,
      summary: summarizeHistory(history, params),
    };
  }

  function buildComparisonScenarios(baseParams) {
    return {
      "No Intervention": { ...baseParams, quarantine_rate: 0, vaccination_rate: 0 },
      "Quarantine Only": { ...baseParams, vaccination_rate: 0 },
      "Vaccine Only": { ...baseParams, quarantine_rate: 0 },
      Both: { ...baseParams },
    };
  }

  function runComparison(rawParams, rawSeed) {
    const baseParams = validateParams(rawParams);
    const seed = parseSeed(rawSeed);
    const scenarioParams = buildComparisonScenarios(baseParams);
    const scenarios = {};
    let maxDay = 0;

    for (const [name, sParams] of Object.entries(scenarioParams)) {
      const res = runSingle(sParams, seed);
      maxDay = Math.max(maxDay, res.summary.days_simulated);
      scenarios[name] = {
        params: res.params,
        history: res.history,
        grids: res.grids,
        summary: res.summary,
      };
    }

    return {
      base_params: baseParams,
      seed,
      max_day: maxDay,
      scenarios,
    };
  }

  function historyToCSV(history) {
    const lines = ["day,S,I,R,Q,V"];
    for (const r of history) {
      lines.push(`${r.day},${r.S},${r.I},${r.R},${r.Q},${r.V}`);
    }
    return lines.join("\r\n") + "\r\n";
  }

  function comparisonToCSV(scenarios) {
    const lines = ["scenario,day,S,I,R,Q,V"];
    for (const [name, history] of Object.entries(scenarios)) {
      for (const r of history) {
        lines.push(`"${name}",${r.day},${r.S},${r.I},${r.R},${r.Q},${r.V}`);
      }
    }
    return lines.join("\r\n") + "\r\n";
  }

  // ==================== Lightweight Pure-JS GIF89a Encoder ====================
  // 8-color fixed palette (3-bit -> 16-entry Global Color Table, minCodeSize=4)
  const GIF_PALETTE = [
    [255, 255, 255], // 0: White background
    [226, 232, 240], // 1: Grid gap / slate
    [59, 130, 246],  // 2: S (Blue)
    [239, 68, 68],   // 3: I (Red)
    [16, 185, 129],  // 4: R (Green)
    [245, 158, 11],  // 5: Q (Orange)
    [139, 92, 246],  // 6: V (Purple)
    [15, 23, 42],    // 7: Dark ink
  ];

  const STATE_PALETTE_IDX = { S: 2, I: 3, R: 4, Q: 5, V: 6 };

  function lzwEncode(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const maxTable = 4096;

    const out = [];
    let bitBuf = 0;
    let bitCount = 0;

    function emit(code) {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    }

    let dict = new Map();
    function resetDict() {
      dict = new Map();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    emit(clearCode);
    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          emit(prefix);
          if (nextCode < maxTable) {
            dict.set(key, nextCode++);
            if (nextCode > 1 << codeSize && codeSize < 12) {
              codeSize++;
            }
          } else {
            emit(clearCode);
            resetDict();
          }
          prefix = k;
        }
      }
      emit(prefix);
    }
    emit(eoiCode);
    if (bitCount > 0) out.push(bitBuf & 0xff);
    return out;
  }

  function encodeAnimatedGIF(width, height, framesIndices, delayCentisec) {
    const bytes = [];
    const pushStr = (s) => {
      for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    };
    const pushU16 = (v) => {
      bytes.push(v & 0xff, (v >> 8) & 0xff);
    };

    // Header + Logical Screen Descriptor (16-color GCT -> size bits = 3)
    pushStr("GIF89a");
    pushU16(width);
    pushU16(height);
    bytes.push(0x80 | 0x70 | 0x03); // GCT flag=1, 8-bit color res, 16 colors
    bytes.push(0); // bg index
    bytes.push(0); // aspect ratio

    // Global Color Table (16 RGB triples)
    for (let i = 0; i < 16; i++) {
      const rgb = GIF_PALETTE[i] || [0, 0, 0];
      bytes.push(rgb[0], rgb[1], rgb[2]);
    }

    // Netscape 2.0 looping extension (infinite loop)
    bytes.push(0x21, 0xff, 0x0b);
    pushStr("NETSCAPE2.0");
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

    const minCodeSize = 4;
    for (const pixels of framesIndices) {
      // Graphic Control Extension
      bytes.push(0x21, 0xf9, 0x04, 0x00);
      pushU16(delayCentisec);
      bytes.push(0x00, 0x00);

      // Image Descriptor
      bytes.push(0x2c);
      pushU16(0);
      pushU16(0);
      pushU16(width);
      pushU16(height);
      bytes.push(0x00); // no local color table

      // Image Data
      bytes.push(minCodeSize);
      const lzw = lzwEncode(pixels, minCodeSize);
      for (let i = 0; i < lzw.length; i += 255) {
        const chunkLen = Math.min(255, lzw.length - i);
        bytes.push(chunkLen);
        for (let j = 0; j < chunkLen; j++) bytes.push(lzw[i + j]);
      }
      bytes.push(0x00); // block terminator
    }

    bytes.push(0x3b); // GIF trailer
    return new Uint8Array(bytes);
  }

  function fillRectIndexed(buf, w, x0, y0, rw, rh, colorIdx) {
    for (let y = y0; y < y0 + rh; y++) {
      const rowOff = y * w;
      for (let x = x0; x < x0 + rw; x++) {
        buf[rowOff + x] = colorIdx;
      }
    }
  }

  function drawGridIntoBuffer(buf, w, ox, oy, rowStrings, cellPx, gap) {
    const rows = rowStrings.length;
    const cols = rowStrings[0].length;
    const gw = cols * cellPx + gap;
    const gh = rows * cellPx + gap;
    fillRectIndexed(buf, w, ox, oy, gw, gh, 1);

    const size = Math.max(1, cellPx - gap);
    for (let r = 0; r < rows; r++) {
      const rowStr = rowStrings[r];
      const py = oy + r * cellPx + gap;
      for (let c = 0; c < cols; c++) {
        const px = ox + c * cellPx + gap;
        const colIdx = STATE_PALETTE_IDX[rowStr[c]] || 1;
        fillRectIndexed(buf, w, px, py, size, size, colIdx);
      }
    }
  }

  function buildSingleGIFBlob(singleData, fps = 5) {
    const grids = singleData.grids;
    const rows = grids[0].length;
    const cols = grids[0][0].length;
    const cellPx = Math.max(4, Math.min(18, Math.floor(360 / Math.max(rows, cols))));
    const gap = cellPx >= 8 ? 1 : 0;
    const gw = cols * cellPx + gap;
    const gh = rows * cellPx + gap;
    const pad = 16;
    const barH = 12;
    const w = gw + pad * 2;
    const h = gh + pad * 2 + barH + 10;

    const frames = grids.map((g, idx) => {
      const buf = new Uint8Array(w * h); // 0 = white
      drawGridIntoBuffer(buf, w, pad, pad, g, cellPx, gap);
      // Proportion bar at bottom
      const stats = singleData.history[idx];
      const total = singleData.summary.total_population || 1;
      const by = pad + gh + 10;
      let curX = pad;
      const order = [
        ["S", 2],
        ["I", 3],
        ["Q", 5],
        ["R", 4],
        ["V", 6],
      ];
      for (let i = 0; i < order.length; i++) {
        const [k, cIdx] = order[i];
        const segW = i === order.length - 1 ? pad + gw - curX : Math.round((stats[k] / total) * gw);
        if (segW > 0) {
          fillRectIndexed(buf, w, curX, by, Math.min(segW, pad + gw - curX), barH, cIdx);
          curX += segW;
        }
      }
      return buf;
    });

    const delayCs = Math.max(4, Math.round(100 / Math.max(1, Math.min(20, fps))));
    return new Blob([encodeAnimatedGIF(w, h, frames, delayCs)], { type: "image/gif" });
  }

  function buildComparisonGIFBlob(compareData, fps = 5) {
    const names = ["No Intervention", "Quarantine Only", "Vaccine Only", "Both"];
    const firstGrid = compareData.scenarios[names[0]].grids[0];
    const rows = firstGrid.length;
    const cols = firstGrid[0].length;
    const cellPx = Math.max(3, Math.min(12, Math.floor(210 / Math.max(rows, cols))));
    const gap = cellPx >= 7 ? 1 : 0;
    const gw = cols * cellPx + gap;
    const gh = rows * cellPx + gap;
    const pad = 14;
    const midGap = 14;
    const w = pad * 2 + gw * 2 + midGap;
    const h = pad * 2 + gh * 2 + midGap;
    const maxFrames = compareData.max_day + 1;

    const frames = [];
    for (let f = 0; f < maxFrames; f++) {
      const buf = new Uint8Array(w * h);
      for (let i = 0; i < 4; i++) {
        const sc = compareData.scenarios[names[i]];
        const g = sc.grids[Math.min(f, sc.grids.length - 1)];
        const ox = pad + (i % 2) * (gw + midGap);
        const oy = pad + Math.floor(i / 2) * (gh + midGap);
        drawGridIntoBuffer(buf, w, ox, oy, g, cellPx, gap);
      }
      frames.push(buf);
    }

    const delayCs = Math.max(4, Math.round(100 / Math.max(1, Math.min(20, fps))));
    return new Blob([encodeAnimatedGIF(w, h, frames, delayCs)], { type: "image/gif" });
  }

  global.SIRQVEngine = {
    DEFAULT_PARAMETERS,
    PRESETS,
    runSingle,
    runComparison,
    historyToCSV,
    comparisonToCSV,
    buildSingleGIFBlob,
    buildComparisonGIFBlob,
  };
})(window);
