export function renderMissionControlHtml({ authRequired = false } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>LinkUp • Mission Control</title>
  <style>
    :root {
      --bg: #04060c;
      --bg-elev: #0a0f1d;
      --card: rgba(13, 20, 38, 0.78);
      --card-solid: #0d1426;
      --border: rgba(56, 189, 248, 0.16);
      --border-soft: rgba(148, 163, 184, 0.12);
      --text: #f1f5f9;
      --muted: #94a3b8;
      --dim: #64748b;
      --cyan: #38bdf8;
      --teal: #42d7b8;
      --green: #10b981;
      --amber: #f59e0b;
      --red: #f43f5e;
      --violet: #a855f7;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }

    html, body {
      height: 100%;
      width: 100%;
      background:
        radial-gradient(1100px 520px at 15% -10%, rgba(56, 189, 248, 0.13), transparent 60%),
        radial-gradient(900px 480px at 90% 0%, rgba(16, 185, 129, 0.10), transparent 55%),
        var(--bg);
      color: var(--text);
      font-family: var(--sans);
      overflow-x: hidden;
    }

    body {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
    }

    /* Subtle aerospace grid backdrop */
    .grid-bg {
      position: fixed;
      inset: 0;
      pointer-events: none;
      background-image:
        linear-gradient(to right, rgba(56, 189, 248, 0.03) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(56, 189, 248, 0.03) 1px, transparent 1px);
      background-size: 32px 32px;
      z-index: 0;
    }

    .shell {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      max-width: 1440px;
      width: 100%;
      margin: 0 auto;
    }

    /* TOP COMMAND BAR */
    header.topbar {
      position: sticky;
      top: 0;
      z-index: 30;
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      background: rgba(4, 6, 12, 0.84);
      border-bottom: 1px solid var(--border);
      padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .radar-emblem {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(66, 215, 184, 0.14));
      border: 1px solid rgba(56, 189, 248, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      flex-shrink: 0;
      box-shadow: 0 0 18px rgba(56, 189, 248, 0.18);
    }

    .radar-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--amber);
      transition: background 0.25s ease;
    }
    .radar-dot.live {
      background: var(--green);
      box-shadow: 0 0 12px var(--green);
      animation: pulseOrb 1.8s infinite;
    }
    .radar-dot.err { background: var(--red); box-shadow: 0 0 10px var(--red); }

    @keyframes pulseOrb {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.25); opacity: 0.72; }
    }

    .brand-txt { min-width: 0; }
    .brand-title {
      font-size: 14px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      display: flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .nasa-pill {
      font-family: var(--mono);
      font-size: 9px;
      padding: 2px 6px;
      border-radius: 99px;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: var(--cyan);
      letter-spacing: 0.08em;
    }
    .brand-sub {
      font-family: var(--mono);
      font-size: 10px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .btn {
      appearance: none;
      border: 1px solid var(--border-soft);
      background: rgba(19, 28, 49, 0.85);
      color: var(--text);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      padding: 7px 10px;
      border-radius: 9px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: all 0.15s ease;
    }
    .btn:active { transform: scale(0.96); }
    .btn.active {
      background: rgba(16, 185, 129, 0.18);
      border-color: rgba(16, 185, 129, 0.5);
      color: #6ee7b7;
    }
    .btn.warn {
      background: rgba(244, 63, 94, 0.14);
      border-color: rgba(244, 63, 94, 0.38);
      color: #fda4af;
    }
    .btn-icon { padding: 7px 9px; }

    /* MAIN CONTENT */
    main.content {
      flex: 1;
      padding: 12px 12px calc(78px + env(safe-area-inset-bottom, 0px));
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    /* WINDOW SCOPE BAR */
    .scope-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .seg-group {
      display: inline-flex;
      background: var(--card-solid);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 3px;
      gap: 3px;
    }
    .seg-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      padding: 5px 10px;
      border-radius: 7px;
      cursor: pointer;
    }
    .seg-btn.active {
      background: rgba(56, 189, 248, 0.18);
      color: var(--cyan);
      box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.32);
    }

    .rate-strip {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: var(--mono);
      font-size: 11px;
      color: var(--muted);
    }
    .rate-chip {
      background: var(--card);
      border: 1px solid var(--border-soft);
      padding: 4px 8px;
      border-radius: 8px;
      font-variant-numeric: tabular-nums;
    }
    .rate-chip strong { color: var(--text); }

    /* FUEL GAUGES GRID */
    .gauges-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .gauge-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: relative;
      overflow: hidden;
      backdrop-filter: blur(12px);
    }
    .gauge-card::after {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, var(--accent-line, var(--cyan)), transparent);
      opacity: 0.7;
    }
    .gauge-card.shield { --accent-line: var(--green); border-color: rgba(16, 185, 129, 0.24); }
    .gauge-card.egress { --accent-line: var(--amber); }
    .gauge-card.funcs { --accent-line: var(--violet); }
    .gauge-card.ops { --accent-line: var(--cyan); }

    .gauge-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .gauge-lbl {
      font-family: var(--mono);
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .gauge-pct {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 800;
      color: var(--cyan);
      font-variant-numeric: tabular-nums;
    }
    .gauge-card.shield .gauge-pct { color: var(--green); }
    .gauge-card.egress .gauge-pct { color: var(--amber); }
    .gauge-card.funcs .gauge-pct { color: #c084fc; }

    .gauge-val {
      font-family: var(--mono);
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      line-height: 1.1;
    }
    .gauge-sub {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .meter-track {
      height: 6px;
      border-radius: 99px;
      background: rgba(148, 163, 184, 0.14);
      overflow: hidden;
    }
    .meter-fill {
      height: 100%;
      width: 0%;
      border-radius: 99px;
      transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
      background: linear-gradient(90deg, var(--cyan), var(--teal));
    }
    .gauge-card.shield .meter-fill { background: linear-gradient(90deg, #059669, #34d399); }
    .gauge-card.egress .meter-fill { background: linear-gradient(90deg, #d97706, #fbbf24); }
    .gauge-card.funcs .meter-fill { background: linear-gradient(90deg, #7c3aed, #c084fc); }

    /* PANEL CARDS */
    .panel {
      background: var(--card);
      border: 1px solid var(--border-soft);
      border-radius: 16px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      backdrop-filter: blur(12px);
    }

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .panel-title {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* CATEGORY MIX STRIP */
    .mix-bar {
      height: 10px;
      border-radius: 99px;
      background: rgba(15, 23, 42, 0.9);
      overflow: hidden;
      display: flex;
      gap: 2px;
    }
    .mix-seg { height: 100%; transition: width 0.4s ease; min-width: 0; }
    .mix-legend {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    .legend-item {
      background: rgba(6, 10, 20, 0.65);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 7px 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-family: var(--mono);
    }
    .legend-top {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      color: var(--muted);
      text-transform: uppercase;
    }
    .legend-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
    .legend-num { font-size: 12px; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; }
    .legend-bytes { font-size: 9.5px; color: var(--dim); font-variant-numeric: tabular-nums; }

    /* FILTER CHIPS */
    .chip-row {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      padding-bottom: 2px;
    }
    .chip-row::-webkit-scrollbar { display: none; }
    .chip {
      border: 1px solid var(--border-soft);
      background: rgba(15, 23, 42, 0.75);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      padding: 5px 10px;
      border-radius: 99px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .chip.active {
      background: rgba(56, 189, 248, 0.18);
      border-color: rgba(56, 189, 248, 0.48);
      color: var(--cyan);
    }

    /* LIVE PACKET FLIGHT STRIP */
    .flight-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 460px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }

    .pkt {
      background: rgba(6, 10, 20, 0.85);
      border: 1px solid var(--border-soft);
      border-left: 3px solid var(--amber);
      border-radius: 11px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
      animation: pktIn 0.22s ease-out;
    }
    .pkt.is-hit { border-left-color: var(--green); }
    .pkt.is-err { border-left-color: var(--red); background: rgba(244, 63, 94, 0.08); }
    .pkt.is-ws { border-left-color: var(--violet); }

    @keyframes pktIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .pkt-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pkt-route {
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .pkt-badges {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .tag {
      font-family: var(--mono);
      font-size: 9.5px;
      font-weight: 800;
      padding: 2px 6px;
      border-radius: 5px;
      text-transform: uppercase;
    }
    .tag-hit { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); }
    .tag-orig { background: rgba(245, 158, 11, 0.16); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.35); }
    .tag-ws { background: rgba(168, 85, 247, 0.18); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.35); }
    .tag-ok { background: rgba(56, 189, 248, 0.14); color: var(--cyan); }
    .tag-err { background: rgba(244, 63, 94, 0.2); color: #fda4af; }

    .pkt-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-family: var(--mono);
      font-size: 10px;
      color: var(--dim);
      font-variant-numeric: tabular-nums;
    }
    .pkt-detail {
      display: none;
      margin-top: 4px;
      padding-top: 6px;
      border-top: 1px dashed var(--border-soft);
      font-family: var(--mono);
      font-size: 10px;
      color: var(--muted);
      word-break: break-all;
      line-height: 1.45;
    }
    .pkt.expanded .pkt-detail { display: block; }

    /* TOP OFFENDERS */
    .offender-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .off-row {
      background: rgba(6, 10, 20, 0.8);
      border: 1px solid var(--border-soft);
      border-radius: 12px;
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .off-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .off-name {
      font-family: var(--mono);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .off-val {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 800;
      color: var(--amber);
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .off-sub {
      display: flex;
      justify-content: space-between;
      font-family: var(--mono);
      font-size: 10px;
      color: var(--dim);
      font-variant-numeric: tabular-nums;
    }
    .off-bar-bg {
      height: 5px;
      border-radius: 99px;
      background: rgba(148, 163, 184, 0.12);
      overflow: hidden;
    }
    .off-bar-fill {
      height: 100%;
      border-radius: 99px;
      background: linear-gradient(90deg, var(--amber), var(--red));
    }

    /* HOURLY CHART */
    .chart-wrap {
      width: 100%;
      height: 170px;
      display: flex;
      align-items: flex-end;
      gap: 4px;
      padding: 12px 4px 2px;
      border-bottom: 1px solid var(--border-soft);
    }
    .h-col {
      flex: 1;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
      gap: 3px;
      min-width: 0;
    }
    .h-stack {
      width: 100%;
      max-width: 18px;
      display: flex;
      flex-direction: column-reverse;
      border-radius: 4px 4px 0 0;
      overflow: hidden;
      min-height: 2px;
    }
    .h-orig { background: var(--amber); width: 100%; }
    .h-hit { background: var(--green); width: 100%; }
    .h-lbl {
      font-family: var(--mono);
      font-size: 8.5px;
      color: var(--dim);
    }

    /* MOBILE BOTTOM NAV */
    nav.mobile-nav {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 35;
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      background: rgba(4, 6, 12, 0.92);
      border-top: 1px solid var(--border);
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      padding: 6px 10px calc(6px + env(safe-area-inset-bottom, 0px));
      gap: 6px;
    }
    .nav-btn {
      border: none;
      background: transparent;
      color: var(--dim);
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 700;
      padding: 7px 6px;
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      cursor: pointer;
    }
    .nav-btn.active {
      color: var(--cyan);
      background: rgba(56, 189, 248, 0.12);
    }

    .view-section { display: none; flex-direction: column; gap: 12px; }
    .view-section.active { display: flex; }

    /* DESKTOP MULTI-COLUMN MISSION DESK */
    @media (min-width: 1024px) {
      nav.mobile-nav { display: none; }
      main.content {
        padding: 16px 22px 24px;
        gap: 14px;
      }
      .gauges-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 14px;
      }
      .gauge-val { font-size: 24px; }
      .desktop-grid {
        display: grid;
        grid-template-columns: 1.45fr 1fr;
        gap: 14px;
        align-items: start;
      }
      .view-section { display: flex !important; }
      .flight-list { max-height: 540px; }
      .mix-legend { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    }

    .empty-msg {
      padding: 28px 14px;
      text-align: center;
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--dim);
      border: 1px dashed var(--border-soft);
      border-radius: 12px;
    }

    /* LOCK SCREEN */
    .lock-overlay {
      position: fixed;
      inset: 0;
      z-index: 99;
      background: rgba(4, 6, 12, 0.96);
      backdrop-filter: blur(18px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .lock-card {
      width: 100%;
      max-width: 360px;
      background: var(--card-solid);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
    }
    .lock-input {
      width: 100%;
      padding: 12px 14px;
      border-radius: 11px;
      border: 1px solid var(--border);
      background: #050812;
      color: var(--text);
      font-family: var(--mono);
      font-size: 13px;
      outline: none;
    }
    .lock-btn {
      width: 100%;
      padding: 12px;
      border-radius: 11px;
      border: none;
      background: linear-gradient(135deg, var(--cyan), var(--teal));
      color: #041018;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="grid-bg"></div>

  <div id="lock-screen" class="lock-overlay" style="display: ${authRequired ? 'flex' : 'none'};">
    <div class="lock-card">
      <div style="display:flex;align-items:center;gap:10px;">
        <div class="radar-emblem"><div class="radar-dot live"></div></div>
        <div>
          <div style="font-weight:800;font-size:15px;">MISSION CONTROL LOCK</div>
          <div style="font-size:11px;color:var(--muted);font-family:var(--mono);">Authorization Key Required</div>
        </div>
      </div>
      <input id="lock-key-input" type="password" class="lock-input" placeholder="Enter MISSION_CONTROL_KEY..." />
      <div id="lock-err" style="display:none;color:var(--red);font-size:11px;font-family:var(--mono);">Invalid key. Access denied.</div>
      <button class="lock-btn" onclick="submitAuthKey()">ENGAGE TELEMETRY</button>
    </div>
  </div>

  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <div class="radar-emblem">
          <div class="radar-dot" id="conn-dot"></div>
        </div>
        <div class="brand-txt">
          <div class="brand-title">
            <span>Mission Control</span>
            <span class="nasa-pill">NASA HUD</span>
          </div>
          <div class="brand-sub" id="conn-status">Acquiring gateway telemetry...</div>
        </div>
      </div>

      <div class="topbar-actions">
        <button class="btn active" id="btn-live" onclick="toggleLive()">LIVE</button>
        <button class="btn btn-icon" id="btn-copy" onclick="copyReport()" title="Copy Snapshot">COPY</button>
        <button class="btn warn btn-icon" onclick="resetTelemetry()" title="Reset Stats">CLR</button>
      </div>
    </header>

    <main class="content">
      <div class="scope-row">
        <div class="seg-group">
          <button class="seg-btn active" id="scope-month" onclick="setScope('month')">30D BILLING</button>
          <button class="seg-btn" id="scope-today" onclick="setScope('today')">TODAY</button>
        </div>
        <div class="rate-strip">
          <span class="rate-chip">RPM: <strong id="stat-rpm">0</strong></span>
          <span class="rate-chip">ERR: <strong id="stat-err">0%</strong></span>
        </div>
      </div>

      <!-- 4 HERO FUEL GAUGES -->
      <section class="gauges-grid">
        <div class="gauge-card egress">
          <div class="gauge-head">
            <span class="gauge-lbl">Supabase Egress</span>
            <span class="gauge-pct" id="g-egress-pct">0.0%</span>
          </div>
          <div class="gauge-val" id="g-egress-val">0 B</div>
          <div class="meter-track"><div class="meter-fill" id="g-egress-bar"></div></div>
          <div class="gauge-sub" id="g-egress-sub">of 5.00 GB free cap</div>
        </div>

        <div class="gauge-card shield">
          <div class="gauge-head">
            <span class="gauge-lbl">Edge Shield Saved</span>
            <span class="gauge-pct" id="g-shield-pct">0% HIT</span>
          </div>
          <div class="gauge-val" id="g-shield-val">0 B</div>
          <div class="meter-track"><div class="meter-fill" id="g-shield-bar"></div></div>
          <div class="gauge-sub" id="g-shield-sub">0 shielded / 0 origin</div>
        </div>

        <div class="gauge-card funcs">
          <div class="gauge-head">
            <span class="gauge-lbl">Edge Functions</span>
            <span class="gauge-pct" id="g-fn-pct">0.0%</span>
          </div>
          <div class="gauge-val" id="g-fn-val">0</div>
          <div class="meter-track"><div class="meter-fill" id="g-fn-bar"></div></div>
          <div class="gauge-sub" id="g-fn-sub">of 500,000 / month</div>
        </div>

        <div class="gauge-card ops">
          <div class="gauge-head">
            <span class="gauge-lbl">Total Requests</span>
            <span class="gauge-pct" id="g-ops-pct">AVG 0ms</span>
          </div>
          <div class="gauge-val" id="g-ops-val">0</div>
          <div class="meter-track"><div class="meter-fill" id="g-ops-bar" style="width: 100%"></div></div>
          <div class="gauge-sub" id="g-ops-sub">REST + RPC + Auth + Media</div>
        </div>
      </section>

      <div class="desktop-grid">
        <!-- LEFT / VIEW 1: LIVE RADAR -->
        <section class="view-section active" id="view-radar">
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">Traffic Mix By Layer</div>
              <span style="font-family:var(--mono);font-size:10px;color:var(--dim);" id="mix-total-lbl">0 reqs</span>
            </div>
            <div class="mix-bar" id="mix-bar"></div>
            <div class="mix-legend" id="mix-legend"></div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">Live Flight Strip</div>
              <span style="font-family:var(--mono);font-size:10px;color:var(--muted);" id="pkt-count-lbl">0 packets</span>
            </div>
            <div class="chip-row" id="cat-filters">
              <button class="chip active" onclick="setFilter('all', this)">ALL</button>
              <button class="chip" onclick="setFilter('origin', this)">ORIGIN ONLY</button>
              <button class="chip" onclick="setFilter('hit', this)">EDGE SHIELD</button>
              <button class="chip" onclick="setFilter('rpc', this)">RPC</button>
              <button class="chip" onclick="setFilter('rest', this)">REST</button>
              <button class="chip" onclick="setFilter('function', this)">FUNCTIONS</button>
              <button class="chip" onclick="setFilter('storage', this)">STORAGE</button>
              <button class="chip" onclick="setFilter('err', this)">ERRORS</button>
            </div>
            <div class="flight-list" id="flight-list">
              <div class="empty-msg">Listening for live student requests through LinkUp Gateway...</div>
            </div>
          </div>
        </section>

        <!-- RIGHT / VIEWS 2 & 3 -->
        <div style="display:flex;flex-direction:column;gap:12px;">
          <section class="view-section" id="view-offenders">
            <div class="panel">
              <div class="panel-head">
                <div class="panel-title">Top Offenders</div>
                <div class="seg-group">
                  <button class="seg-btn active" id="sort-bytes" onclick="setSort('bytes')">BYTES</button>
                  <button class="seg-btn" id="sort-reqs" onclick="setSort('reqs')">CALLS</button>
                  <button class="seg-btn" id="sort-errs" onclick="setSort('errs')">ERRORS</button>
                </div>
              </div>
              <div class="offender-list" id="offender-list">
                <div class="empty-msg">No route data collected yet.</div>
              </div>
            </div>
          </section>

          <section class="view-section" id="view-charts">
            <div class="panel">
              <div class="panel-head">
                <div class="panel-title">24H Burn Timeline</div>
                <div style="display:flex;gap:10px;font-family:var(--mono);font-size:10px;color:var(--muted);">
                  <span><span style="color:var(--green);">■</span> Shield</span>
                  <span><span style="color:var(--amber);">■</span> Origin</span>
                </div>
              </div>
              <div class="chart-wrap" id="hourly-chart"></div>
            </div>
          </section>
        </div>
      </div>
    </main>

    <!-- MOBILE BOTTOM TAB BAR -->
    <nav class="mobile-nav">
      <button class="nav-btn active" id="nav-radar" onclick="switchMobileTab('radar')">
        <span>📡</span><span>RADAR</span>
      </button>
      <button class="nav-btn" id="nav-offenders" onclick="switchMobileTab('offenders')">
        <span>🔥</span><span>OFFENDERS</span>
      </button>
      <button class="nav-btn" id="nav-charts" onclick="switchMobileTab('charts')">
        <span>📈</span><span>TIMELINE</span>
      </button>
    </nav>
  </div>

  <script>
    const SUPABASE_EGRESS_CAP = 5 * 1024 * 1024 * 1024;
    const SUPABASE_FN_CAP = 500000;
    const CAT_COLORS = {
      rest: '#38bdf8',
      rpc: '#42d7b8',
      function: '#a855f7',
      storage: '#f59e0b',
      auth: '#ec4899',
      realtime: '#10b981'
    };

    let state = {
      scope: 'month',
      sort: 'bytes',
      filter: 'all',
      isLive: true,
      snapshot: null,
      packets: [],
      authRequired: ${authRequired ? 'true' : 'false'},
      key: new URLSearchParams(location.search).get('key') || localStorage.getItem('linkup_mc_key') || ''
    };
    let es = null;

    function esc(s) {
      return String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&','<':'<','>':'>','"':'"' }[c]));
    }

    function fmtBytes(b) {
      b = Number(b) || 0;
      if (b < 1024) return b + ' B';
      if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
      if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
      return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }

    function fmtNum(n) {
      n = Number(n) || 0;
      if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
      if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
      return String(n);
    }

    function authQs(extra = '') {
      const p = new URLSearchParams();
      if (state.key) p.set('key', state.key);
      if (extra) {
        const ep = new URLSearchParams(extra);
        ep.forEach((v, k) => p.set(k, v));
      }
      const s = p.toString();
      return s ? '?' + s : '';
    }

    function submitAuthKey() {
      const val = document.getElementById('lock-key-input').value.trim();
      if (!val) return;
      state.key = val;
      localStorage.setItem('linkup_mc_key', val);
      connectStream();
    }

    function switchMobileTab(tab) {
      ['radar', 'offenders', 'charts'].forEach(t => {
        document.getElementById('view-' + t).classList.toggle('active', t === tab);
        document.getElementById('nav-' + t).classList.toggle('active', t === tab);
      });
    }

    function setScope(s) {
      state.scope = s;
      document.getElementById('scope-month').classList.toggle('active', s === 'month');
      document.getElementById('scope-today').classList.toggle('active', s === 'today');
      renderSnapshot();
    }

    function setSort(s) {
      state.sort = s;
      ['bytes', 'reqs', 'errs'].forEach(k => {
        document.getElementById('sort-' + k).classList.toggle('active', k === s);
      });
      renderOffenders();
    }

    function setFilter(f, btn) {
      state.filter = f;
      document.querySelectorAll('#cat-filters .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderFlightList();
    }

    function toggleLive() {
      state.isLive = !state.isLive;
      const btn = document.getElementById('btn-live');
      btn.classList.toggle('active', state.isLive);
      btn.textContent = state.isLive ? 'LIVE' : 'PAUSED';
      if (state.isLive) renderFlightList();
    }

    function renderSnapshot() {
      const snap = state.snapshot;
      if (!snap) return;

      const t = snap.totals || {};
      const isToday = state.scope === 'today';
      const reqTotal = isToday ? (t.todayReq || 0) : (t.reqTotal || 0);
      const reqOrigin = isToday ? (t.todayOrigin || 0) : (t.reqOrigin || 0);
      const reqHit = isToday ? (t.todayEdgeHit || 0) : (t.reqEdgeHit || 0);
      const bytesBurned = isToday ? (t.todayBytesBurned || 0) : (t.bytesBurned || 0);
      const bytesSaved = isToday ? (t.todayBytesSaved || 0) : (t.bytesSaved || 0);
      const fnOrigin = (snap.byCategory?.function?.origin || 0);
      const errCount = isToday ? (t.todayErrors || 0) : (t.errors || 0);

      // 1. Egress Gauge
      const egressPct = Math.min(100, (bytesBurned / SUPABASE_EGRESS_CAP) * 100);
      document.getElementById('g-egress-val').textContent = fmtBytes(bytesBurned);
      document.getElementById('g-egress-pct').textContent = egressPct.toFixed(2) + '%';
      document.getElementById('g-egress-bar').style.width = Math.max(egressPct > 0 ? 2 : 0, egressPct) + '%';
      document.getElementById('g-egress-sub').textContent = isToday ? 'today origin egress' : 'of 5.00 GB monthly cap';

      // 2. Shield Efficiency Gauge
      const cacheableDenom = reqOrigin + reqHit;
      const hitPct = cacheableDenom > 0 ? Math.round((reqHit / cacheableDenom) * 100) : 0;
      document.getElementById('g-shield-val').textContent = fmtBytes(bytesSaved);
      document.getElementById('g-shield-pct').textContent = hitPct + '% HIT';
      document.getElementById('g-shield-bar').style.width = hitPct + '%';
      document.getElementById('g-shield-sub').textContent = fmtNum(reqHit) + ' edge / ' + fmtNum(reqOrigin) + ' origin';

      // 3. Edge Functions Gauge
      const fnPct = Math.min(100, (fnOrigin / SUPABASE_FN_CAP) * 100);
      document.getElementById('g-fn-val').textContent = fmtNum(fnOrigin);
      document.getElementById('g-fn-pct').textContent = fnPct.toFixed(2) + '%';
      document.getElementById('g-fn-bar').style.width = Math.max(fnOrigin > 0 ? 2 : 0, fnPct) + '%';

      // 4. Total Ops & RPM
      const avgMs = reqTotal > 0 ? Math.round((t.totalMs || 0) / Math.max(1, t.reqTotal || 1)) : 0;
      document.getElementById('g-ops-val').textContent = fmtNum(reqTotal);
      document.getElementById('g-ops-pct').textContent = 'AVG ' + avgMs + 'ms';
      document.getElementById('g-ops-sub').textContent = 'Month: ' + (snap.monthKey || '--');

      const errPct = reqTotal > 0 ? ((errCount / reqTotal) * 100).toFixed(1) : '0';
      document.getElementById('stat-err').textContent = errPct + '%';
      document.getElementById('stat-rpm').textContent = String(snap.rpm || 0);

      renderCategoryMix(snap.byCategory || {});
      renderOffenders();
      renderHourly(snap.hourly || []);
    }

    function renderCategoryMix(cats) {
      const order = ['rest', 'rpc', 'function', 'storage', 'auth', 'realtime'];
      let total = 0;
      order.forEach(k => { total += (cats[k]?.req || 0); });
      document.getElementById('mix-total-lbl').textContent = fmtNum(total) + ' reqs';

      const barEl = document.getElementById('mix-bar');
      const legEl = document.getElementById('mix-legend');
      barEl.innerHTML = order.map(k => {
        const count = cats[k]?.req || 0;
        const pct = total > 0 ? (count / total) * 100 : 0;
        return pct > 0 ? '<div class="mix-seg" style="width:' + pct + '%;background:' + CAT_COLORS[k] + ';"></div>' : '';
      }).join('');

      legEl.innerHTML = order.map(k => {
        const item = cats[k] || { req: 0, bytesBurned: 0 };
        return '<div class="legend-item">' +
          '<div class="legend-top"><span class="legend-dot" style="background:' + CAT_COLORS[k] + '"></span>' + k + '</div>' +
          '<div class="legend-num">' + fmtNum(item.req) + '</div>' +
          '<div class="legend-bytes">' + fmtBytes(item.bytesBurned) + ' orig</div>' +
        '</div>';
      }).join('');
    }

    function renderOffenders() {
      const listEl = document.getElementById('offender-list');
      const routes = [...(state.snapshot?.routes || [])];
      if (routes.length === 0) {
        listEl.innerHTML = '<div class="empty-msg">No route data collected yet.</div>';
        return;
      }

      if (state.sort === 'bytes') routes.sort((a, b) => (b.bytesBurned || 0) - (a.bytesBurned || 0) || (b.req || 0) - (a.req || 0));
      else if (state.sort === 'reqs') routes.sort((a, b) => (b.req || 0) - (a.req || 0));
      else routes.sort((a, b) => (b.errors || 0) - (a.errors || 0) || (b.req || 0) - (a.req || 0));

      const top = routes.slice(0, 15);
      const maxMetric = Math.max(1, ...top.map(r => state.sort === 'bytes' ? (r.bytesBurned || 0) : state.sort === 'reqs' ? (r.req || 0) : (r.errors || 0)));

      listEl.innerHTML = top.map(r => {
        const metric = state.sort === 'bytes' ? (r.bytesBurned || 0) : state.sort === 'reqs' ? (r.req || 0) : (r.errors || 0);
        const pct = Math.min(100, Math.round((metric / maxMetric) * 100));
        const hitRate = r.req > 0 ? Math.round(((r.hit || 0) / r.req) * 100) : 0;
        const avg = r.req > 0 ? Math.round((r.totalMs || 0) / r.req) : 0;
        const rightLbl = state.sort === 'bytes' ? fmtBytes(r.bytesBurned) : state.sort === 'reqs' ? (r.req + ' calls') : (r.errors + ' errs');

        return '<div class="off-row">' +
          '<div class="off-top">' +
            '<span class="off-name">' + esc(r.label) + '</span>' +
            '<span class="off-val">' + esc(rightLbl) + '</span>' +
          '</div>' +
          '<div class="off-bar-bg"><div class="off-bar-fill" style="width:' + pct + '%"></div></div>' +
          '<div class="off-sub">' +
            '<span>' + r.req + ' calls • ' + hitRate + '% cached</span>' +
            '<span>' + avg + 'ms avg • ' + fmtBytes(r.bytesSaved) + ' saved</span>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    function renderHourly(hourly) {
      const el = document.getElementById('hourly-chart');
      if (!hourly || hourly.length === 0) {
        el.innerHTML = '<div class="empty-msg" style="width:100%;">Timeline builds automatically as traffic flows.</div>';
        return;
      }
      const maxReq = Math.max(1, ...hourly.map(h => (h.origin || 0) + (h.hit || 0)));
      el.innerHTML = hourly.map(h => {
        const oPct = Math.round(((h.origin || 0) / maxReq) * 130);
        const hPct = Math.round(((h.hit || 0) / maxReq) * 130);
        const hrLabel = (h.hour || '').slice(11, 13) || '--';
        return '<div class="h-col" title="' + esc(h.hour) + ': ' + (h.origin || 0) + ' origin / ' + (h.hit || 0) + ' shield">' +
          '<div class="h-stack">' +
            '<div class="h-orig" style="height:' + oPct + 'px"></div>' +
            '<div class="h-hit" style="height:' + hPct + 'px"></div>' +
          '</div>' +
          '<span class="h-lbl">' + esc(hrLabel) + '</span>' +
        '</div>';
      }).join('');
    }

    function matchesFilter(p) {
      const f = state.filter;
      if (f === 'all') return true;
      if (f === 'origin') return !p.isHit && p.category !== 'realtime';
      if (f === 'hit') return !!p.isHit;
      if (f === 'err') return Number(p.status) >= 400;
      return p.category === f;
    }

    function renderFlightList() {
      const el = document.getElementById('flight-list');
      const filtered = state.packets.filter(matchesFilter).slice(0, 80);
      document.getElementById('pkt-count-lbl').textContent = filtered.length + ' packets';

      if (filtered.length === 0) {
        el.innerHTML = '<div class="empty-msg">No matching packets in buffer yet.</div>';
        return;
      }

      el.innerHTML = filtered.map(p => {
        const isErr = Number(p.status) >= 400;
        const isWs = p.category === 'realtime' || p.status === 101;
        const cls = isErr ? 'is-err' : p.isHit ? 'is-hit' : isWs ? 'is-ws' : '';
        const shieldTag = isWs
          ? '<span class="tag tag-ws">WS</span>'
          : p.isHit
            ? '<span class="tag tag-hit">EDGE</span>'
            : '<span class="tag tag-orig">ORIGIN</span>';
        const statusTag = '<span class="tag ' + (isErr ? 'tag-err' : 'tag-ok') + '">' + p.status + '</span>';

        return '<div class="pkt ' + cls + '" onclick="this.classList.toggle(\\'expanded\\')">' +
          '<div class="pkt-top">' +
            '<span class="pkt-route">' + esc(p.method) + ' ' + esc(p.label) + '</span>' +
            '<div class="pkt-badges">' + shieldTag + statusTag + '</div>' +
          '</div>' +
          '<div class="pkt-meta">' +
            '<span>' + esc(p.time || '') + ' • ' + esc(p.cacheTag || '-') + '</span>' +
            '<span>' + (p.durationMs || 0) + 'ms • ' + fmtBytes(p.resBytes || 0) + '</span>' +
          '</div>' +
          '<div class="pkt-detail">' +
            '<strong>Path:</strong> ' + esc(p.path || '') + '<br/>' +
            '<strong>Req:</strong> ' + fmtBytes(p.reqBytes || 0) + ' | <strong>Res:</strong> ' + fmtBytes(p.resBytes || 0) +
          '</div>' +
        '</div>';
      }).join('');
    }

    async function resetTelemetry() {
      if (!confirm('Reset all Mission Control counters?')) return;
      await fetch('/mission-control/clear' + authQs(), { method: 'POST' });
      state.packets = [];
      renderFlightList();
    }

    function copyReport() {
      const btn = document.getElementById('btn-copy');
      const report = {
        capturedAt: new Date().toISOString(),
        totals: state.snapshot?.totals,
        byCategory: state.snapshot?.byCategory,
        topRoutes: (state.snapshot?.routes || []).slice(0, 15),
        recentPackets: state.packets.slice(0, 25)
      };
      navigator.clipboard?.writeText(JSON.stringify(report, null, 2)).then(() => {
        btn.textContent = 'OK!';
        setTimeout(() => { btn.textContent = 'COPY'; }, 1400);
      });
    }

    function connectStream() {
      if (es) { try { es.close(); } catch (e) {} }
      const dot = document.getElementById('conn-dot');
      const status = document.getElementById('conn-status');

      fetch('/mission-control/snapshot' + authQs()).then(async r => {
        if (r.status === 401) {
          document.getElementById('lock-screen').style.display = 'flex';
          if (state.key) document.getElementById('lock-err').style.display = 'block';
          dot.className = 'radar-dot err';
          status.textContent = 'Locked (Authorization Required)';
          return;
        }
        document.getElementById('lock-screen').style.display = 'none';
        const data = await r.json();
        state.snapshot = data.snapshot;
        state.packets = (data.recentEvents || []).slice().reverse();
        renderSnapshot();
        renderFlightList();

        es = new EventSource('/mission-control/stream' + authQs());
        es.onopen = () => {
          dot.className = 'radar-dot live';
          status.textContent = 'Live Gateway Radar Connected';
        };
        es.onerror = () => {
          dot.className = 'radar-dot err';
          status.textContent = 'Reconnecting to Telemetry Hub...';
        };
        es.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.snapshot) {
              state.snapshot = msg.snapshot;
              renderSnapshot();
            }
            if (Array.isArray(msg.events) && msg.events.length > 0) {
              for (const pkt of msg.events) {
                state.packets.unshift(pkt);
              }
              if (state.packets.length > 140) state.packets.length = 140;
              if (state.isLive) renderFlightList();
            }
          } catch (e) {}
        };
      }).catch(() => {
        dot.className = 'radar-dot err';
        status.textContent = 'Telemetry offline — retrying...';
        setTimeout(connectStream, 3000);
      });
    }

    connectStream();
  </script>
</body>
</html>`;
}