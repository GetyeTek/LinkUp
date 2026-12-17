import { escapeHtml } from './mathEngine.js';

const MATH_CONSTS = { pi: Math.PI, e: Math.E };
const MATH_FUNCS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  csc: x => 1 / Math.sin(x),
  sec: x => 1 / Math.cos(x),
  cot: x => 1 / Math.tan(x),
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  csch: x => 1 / Math.sinh(x),
  sech: x => 1 / Math.cosh(x),
  coth: x => 1 / Math.tanh(x),
  asinh: Math.asinh,
  acosh: Math.acosh,
  atanh: Math.atanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil
};

function tokenizeExpr(raw) {
  const s = String(raw || '').replace(/π/g, 'pi').replace(/\s+/g, '');
  const tokens = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      tokens.push({ type: 'num', val: parseFloat(s.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j++;
      const ident = s.slice(i, j);
      if (ident.toLowerCase() === 'x') {
        tokens.push({ type: 'var', val: 'x' });
      } else if (MATH_CONSTS[ident.toLowerCase()] !== undefined) {
        tokens.push({ type: 'num', val: MATH_CONSTS[ident.toLowerCase()] });
      } else if (ident.toLowerCase().startsWith('log_')) {
        const base = parseFloat(ident.slice(4));
        tokens.push({ type: 'fn', val: 'log_base', base: isNaN(base) ? 10 : base });
      } else if (MATH_FUNCS[ident.toLowerCase()]) {
        tokens.push({ type: 'fn', val: ident.toLowerCase() });
      } else {
        for (let k = 0; k < ident.length; k++) {
          const c = ident[k].toLowerCase();
          if (c === 'x') tokens.push({ type: 'var', val: 'x' });
          else if (MATH_CONSTS[c] !== undefined) tokens.push({ type: 'num', val: MATH_CONSTS[c] });
        }
      }
      i = j;
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    i++;
  }

  // Insert implicit multiplication (e.g. 2x, 3(x+1), 2sin(x), x(x-1))
  const expanded = [];
  for (let k = 0; k < tokens.length; k++) {
    const prev = expanded[expanded.length - 1];
    const cur = tokens[k];
    if (prev && cur) {
      const prevEndsVal = prev.type === 'num' || prev.type === 'var' || (prev.type === 'op' && prev.val === ')');
      const curStartsVal = cur.type === 'num' || cur.type === 'var' || cur.type === 'fn' || (cur.type === 'op' && cur.val === '(');
      if (prevEndsVal && curStartsVal) {
        expanded.push({ type: 'op', val: '*' });
      }
    }
    expanded.push(cur);
  }
  return expanded;
}

export function compileMathExpr(expr) {
  const tokens = tokenizeExpr(expr);
  if (!tokens.length) return () => NaN;

  return (xVal) => {
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseAddSub = () => {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek().val === '+' || peek().val === '-')) {
        const op = consume().val;
        const right = parseMulDiv();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = () => {
      let left = parseUnary();
      while (peek()?.type === 'op' && (peek().val === '*' || peek().val === '/')) {
        const op = consume().val;
        const right = parseUnary();
        left = op === '*' ? left * right : (right === 0 ? NaN : left / right);
      }
      return left;
    };

    const parseUnary = () => {
      if (peek()?.type === 'op' && (peek().val === '-' || peek().val === '+')) {
        const op = consume().val;
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePower();
    };

    const parsePower = () => {
      const base = parsePrimary();
      if (peek()?.type === 'op' && peek().val === '^') {
        consume();
        const exp = parseUnary();
        return Math.pow(base, exp);
      }
      return base;
    };

    const parsePrimary = () => {
      const t = peek();
      if (!t) return NaN;
      if (t.type === 'num') { consume(); return t.val; }
      if (t.type === 'var') { consume(); return xVal; }
      if (t.type === 'fn') {
        consume();
        let arg;
        if (peek()?.type === 'op' && peek().val === '(') {
          consume();
          arg = parseAddSub();
          if (peek()?.type === 'op' && peek().val === ')') consume();
        } else {
          arg = parseUnary();
        }
        if (t.val === 'log_base') {
          return (arg > 0 && t.base > 0 && t.base !== 1) ? (Math.log(arg) / Math.log(t.base)) : NaN;
        }
        return MATH_FUNCS[t.val] ? MATH_FUNCS[t.val](arg) : NaN;
      }
      if (t.type === 'op' && t.val === '(') {
        consume();
        const val = parseAddSub();
        if (peek()?.type === 'op' && peek().val === ')') consume();
        return val;
      }
      return NaN;
    };

    try {
      const res = parseAddSub();
      return Number.isFinite(res) ? res : NaN;
    } catch {
      return NaN;
    }
  };
}

function niceStep(span, targetTicks = 6) {
  const raw = Math.abs(span) / Math.max(2, targetTicks);
  const pow = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const norm = raw / pow;
  if (norm < 1.5) return 1 * pow;
  if (norm < 3.5) return 2 * pow;
  if (norm < 7.5) return 5 * pow;
  return 10 * pow;
}

function fmtTick(n) {
  if (Math.abs(n) < 1e-9) return '0';
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

export function renderPlotHtml(tok) {
  const W = 310, H = 200;
  const padL = 28, padR = 14, padT = 16, padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xr = Array.isArray(tok.xRange) && tok.xRange.length === 2 ? tok.xRange.map(Number) : [-5, 5];
  const yr = Array.isArray(tok.yRange) && tok.yRange.length === 2 ? tok.yRange.map(Number) : [-5, 5];
  const xMin = xr[0], xMax = xr[1] > xr[0] ? xr[1] : xr[0] + 10;
  const yMin = yr[0], yMax = yr[1] > yr[0] ? yr[1] : yr[0] + 10;
  const xSpan = xMax - xMin;
  const ySpan = yMax - yMin;

  const mapX = x => padL + ((x - xMin) / xSpan) * plotW;
  const mapY = y => padT + ((yMax - y) / ySpan) * plotH;
  const clipId = `mv-clip-${escapeHtml(tok.id || 'plot')}`;

  // Grid & Axes
  let gridSvg = '';
  const xStep = niceStep(xSpan, 6);
  const yStep = niceStep(ySpan, 5);
  const xStart = Math.ceil(xMin / xStep) * xStep;
  const yStart = Math.ceil(yMin / yStep) * yStep;

  const axisXZero = (xMin <= 0 && xMax >= 0) ? mapX(0) : padL;
  const axisYZero = (yMin <= 0 && yMax >= 0) ? mapY(0) : (padT + plotH);

  for (let gx = xStart; gx <= xMax + 1e-9; gx += xStep) {
    const px = mapX(gx);
    gridSvg += `<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${padT + plotH}" class="mv-plot-grid" />`;
    if (Math.abs(gx) > 1e-6 || xMin > 0 || xMax < 0) {
      gridSvg += `<text x="${px.toFixed(1)}" y="${Math.min(H - 6, axisYZero + 13).toFixed(1)}" text-anchor="middle" class="mv-plot-tick">${fmtTick(gx)}</text>`;
    }
  }
  for (let gy = yStart; gy <= yMax + 1e-9; gy += yStep) {
    const py = mapY(gy);
    gridSvg += `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${padL + plotW}" y2="${py.toFixed(1)}" class="mv-plot-grid" />`;
    if (Math.abs(gy) > 1e-6 || yMin > 0 || yMax < 0) {
      gridSvg += `<text x="${Math.max(22, axisXZero - 5).toFixed(1)}" y="${(py + 3).toFixed(1)}" text-anchor="end" class="mv-plot-tick">${fmtTick(gy)}</text>`;
    }
  }

  let axesSvg = '';
  if (yMin <= 0 && yMax >= 0) {
    axesSvg += `<line x1="${padL}" y1="${axisYZero.toFixed(1)}" x2="${padL + plotW}" y2="${axisYZero.toFixed(1)}" class="mv-plot-axis" />`;
    if (tok.xLabel) {
      axesSvg += `<text x="${padL + plotW - 2}" y="${Math.max(padT + 10, axisYZero - 5).toFixed(1)}" text-anchor="end" class="mv-plot-axis-lbl">${escapeHtml(tok.xLabel)}</text>`;
    }
  }
  if (xMin <= 0 && xMax >= 0) {
    axesSvg += `<line x1="${axisXZero.toFixed(1)}" y1="${padT}" x2="${axisXZero.toFixed(1)}" y2="${padT + plotH}" class="mv-plot-axis" />`;
    if (tok.yLabel) {
      axesSvg += `<text x="${Math.min(W - 8, axisXZero + 6).toFixed(1)}" y="${padT + 10}" class="mv-plot-axis-lbl">${escapeHtml(tok.yLabel)}</text>`;
    }
  }

  // Shaded Integral Areas & Riemann Rectangles
  let areasSvg = '';
  (tok.areas || []).forEach(ar => {
    const fnU = compileMathExpr(ar.upper || '0');
    const fnL = compileMathExpr(ar.lower || '0');
    const a = Number(ar.from ?? xMin);
    const b = Number(ar.to ?? xMax);
    const color = ar.color || '#10b981';
    const tidAttr = ar.id ? `data-tid="${escapeHtml(ar.id)}"` : '';
    let inner = '';

    if (ar.riemannN && ar.riemannN > 0) {
      const n = Math.min(40, Math.max(1, parseInt(ar.riemannN, 10)));
      const dx = (b - a) / n;
      const mode = ar.riemannMode || 'lower';
      for (let i = 0; i < n; i++) {
        const x0 = a + i * dx;
        const x1 = x0 + dx;
        let sampleX = (x0 + x1) * 0.5;
        if (mode === 'left') sampleX = x0;
        else if (mode === 'right') sampleX = x1;
        else if (mode === 'lower' || mode === 'upper') {
          const y0 = fnU(x0), y1 = fnU(x1);
          sampleX = mode === 'lower' ? (y0 <= y1 ? x0 : x1) : (y0 >= y1 ? x0 : x1);
        }
        const yTop = fnU(sampleX);
        const yBot = fnL(sampleX);
        if (!isNaN(yTop) && !isNaN(yBot)) {
          const rx = mapX(Math.min(x0, x1));
          const rw = Math.abs(mapX(x1) - mapX(x0));
          const py1 = mapY(yTop);
          const py2 = mapY(yBot);
          inner += `<rect x="${rx.toFixed(1)}" y="${Math.min(py1, py2).toFixed(1)}" width="${Math.max(1, rw).toFixed(1)}" height="${Math.max(1, Math.abs(py2 - py1)).toFixed(1)}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.1" />`;
        }
      }
    } else {
      const N = 80;
      const topPts = [];
      const botPts = [];
      for (let i = 0; i <= N; i++) {
        const x = a + (b - a) * (i / N);
        const yu = fnU(x);
        const yl = fnL(x);
        if (!isNaN(yu) && !isNaN(yl)) {
          topPts.push(`${mapX(x).toFixed(1)},${mapY(yu).toFixed(1)}`);
          botPts.unshift(`${mapX(x).toFixed(1)},${mapY(yl).toFixed(1)}`);
        }
      }
      if (topPts.length > 1) {
        inner += `<polygon points="${topPts.concat(botPts).join(' ')}" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-opacity="0.55" stroke-width="1" />`;
      }
    }
    areasSvg += `<g class="mv-svg-item" ${tidAttr}>${inner}</g>`;
  });

  // Asymptotes
  let asymSvg = '';
  (tok.asymptotes || []).forEach(as => {
    const color = as.color || '#f59e0b';
    const tidAttr = as.id ? `data-tid="${escapeHtml(as.id)}"` : '';
    let lineHtml = '';
    if (as.kind === 'vertical') {
      const px = mapX(Number(as.at));
      lineHtml = `<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${padT + plotH}" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 4" />`;
      if (as.label) {
        lineHtml += `<text x="${Math.min(W - 10, px + 4).toFixed(1)}" y="${padT + 12}" fill="${color}" class="mv-plot-lbl">${escapeHtml(as.label)}</text>`;
      }
    } else if (as.kind === 'horizontal') {
      const py = mapY(Number(as.at));
      lineHtml = `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${padL + plotW}" y2="${py.toFixed(1)}" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 4" />`;
      if (as.label) {
        lineHtml += `<text x="${padL + 6}" y="${Math.max(padT + 10, py - 4).toFixed(1)}" fill="${color}" class="mv-plot-lbl">${escapeHtml(as.label)}</text>`;
      }
    } else if (as.kind === 'oblique' && as.expr) {
      const fn = compileMathExpr(as.expr);
      const y1 = fn(xMin), y2 = fn(xMax);
      if (!isNaN(y1) && !isNaN(y2)) {
        lineHtml = `<line x1="${mapX(xMin).toFixed(1)}" y1="${mapY(y1).toFixed(1)}" x2="${mapX(xMax).toFixed(1)}" y2="${mapY(y2).toFixed(1)}" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 4" />`;
      }
    }
    asymSvg += `<g class="mv-svg-item" ${tidAttr}>${lineHtml}</g>`;
  });

  // Curves (sampled safely across discontinuities)
  let curvesSvg = '';
  (tok.curves || []).forEach(cv => {
    const fn = compileMathExpr(cv.expr);
    const dMin = Array.isArray(cv.domain) ? Math.max(xMin, Number(cv.domain[0])) : xMin;
    const dMax = Array.isArray(cv.domain) ? Math.min(xMax, Number(cv.domain[1])) : xMax;
    const N = 200;
    const segments = [];
    let curSeg = [];
    let prevY = null;

    for (let i = 0; i <= N; i++) {
      const x = dMin + (dMax - dMin) * (i / N);
      const y = fn(x);
      if (isNaN(y) || !Number.isFinite(y) || Math.abs(y) > (Math.abs(yMax - yMin) * 4 + 20)) {
        if (curSeg.length > 1) segments.push(curSeg);
        curSeg = [];
        prevY = null;
        continue;
      }
      if (prevY !== null && Math.abs(y - prevY) > ySpan * 0.72) {
        if (curSeg.length > 1) segments.push(curSeg);
        curSeg = [];
      }
      curSeg.push([mapX(x), mapY(y)]);
      prevY = y;
    }
    if (curSeg.length > 1) segments.push(curSeg);

    const dStr = segments
      .map(seg => `M ${seg.map(pt => `${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(' L ')}`)
      .join(' ');
    const color = cv.color || '#38bdf8';
    const dashAttr = cv.dashed ? 'stroke-dasharray="6 4"' : '';
    const curveCls = cv.dashed ? 'mv-svg-item' : 'mv-plot-curve';
    const pathLenAttr = cv.dashed ? '' : 'pathLength="1"';
    const tidAttr = cv.id ? `data-tid="${escapeHtml(cv.id)}"` : '';
    const labelHtml = (cv.label && segments[0]?.length)
      ? `<text x="${Math.min(padL + plotW - 14, segments[segments.length - 1][segments[segments.length - 1].length - 1][0]).toFixed(1)}" y="${Math.max(padT + 12, Math.min(padT + plotH - 6, segments[segments.length - 1][segments[segments.length - 1].length - 1][1] - 6)).toFixed(1)}" fill="${color}" class="mv-plot-lbl">${escapeHtml(cv.label)}</text>`
      : '';

    curvesSvg += `<g class="mv-svg-item" ${tidAttr}><path class="${curveCls}" ${pathLenAttr} d="${dStr}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" ${dashAttr} />${labelHtml}</g>`;
  });

  // Conic Sections (Circles, Ellipses, Horizontal/Vertical Parabolas, Hyperbolas + Axis Rotation)
  let conicsSvg = '';
  (tok.conics || []).forEach(cn => {
    const kind = cn.kind || 'circle';
    const cx = Number(cn.cx ?? cn.h ?? 0);
    const cy = Number(cn.cy ?? cn.k ?? 0);
    const theta = ((Number(cn.angle) || 0) * Math.PI) / 180;
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    const rotPt = (lx, ly) => [cx + lx * cosT - ly * sinT, cy + lx * sinT + ly * cosT];
    const color = cn.color || '#38bdf8';
    const dashAttr = cn.dashed ? 'stroke-dasharray="5 4"' : '';
    const curveCls = cn.dashed ? 'mv-svg-item' : 'mv-plot-curve';
    const pathLenAttr = cn.dashed ? '' : 'pathLength="1"';
    const tidAttr = cn.id ? `data-tid="${escapeHtml(cn.id)}"` : '';
    const paths = [];
    let extraHtml = '';

    if (kind === 'circle' || kind === 'ellipse') {
      const rx = Number(kind === 'circle' ? (cn.r ?? 1) : (cn.rx ?? cn.a ?? 2));
      const ry = Number(kind === 'circle' ? (cn.r ?? 1) : (cn.ry ?? cn.b ?? 1));
      const N = 140;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = (2 * Math.PI * i) / N;
        const [wx, wy] = rotPt(rx * Math.cos(t), ry * Math.sin(t));
        pts.push(`${mapX(wx).toFixed(1)} ${mapY(wy).toFixed(1)}`);
      }
      paths.push(`M ${pts.join(' L ')} Z`);
    } else if (kind === 'parabola') {
      const p = Number(cn.p ?? 1) || 1;
      const dir = cn.dir || 'up';
      const maxSpan = Number(cn.span) || Math.max(xSpan, ySpan) * 1.2;
      const lim = Math.sqrt(Math.max(4, Math.abs(4 * p * maxSpan)));
      const N = 140;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = -lim + (2 * lim * i) / N;
        const v = (t * t) / (4 * p);
        let lx = t, ly = v;
        if (dir === 'down') { lx = t; ly = -v; }
        else if (dir === 'right') { lx = v; ly = t; }
        else if (dir === 'left') { lx = -v; ly = t; }
        const [wx, wy] = rotPt(lx, ly);
        pts.push(`${mapX(wx).toFixed(1)} ${mapY(wy).toFixed(1)}`);
      }
      paths.push(`M ${pts.join(' L ')}`);
    } else if (kind === 'hyperbola') {
      const a = Number(cn.a ?? 1) || 1;
      const b = Number(cn.b ?? 1) || 1;
      const isVert = cn.dir === 'vertical';
      const tMax = 2.6;
      const N = 80;
      [-1, 1].forEach(sign => {
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const t = -tMax + (2 * tMax * i) / N;
          const u = sign * a * Math.cosh(t);
          const v = b * Math.sinh(t);
          const [wx, wy] = isVert ? rotPt(v, u) : rotPt(u, v);
          pts.push(`${mapX(wx).toFixed(1)} ${mapY(wy).toFixed(1)}`);
        }
        paths.push(`M ${pts.join(' L ')}`);
      });
      if (cn.showAsymptotes) {
        const slope = isVert ? (a / b) : (b / a);
        const S = Math.max(xSpan, ySpan) * 1.3;
        [slope, -slope].forEach(sl => {
          const [xA, yA] = rotPt(-S, -S * sl);
          const [xB, yB] = rotPt(S, S * sl);
          extraHtml += `<line x1="${mapX(xA).toFixed(1)}" y1="${mapY(yA).toFixed(1)}" x2="${mapX(xB).toFixed(1)}" y2="${mapY(yB).toFixed(1)}" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="5 4" opacity="0.75" />`;
        });
      }
    }

    const pathsHtml = paths.map(d =>
      `<path class="${curveCls}" ${pathLenAttr} d="${d}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linecap="round" ${dashAttr} />`
    ).join('');
    conicsSvg += `<g class="mv-svg-item" ${tidAttr}>${extraHtml}${pathsHtml}</g>`;
  });

  // Coordinate Segments, Vectors (Argand Plane), Chords & Rotated Axes
  let segsSvg = '';
  let segDefs = '';
  (tok.segments || []).forEach((seg, sIdx) => {
    const p1 = Array.isArray(seg.from) ? seg.from : [0, 0];
    const p2 = Array.isArray(seg.to) ? seg.to : [1, 1];
    const px1 = mapX(Number(p1[0])), py1 = mapY(Number(p1[1]));
    const px2 = mapX(Number(p2[0])), py2 = mapY(Number(p2[1]));
    const color = seg.color || '#a78bfa';
    const dash = seg.dashed ? 'stroke-dasharray="5 4"' : '';
    const tidAttr = seg.id ? `data-tid="${escapeHtml(seg.id)}"` : '';
    let markerAttr = '';
    if (seg.arrow) {
      const mId = `mv-seg-arr-${escapeHtml(tok.id || 'p')}-${sIdx}`;
      segDefs += `<marker id="${mId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="${color}" /></marker>`;
      markerAttr = `marker-end="url(#${mId})"`;
    }
    const lbl = seg.label
      ? `<text x="${((px1 + px2) * 0.5 + 6).toFixed(1)}" y="${((py1 + py2) * 0.5 - 6).toFixed(1)}" fill="${color}" class="mv-plot-lbl">${escapeHtml(seg.label)}</text>`
      : '';
    segsSvg += `<g class="mv-svg-item" ${tidAttr}><line x1="${px1.toFixed(1)}" y1="${py1.toFixed(1)}" x2="${px2.toFixed(1)}" y2="${py2.toFixed(1)}" stroke="${color}" stroke-width="2.1" stroke-linecap="round" ${dash} ${markerAttr} />${lbl}</g>`;
  });

  // Points & Discontinuity Holes
  let pointsSvg = '';
  (tok.points || []).forEach(pt => {
    const px = mapX(Number(pt.x));
    const py = mapY(Number(pt.y));
    const color = pt.color || '#fb7185';
    const fill = pt.open ? '#0d101b' : color;
    const tidAttr = pt.id ? `data-tid="${escapeHtml(pt.id)}"` : '';
    const lbl = pt.label
      ? `<text x="${Math.min(W - 8, px + 6).toFixed(1)}" y="${Math.max(padT + 10, py - 6).toFixed(1)}" fill="${color}" class="mv-plot-lbl">${escapeHtml(pt.label)}</text>`
      : '';
    pointsSvg += `<g class="mv-svg-item" ${tidAttr}><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.2" fill="${fill}" stroke="${color}" stroke-width="2" />${lbl}</g>`;
  });

  const tidRoot = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
  const titleHtml = tok.title ? `<div class="mv-plot-title mv-mono">${escapeHtml(tok.title)}</div>` : '';

  return `<div class="mv-math-token mv-math-plot" ${tidRoot}>${titleHtml}<svg class="mv-plot-svg" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" /></clipPath>${segDefs}</defs>${gridSvg}${axesSvg}<g clip-path="url(#${clipId})">${areasSvg}${asymSvg}${curvesSvg}${conicsSvg}${segsSvg}</g>${pointsSvg}</svg></div>`;
}

export function renderNumberLineHtml(tok) {
  const W = 310, H = 76;
  const padL = 22, padR = 22, lineY = 38;
  const xr = Array.isArray(tok.range) && tok.range.length === 2 ? tok.range.map(Number) : [-5, 5];
  const xMin = xr[0], xMax = xr[1] > xr[0] ? xr[1] : xr[0] + 10;
  const mapX = x => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);

  let ticksSvg = '';
  const ticks = Array.isArray(tok.ticks) && tok.ticks.length
    ? tok.ticks.map(Number)
    : (() => {
        const step = niceStep(xMax - xMin, 6);
        const arr = [];
        for (let v = Math.ceil(xMin / step) * step; v <= xMax + 1e-9; v += step) arr.push(v);
        return arr;
      })();

  ticks.forEach(tv => {
    const px = mapX(tv);
    ticksSvg += `<line x1="${px.toFixed(1)}" y1="${lineY - 4}" x2="${px.toFixed(1)}" y2="${lineY + 4}" stroke="#94a3b8" stroke-width="1.4" />`;
    ticksSvg += `<text x="${px.toFixed(1)}" y="${lineY + 18}" text-anchor="middle" class="mv-plot-tick">${fmtTick(tv)}</text>`;
  });

  let ivSvg = '';
  (tok.intervals || []).forEach(iv => {
    const color = iv.color || '#38bdf8';
    const tidAttr = iv.id ? `data-tid="${escapeHtml(iv.id)}"` : '';
    const x1 = iv.leftInf ? padL - 8 : mapX(Number(iv.from));
    const x2 = iv.rightInf ? W - padR + 8 : mapX(Number(iv.to));
    let parts = `<line x1="${x1.toFixed(1)}" y1="${lineY}" x2="${x2.toFixed(1)}" y2="${lineY}" stroke="${color}" stroke-width="4.2" stroke-linecap="round" />`;
    if (!iv.leftInf) {
      parts += `<circle cx="${x1.toFixed(1)}" cy="${lineY}" r="4.5" fill="${iv.leftOpen ? '#0d101b' : color}" stroke="${color}" stroke-width="2" />`;
    }
    if (!iv.rightInf) {
      parts += `<circle cx="${x2.toFixed(1)}" cy="${lineY}" r="4.5" fill="${iv.rightOpen ? '#0d101b' : color}" stroke="${color}" stroke-width="2" />`;
    }
    ivSvg += `<g class="mv-svg-item" ${tidAttr}>${parts}</g>`;
  });

  let ptsSvg = '';
  (tok.points || []).forEach(pt => {
    const px = mapX(Number(pt.x));
    const color = pt.color || '#fbbf24';
    const tidAttr = pt.id ? `data-tid="${escapeHtml(pt.id)}"` : '';
    const lbl = pt.label ? `<text x="${px.toFixed(1)}" y="${lineY - 11}" text-anchor="middle" fill="${color}" class="mv-plot-lbl">${escapeHtml(pt.label)}</text>` : '';
    ptsSvg += `<g class="mv-svg-item" ${tidAttr}><circle cx="${px.toFixed(1)}" cy="${lineY}" r="4.5" fill="${pt.open ? '#0d101b' : color}" stroke="${color}" stroke-width="2" />${lbl}</g>`;
  });

  const tidRoot = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
  return `<div class="mv-math-token mv-math-nl" ${tidRoot}><svg class="mv-nl-svg" viewBox="0 0 ${W} ${H}">
    <line x1="${padL - 10}" y1="${lineY}" x2="${W - padR + 10}" y2="${lineY}" stroke="#64748b" stroke-width="1.8" />
    <polyline points="${padL - 5},${lineY - 4} ${padL - 11},${lineY} ${padL - 5},${lineY + 4}" fill="none" stroke="#64748b" stroke-width="1.6" />
    <polyline points="${W - padR + 5},${lineY - 4} ${W - padR + 11},${lineY} ${W - padR + 5},${lineY + 4}" fill="none" stroke="#64748b" stroke-width="1.6" />
    ${ticksSvg}${ivSvg}${ptsSvg}
  </svg></div>`;
}

export function renderVennHtml(tok) {
  const W = 290, H = 190;
  const setsCount = tok.sets === 3 ? 3 : 2;
  const uid = escapeHtml(tok.id || `v${Math.floor(Math.random() * 10000)}`);
  const labels = Array.isArray(tok.labels) ? tok.labels : (setsCount === 3 ? ['A', 'B', 'C'] : ['A', 'B']);
  const cA = setsCount === 3 ? { x: 118, y: 82, r: 48 } : { x: 112, y: 98, r: 54 };
  const cB = setsCount === 3 ? { x: 172, y: 82, r: 48 } : { x: 178, y: 98, r: 54 };
  const cC = { x: 145, y: 126, r: 48 };

  const circleTag = (c, fill) => `<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="${fill}" />`;
  let masksDefs = '';
  let shadesSvg = '';

  const shadeList = Array.isArray(tok.shade) ? tok.shade : [];
  shadeList.forEach((entry, idx) => {
    const reg = typeof entry === 'string' ? entry : (entry?.region || '');
    const shId = typeof entry === 'object' && entry?.id ? entry.id : null;
    const color = (typeof entry === 'object' && entry?.color) ? entry.color : '#06b6d4';
    const maskId = `mv-vm-${uid}-${idx}`;
    let maskBody = `<rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="black" />`;

    if (reg === 'outside' || reg === 'U_only') {
      maskBody = `<rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="white" />${circleTag(cA, 'black')}${circleTag(cB, 'black')}${setsCount === 3 ? circleTag(cC, 'black') : ''}`;
    } else if (reg === 'A') {
      maskBody += circleTag(cA, 'white');
    } else if (reg === 'B') {
      maskBody += circleTag(cB, 'white');
    } else if (reg === 'C' && setsCount === 3) {
      maskBody += circleTag(cC, 'white');
    } else if (reg === 'A_only') {
      maskBody += `${circleTag(cA, 'white')}${circleTag(cB, 'black')}${setsCount === 3 ? circleTag(cC, 'black') : ''}`;
    } else if (reg === 'B_only') {
      maskBody += `${circleTag(cB, 'white')}${circleTag(cA, 'black')}${setsCount === 3 ? circleTag(cC, 'black') : ''}`;
    } else if (reg === 'C_only' && setsCount === 3) {
      maskBody += `${circleTag(cC, 'white')}${circleTag(cA, 'black')}${circleTag(cB, 'black')}`;
    } else if (reg === 'intersect' || reg === 'AB') {
      const interClip = `mv-vic-${uid}-${idx}`;
      masksDefs += `<clipPath id="${interClip}">${circleTag(cA, 'white')}</clipPath>`;
      maskBody += `<g clip-path="url(#${interClip})">${circleTag(cB, 'white')}</g>`;
    } else if (reg === 'union') {
      maskBody += `${circleTag(cA, 'white')}${circleTag(cB, 'white')}${setsCount === 3 ? circleTag(cC, 'white') : ''}`;
    } else if (reg === 'symdiff') {
      const interClip = `mv-vsd-${uid}-${idx}`;
      masksDefs += `<clipPath id="${interClip}">${circleTag(cA, 'white')}</clipPath>`;
      maskBody += `${circleTag(cA, 'white')}${circleTag(cB, 'white')}<g clip-path="url(#${interClip})">${circleTag(cB, 'black')}</g>`;
    } else if (reg === 'ABC' && setsCount === 3) {
      const c1 = `mv-vc1-${uid}-${idx}`, c2 = `mv-vc2-${uid}-${idx}`;
      masksDefs += `<clipPath id="${c1}">${circleTag(cA, 'white')}</clipPath><clipPath id="${c2}">${circleTag(cB, 'white')}</clipPath>`;
      maskBody += `<g clip-path="url(#${c1})"><g clip-path="url(#${c2})">${circleTag(cC, 'white')}</g></g>`;
    }

    masksDefs += `<mask id="${maskId}">${maskBody}</mask>`;
    const tidAttr = shId ? `data-tid="${escapeHtml(shId)}"` : '';
    shadesSvg += `<rect class="mv-svg-item" ${tidAttr} x="10" y="10" width="${W - 20}" height="${H - 20}" rx="10" fill="${color}" fill-opacity="0.34" mask="url(#${maskId})" />`;
  });

  const regCoords = setsCount === 3
    ? {
        A_only: [92, 68], B_only: [198, 68], C_only: [145, 152],
        intersect: [145, 76], AB: [145, 76], ABC: [145, 98], outside: [34, 165]
      }
    : {
        A_only: [84, 98], B_only: [206, 98], intersect: [145, 98], AB: [145, 98], outside: [34, 165]
      };

  let regsSvg = '';
  (tok.regions || []).forEach(r => {
    const pos = regCoords[r.region] || [145, 98];
    const tidAttr = r.id ? `data-tid="${escapeHtml(r.id)}"` : '';
    regsSvg += `<text class="mv-svg-item mv-venn-reg-text" ${tidAttr} x="${pos[0]}" y="${pos[1]}" text-anchor="middle" dominant-baseline="middle">${escapeHtml(r.text || '')}</text>`;
  });

  const tidRoot = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
  return `<div class="mv-math-token mv-math-venn" ${tidRoot}><svg class="mv-venn-svg" viewBox="0 0 ${W} ${H}">
    <defs>${masksDefs}</defs>
    <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="10" fill="rgba(15, 23, 42, 0.65)" stroke="rgba(148, 163, 184, 0.4)" stroke-width="1.5" />
    <text x="22" y="27" class="mv-venn-u">${escapeHtml(tok.universeLabel || 'U')}</text>
    ${shadesSvg}
    <circle cx="${cA.x}" cy="${cA.y}" r="${cA.r}" fill="none" stroke="#38bdf8" stroke-width="2" />
    <circle cx="${cB.x}" cy="${cB.y}" r="${cB.r}" fill="none" stroke="#f59e0b" stroke-width="2" />
    ${setsCount === 3 ? `<circle cx="${cC.x}" cy="${cC.y}" r="${cC.r}" fill="none" stroke="#34d399" stroke-width="2" />` : ''}
    <text x="${cA.x - 36}" y="${cA.y - cA.r + 14}" class="mv-venn-lbl" fill="#38bdf8">${escapeHtml(labels[0] || 'A')}</text>
    <text x="${cB.x + 28}" y="${cB.y - cB.r + 14}" class="mv-venn-lbl" fill="#f59e0b">${escapeHtml(labels[1] || 'B')}</text>
    ${setsCount === 3 ? `<text x="${cC.x}" y="${cC.y + cC.r + 13}" text-anchor="middle" class="mv-venn-lbl" fill="#34d399">${escapeHtml(labels[2] || 'C')}</text>` : ''}
    ${regsSvg}
  </svg></div>`;
}

export function renderSketchHtml(tok) {
  const vb = Array.isArray(tok.viewBox) && tok.viewBox.length === 2 ? tok.viewBox : [300, 185];
  const W = Number(vb[0]) || 300, H = Number(vb[1]) || 185;
  let body = '';

  (tok.shapes || []).forEach(sh => {
    const color = sh.color || '#38bdf8';
    const tidAttr = sh.id ? `data-tid="${escapeHtml(sh.id)}"` : '';
    const dash = sh.dashed ? 'stroke-dasharray="5 4"' : '';
    let el = '';
    if (sh.kind === 'line') {
      const x1 = Number(sh.x1), y1 = Number(sh.y1), x2 = Number(sh.x2), y2 = Number(sh.y2);
      el = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.2" stroke-linecap="round" ${dash} />`;
      if (sh.label) {
        const mx = (x1 + x2) * 0.5 + (Number(sh.lxOffset) || 0);
        const my = (y1 + y2) * 0.5 + (Number(sh.lyOffset) || -8);
        el += `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" fill="${color}" class="mv-plot-lbl">${escapeHtml(sh.label)}</text>`;
      }
    } else if (sh.kind === 'rect') {
      el = `<rect x="${Number(sh.x)}" y="${Number(sh.y)}" width="${Number(sh.w)}" height="${Number(sh.h)}" fill="${sh.fill || 'none'}" fill-opacity="0.2" stroke="${color}" stroke-width="2" ${dash} />`;
    } else if (sh.kind === 'circle') {
      el = `<circle cx="${Number(sh.cx)}" cy="${Number(sh.cy)}" r="${Number(sh.r)}" fill="${sh.fill || 'none'}" fill-opacity="0.2" stroke="${color}" stroke-width="2" ${dash} />`;
    } else if (sh.kind === 'cylinder') {
      const cx = Number(sh.cx) || 150, topY = Number(sh.topY) || 35, w = Number(sh.w) || 90, h = Number(sh.h) || 110;
      const rx = w * 0.5, ry = 13, botY = topY + h;
      el = `<ellipse cx="${cx}" cy="${topY}" rx="${rx}" ry="${ry}" fill="none" stroke="${color}" stroke-width="2" />
            <line x1="${cx - rx}" y1="${topY}" x2="${cx - rx}" y2="${botY}" stroke="${color}" stroke-width="2" />
            <line x1="${cx + rx}" y1="${topY}" x2="${cx + rx}" y2="${botY}" stroke="${color}" stroke-width="2" />
            <path d="M ${cx - rx} ${botY} A ${rx} ${ry} 0 0 0 ${cx + rx} ${botY}" fill="none" stroke="${color}" stroke-width="2" />`;
      if (sh.waterLevel) {
        const wy = botY - h * Math.max(0.05, Math.min(0.95, Number(sh.waterLevel)));
        el += `<ellipse cx="${cx}" cy="${wy.toFixed(1)}" rx="${rx}" ry="${ry}" fill="#38bdf8" fill-opacity="0.28" stroke="#38bdf8" stroke-width="1.5" />`;
      }
    } else if (sh.kind === 'text') {
      el = `<text x="${Number(sh.x)}" y="${Number(sh.y)}" text-anchor="middle" fill="${color}" class="mv-plot-lbl">${escapeHtml(sh.text || '')}</text>`;
    }
    body += `<g class="mv-svg-item" ${tidAttr}>${el}</g>`;
  });

  const tidRoot = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
  return `<div class="mv-math-token mv-math-sketch" ${tidRoot}><svg class="mv-sketch-svg" viewBox="0 0 ${W} ${H}">${body}</svg></div>`;
}