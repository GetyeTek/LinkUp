import { renderPlotHtml, renderNumberLineHtml, renderVennHtml, renderSketchHtml } from './mathPlotter.js';

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

export function extractCleanJsonString(rawText) {
  let s = String(rawText || '').trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) s = fenceMatch[1].trim();
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) s = s.slice(firstBrace, lastBrace + 1);
  return s;
}

export function collectTokenIds(tokens, outSet = new Set()) {
  if (!Array.isArray(tokens)) return outSet;
  tokens.forEach(tok => {
    if (!tok || typeof tok !== 'object') return;
    if (tok.id) outSet.add(String(tok.id));
    if (Array.isArray(tok.items)) collectTokenIds(tok.items, outSet);
    if (Array.isArray(tok.inner)) collectTokenIds(tok.inner, outSet);
    if (Array.isArray(tok.num)) collectTokenIds(tok.num, outSet);
    if (Array.isArray(tok.den)) collectTokenIds(tok.den, outSet);
    if (Array.isArray(tok.lower)) collectTokenIds(tok.lower, outSet);
    if (Array.isArray(tok.upper)) collectTokenIds(tok.upper, outSet);
    if (Array.isArray(tok.headers)) collectTokenIds(tok.headers, outSet);
    if (Array.isArray(tok.points)) collectTokenIds(tok.points, outSet);
    if (Array.isArray(tok.divisor)) collectTokenIds(tok.divisor, outSet);
    if (Array.isArray(tok.dividend)) collectTokenIds(tok.dividend, outSet);
    if (Array.isArray(tok.quotient)) collectTokenIds(tok.quotient, outSet);
    if (Array.isArray(tok.conclusion)) collectTokenIds(tok.conclusion, outSet);
    if (Array.isArray(tok.steps)) tok.steps.forEach(s => collectTokenIds(s, outSet));
    if (Array.isArray(tok.premises)) tok.premises.forEach(p => collectTokenIds(p, outSet));
    if (Array.isArray(tok.asymptotes)) collectTokenIds(tok.asymptotes, outSet);
    if (Array.isArray(tok.areas)) collectTokenIds(tok.areas, outSet);
    if (Array.isArray(tok.curves)) collectTokenIds(tok.curves, outSet);
    if (Array.isArray(tok.intervals)) collectTokenIds(tok.intervals, outSet);
    if (Array.isArray(tok.regions)) collectTokenIds(tok.regions, outSet);
    if (Array.isArray(tok.shapes)) collectTokenIds(tok.shapes, outSet);
    if (Array.isArray(tok.shade)) collectTokenIds(tok.shade, outSet);
    if (Array.isArray(tok.conics)) collectTokenIds(tok.conics, outSet);
    if (Array.isArray(tok.segments)) collectTokenIds(tok.segments, outSet);
    if (Array.isArray(tok.rows)) {
      tok.rows.forEach(row => {
        if (Array.isArray(row)) {
          row.forEach(cell => {
            if (Array.isArray(cell)) collectTokenIds(cell, outSet);
            else if (cell && typeof cell === 'object') collectTokenIds([cell], outSet);
          });
        } else if (row && typeof row === 'object') {
          if (Array.isArray(row.marks)) collectTokenIds(row.marks, outSet);
          if (Array.isArray(row.cuts)) collectTokenIds(row.cuts, outSet);
          if (Array.isArray(row.label)) collectTokenIds(row.label, outSet);
        }
      });
    }
  });
  return outSet;
}
function parseShorthandString(rawStr, eqCounter = null) {
  const s = String(rawStr ?? '').replace(/\$/g, '').trim();
  if (!s) return { text: '' };

  if (s === '=' && eqCounter) {
    eqCounter.eq = (eqCounter.eq || 0) + 1;
    return { id: `auto_eq_${eqCounter.eq}`, text: '=' };
  }

  let work = s;
  let exp;
  let sub;

  const hasMultiTerms = /\S\s+[+\-=×÷]\s+\S/.test(work);
  if (!hasMultiTerms) {
    const expParen = work.match(/\^\(([^()]+)\)$/);
    if (expParen) {
      exp = expParen[1].trim();
      work = work.slice(0, -expParen[0].length);
    } else {
      const expSimple = work.match(/\^([+-]?[a-zA-Z0-9πθ∞.]+)$/);
      if (expSimple && work.length > expSimple[0].length) {
        exp = expSimple[1].trim();
        work = work.slice(0, -expSimple[0].length);
      }
    }

    const subParen = work.match(/_\(([^()]+)\)$/);
    if (subParen) {
      sub = subParen[1].trim();
      work = work.slice(0, -subParen[0].length);
    } else {
      const subSimple = work.match(/_([a-zA-Z0-9]+)$/);
      if (subSimple && work.length > subSimple[0].length) {
        sub = subSimple[1].trim();
        work = work.slice(0, -subSimple[0].length);
      }
    }
  }

  const res = { text: work.trim() };
  if (sub !== undefined && sub !== '') res.sub = sub;
  if (exp !== undefined && exp !== '') res.exp = exp;
  return res;
}

function expandShorthandToken(tok, counterObj, eqCounter = null) {
  if (typeof tok === 'string' || typeof tok === 'number') {
    return parseShorthandString(String(tok), eqCounter);
  }
  if (!tok || typeof tok !== 'object') return tok;

  const toArr = (v) => (Array.isArray(v) ? v : (v !== undefined && v !== null ? [v] : []));

  if (!tok.type) {
    if (Array.isArray(tok.frac)) {
      const { frac, ...rest } = tok;
      return { ...rest, type: 'frac', num: toArr(frac[0]), den: toArr(frac[1]) };
    }
    if (tok.sqrt !== undefined) {
      const { sqrt, ...rest } = tok;
      return { ...rest, type: 'root', inner: toArr(sqrt) };
    }
    if (Array.isArray(tok.root)) {
      const { root, ...rest } = tok;
      return { ...rest, type: 'root', inner: root };
    }
    if (tok.cancelRoot !== undefined) {
      const expVal = tok.exp !== undefined ? String(tok.exp) : '2';
      return {
        id: tok.id || `auto_cr_${++counterObj.n}`,
        type: 'paren',
        exp: expVal,
        cutExp: true,
        ...(tok.accent ? { accent: true } : {}),
        inner: [{
          id: tok.rootId || `auto_crr_${++counterObj.n}`,
          type: 'root',
          ...(tok.index !== undefined ? { index: String(tok.index) } : {}),
          cutRadical: true,
          inner: toArr(tok.cancelRoot)
        }]
      };
    }
    if (tok.paren !== undefined) {
      const { paren, ...rest } = tok;
      return { ...rest, type: 'paren', inner: toArr(paren) };
    }
    if (tok.abs !== undefined) {
      const { abs, ...rest } = tok;
      return { ...rest, type: 'paren', variant: 'abs', inner: toArr(abs) };
    }
    if (tok.box !== undefined) {
      const { box, ...rest } = tok;
      return { ...rest, type: 'box', inner: toArr(box) };
    }
    if (tok.tight !== undefined) {
      const { tight, ...rest } = tok;
      return { ...rest, type: 'tight', items: toArr(tight) };
    }
    if (Array.isArray(tok.stack)) {
      const { stack, ...rest } = tok;
      return { ...rest, type: 'stack', brace: tok.brace || 'none', rows: stack.map(toArr) };
    }
    if (Array.isArray(tok.overline)) {
      const { overline, ...rest } = tok;
      return { ...rest, type: 'overline', inner: overline };
    }
    if (tok.move !== undefined && tok.text === undefined) {
      const { move, ...rest } = tok;
      const parsed = parseShorthandString(String(move), null);
      return {
        ...parsed,
        ...rest,
        role: tok.role || 'move',
        accent: tok.accent !== undefined ? tok.accent : true
      };
    }
    if (tok.new !== undefined && tok.text === undefined) {
      const { new: newText, ...rest } = tok;
      const parsed = parseShorthandString(String(newText), null);
      return {
        ...parsed,
        ...rest,
        role: tok.role || 'new',
        accent: tok.accent !== undefined ? tok.accent : true
      };
    }
    if (tok.t !== undefined && tok.text === undefined) {
      const { t, ...rest } = tok;
      const parsed = parseShorthandString(String(t), null);
      return { ...parsed, ...rest };
    }
    if (typeof tok.cut === 'string' && tok.text === undefined) {
      const { cut, into, ...rest } = tok;
      const parsed = parseShorthandString(cut, null);
      return {
        ...parsed,
        ...rest,
        cut: true,
        ...(into !== undefined ? { replaceWith: String(into) } : {})
      };
    }
  }

  return tok;
}

function sanitizeTokenTree(tok, pathLabel, counterObj, warnings, eqCounter = null) {
  const expanded = expandShorthandToken(tok, counterObj, eqCounter);
  if (!expanded || typeof expanded !== 'object') {
    warnings.push(`${pathLabel}: Skipped non-object token.`);
    return null;
  }
  const clean = { ...expanded };

  if (clean.type === 'tight') {
    clean.items = (Array.isArray(clean.items) ? clean.items : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter))
      .filter(Boolean);
    return clean.items.length ? clean : null;
  }
  if (clean.type === 'paren' || clean.type === 'box' || clean.type === 'root' || clean.type === 'sqrt' || clean.type === 'overline') {
    if (!clean.id) {
      clean.id = `auto_${++counterObj.n}`;
      warnings.push(`${pathLabel}: Auto-assigned ${clean.type} id.`);
    }
    clean.inner = (Array.isArray(clean.inner) ? clean.inner : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter))
      .filter(Boolean);
    if (clean.exp !== undefined) clean.exp = String(clean.exp).replace(/\$/g, '').trim();
    if (clean.sub !== undefined) clean.sub = String(clean.sub).replace(/\$/g, '').trim();
    if (clean.index !== undefined) clean.index = String(clean.index).replace(/\$/g, '').trim();
    if (clean.replaceWith !== undefined) clean.replaceWith = String(clean.replaceWith).trim();
    if (clean.replaceExpWith !== undefined) clean.replaceExpWith = String(clean.replaceExpWith).trim();
    return clean.inner.length ? clean : null;
  }
  if (clean.type === 'stack') {
    if (!clean.id) clean.id = `auto_stack_${++counterObj.n}`;
    clean.rows = (Array.isArray(clean.rows) ? clean.rows : [])
      .map(row => (Array.isArray(row) ? row : []).map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter)).filter(Boolean))
      .filter(r => r.length > 0);
    return clean.rows.length ? clean : null;
  }
  const normalizeCellInput = (val) => {
    if (Array.isArray(val)) return val.map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter)).filter(Boolean);
    if (val && typeof val === 'object') {
      const s = sanitizeTokenTree(val, pathLabel, counterObj, warnings, eqCounter);
      return s ? [s] : [];
    }
    if (val !== undefined && val !== null) {
      const s = sanitizeTokenTree(String(val), pathLabel, counterObj, warnings, eqCounter);
      return s ? [s] : [];
    }
    return [];
  };

  if (clean.type === 'matrix') {
    if (!clean.id) clean.id = `auto_mat_${++counterObj.n}`;
    if (clean.dividerCol !== undefined) {
      const dc = parseInt(clean.dividerCol, 10);
      clean.dividerCol = (!isNaN(dc) && dc > 0) ? dc : undefined;
    }
    clean.rows = (Array.isArray(clean.rows) ? clean.rows : [])
      .map(row => (Array.isArray(row) ? row : []).map(cell => normalizeCellInput(cell)))
      .filter(r => r.length > 0);
    return clean.rows.length ? clean : null;
  }
  if (clean.type === 'eval') {
    if (!clean.id) clean.id = `auto_eval_${++counterObj.n}`;
    clean.inner = normalizeCellInput(clean.inner);
    if (clean.lower !== undefined) clean.lower = normalizeCellInput(clean.lower);
    if (clean.upper !== undefined) clean.upper = normalizeCellInput(clean.upper);
    return clean.inner.length ? clean : null;
  }
  if (clean.type === 'table') {
    if (!clean.id) clean.id = `auto_tbl_${++counterObj.n}`;
    clean.headers = (Array.isArray(clean.headers) ? clean.headers : []).map(h => normalizeCellInput(h));
    clean.rows = (Array.isArray(clean.rows) ? clean.rows : [])
      .map(row => (Array.isArray(row) ? row : []).map(cell => normalizeCellInput(cell)))
      .filter(r => r.length > 0);
    return (clean.rows.length || clean.headers.length) ? clean : null;
  }
  if (clean.type === 'signchart') {
    if (!clean.id) clean.id = `auto_sc_${++counterObj.n}`;
    clean.points = (Array.isArray(clean.points) ? clean.points : [])
      .map(p => sanitizeTokenTree(p, pathLabel, counterObj, warnings, eqCounter))
      .filter(Boolean);
    clean.rows = (Array.isArray(clean.rows) ? clean.rows : [])
      .map(r => {
        if (!r || typeof r !== 'object') return null;
        const marks = (Array.isArray(r.marks) ? r.marks : [])
          .map(m => sanitizeTokenTree(m, pathLabel, counterObj, warnings, eqCounter))
          .filter(Boolean);
        const cuts = (Array.isArray(r.cuts) ? r.cuts : [])
          .map(c => sanitizeTokenTree(c, pathLabel, counterObj, warnings, eqCounter))
          .filter(Boolean);
        const label = Array.isArray(r.label) ? normalizeCellInput(r.label) : String(r.label || '');
        return { ...r, label, marks, cuts };
      })
      .filter(Boolean);
    return clean.points.length ? clean : null;
  }
  if (clean.type === 'longdiv') {
    if (!clean.id) clean.id = `auto_ld_${++counterObj.n}`;
    clean.divisor = normalizeCellInput(clean.divisor);
    clean.dividend = normalizeCellInput(clean.dividend);
    clean.quotient = normalizeCellInput(clean.quotient);
    clean.steps = (Array.isArray(clean.steps) ? clean.steps : []).map(s => normalizeCellInput(s)).filter(s => s.length > 0);
    return (clean.divisor.length && clean.dividend.length) ? clean : null;
  }
  if (clean.type === 'deduction') {
    if (!clean.id) clean.id = `auto_ded_${++counterObj.n}`;
    clean.premises = (Array.isArray(clean.premises) ? clean.premises : []).map(p => normalizeCellInput(p)).filter(p => p.length > 0);
    clean.conclusion = normalizeCellInput(clean.conclusion);
    return (clean.premises.length && clean.conclusion.length) ? clean : null;
  }
  if (clean.type === 'plot' || clean.type === 'numberline' || clean.type === 'venn' || clean.type === 'sketch') {
    if (!clean.id) clean.id = `auto_vis_${++counterObj.n}`;
    return clean;
  }
  if (clean.type === 'bigop') {
    if (!clean.id) clean.id = `auto_op_${++counterObj.n}`;
    clean.op = String(clean.op || '∑').trim();
    if (Array.isArray(clean.lower)) {
      clean.lower = clean.lower.map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter)).filter(Boolean);
    }
    if (Array.isArray(clean.upper)) {
      clean.upper = clean.upper.map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter)).filter(Boolean);
    }
    return clean;
  }
  if (clean.type === 'frac') {
    if (!clean.id) clean.id = `auto_frac_${++counterObj.n}`;
    clean.num = (Array.isArray(clean.num) ? clean.num : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter))
      .filter(Boolean);
    clean.den = (Array.isArray(clean.den) ? clean.den : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, eqCounter))
      .filter(Boolean);
    return (clean.num.length && clean.den.length) ? clean : null;
  }
  if (clean.type === 'hold' || clean.type === 'drop') {
    if (!clean.id) clean.id = `auto_hd_${++counterObj.n}`;
    clean.text = String(clean.text ?? '');
    return clean;
  }
  if (!clean.id) {
    clean.id = `auto_t_${++counterObj.n}`;
    warnings.push(`${pathLabel}: Auto-assigned id for "${clean.text}".`);
  }
  if (clean.text === undefined || clean.text === null) {
    warnings.push(`${pathLabel}: Empty token text replaced.`);
    clean.text = '';
  }
  clean.text = String(clean.text).replace(/\$/g, '').trim();
  if (clean.exp !== undefined) clean.exp = String(clean.exp).replace(/\$/g, '').trim();
  if (clean.sub !== undefined) clean.sub = String(clean.sub).replace(/\$/g, '').trim();
  if (clean.into !== undefined && clean.replaceWith === undefined) {
    clean.replaceWith = String(clean.into).trim();
    delete clean.into;
  }
  if (clean.replaceWith !== undefined) clean.replaceWith = String(clean.replaceWith).trim();
  if (clean.replaceExpWith !== undefined) clean.replaceExpWith = String(clean.replaceExpWith).trim();
  return clean;
}
function validateDetailObj(detail, pathLabel, depth, counterObj, stats, warnings, errors) {
  if (!detail || typeof detail !== 'object' || !Array.isArray(detail.beats) || detail.beats.length === 0) {
    return undefined;
  }
  stats.details++;
  const cleanBeats = validateBeatList(detail.beats, new Set(), `${pathLabel}>`, depth + 1, counterObj, stats, warnings, errors);
  if (!cleanBeats.length) return undefined;
  const fallbackId = `branch_${pathLabel.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  return {
    id: detail.id ? String(detail.id) : fallbackId,
    title: String(detail.title || 'Detailed steps'),
    beats: cleanBeats
  };
}

function validateBeatList(rawBeats, initialPrevIds, prefix, depth, counterObj, stats, warnings, errors) {
  if (depth > 8) {
    warnings.push(`${prefix}: Max depth (8) reached.`);
    return [];
  }
  const out = [];
  let prevIdSet = new Set(initialPrevIds);

  rawBeats.forEach((beat, idx) => {
    const pathLabel = `${prefix}${idx + 1}`;
    if (!beat || typeof beat !== 'object') {
      errors.push(`Step ${pathLabel} is invalid.`);
      return;
    }

    if (beat.type === 'checkpoint') {
      const expArr = Array.isArray(beat.expected)
        ? beat.expected.map(String)
        : (beat.expected ? [String(beat.expected)] : ['']);
      out.push({
        id: beat.id ? String(beat.id) : `step_${pathLabel.replace(/[^a-zA-Z0-9_]/g, '_')}`,
        type: 'checkpoint',
        question: String(beat.question || 'መልሱ ስንት ነው?'),
        expected: expArr,
        hint: String(beat.hint || 'ቀደም ባለው ደረጃ ላይ ተመርኩዘህ አስብ!'),
        say: String(beat.say || beat.question || 'እስቲ አንተ ሞክረው!')
      });
      stats.totalNodes++;
      return;
    }

    let rawDetail = beat.detail;
    if (!rawDetail && Array.isArray(beat.children) && beat.children.length > 0) {
      rawDetail = { title: beat.label || 'Detailed steps', beats: beat.children };
    }

    if (Array.isArray(beat.frames) && beat.frames.length > 0) {
      const cleanFrames = [];
      let framePrevIds = new Set(prevIdSet);

      beat.frames.forEach((fr, fIdx) => {
        const fPath = `${pathLabel}.${fIdx + 1}`;
        const frameEq = { eq: 0 };
        const tokens = (Array.isArray(fr.tokens) ? fr.tokens : [])
          .map(t => sanitizeTokenTree(t, fPath, counterObj, warnings, frameEq))
          .filter(Boolean);
        if (!tokens.length) {
          errors.push(`Frame ${fPath} has no tokens.`);
          return;
        }

        const curIds = collectTokenIds(tokens);
        curIds.forEach(id => { if (framePrevIds.has(id)) stats.trackedIds++; });

        let highlightPrev = Array.isArray(fr.highlightPrev) ? fr.highlightPrev.map(String) : undefined;
        if (highlightPrev && framePrevIds.size > 0) {
          highlightPrev = highlightPrev.filter(id => framePrevIds.has(id));
        }

        let frDetail = fr.detail;
        if (!frDetail && Array.isArray(fr.children) && fr.children.length > 0) {
          frDetail = { title: fr.label || 'Detailed steps', beats: fr.children };
        }
        const cleanDetail = validateDetailObj(frDetail, fPath, depth, counterObj, stats, warnings, errors);

        cleanFrames.push({
          id: fr.id ? String(fr.id) : `frame_${fPath.replace(/[^a-zA-Z0-9_]/g, '_')}`,
          label: String(fr.label || `ደረጃ ${fPath}`),
          say: String(fr.say || fr.label || ''),
          ...(highlightPrev?.length ? { highlightPrev } : {}),
          ...(cleanDetail ? { detail: cleanDetail } : {}),
          tokens
        });
        stats.totalNodes++;
        framePrevIds = curIds;
      });

      if (!cleanFrames.length) return;
      out.push({
        id: beat.id ? String(beat.id) : `step_${pathLabel.replace(/[^a-zA-Z0-9_]/g, '_')}`,
        summaryLabel: String(beat.summaryLabel || cleanFrames.map(f => f.label).join(' / ')),
        ...(beat.isSolution || beat.is_solution ? { isSolution: true } : {}),
        frames: cleanFrames
      });
      prevIdSet = framePrevIds;
      return;
    }

    const beatEq = { eq: 0 };
    const tokens = (Array.isArray(beat.tokens) ? beat.tokens : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings, beatEq))
      .filter(Boolean);
    if (!tokens.length) {
      errors.push(`Step ${pathLabel} has no valid math tokens.`);
      return;
    }

    const curIds = collectTokenIds(tokens);
    curIds.forEach(id => { if (prevIdSet.has(id)) stats.trackedIds++; });

    let highlightPrev = Array.isArray(beat.highlightPrev) ? beat.highlightPrev.map(String) : undefined;
    if (highlightPrev && prevIdSet.size > 0) {
      highlightPrev = highlightPrev.filter(id => prevIdSet.has(id));
    }
    const cleanDetail = validateDetailObj(rawDetail, pathLabel, depth, counterObj, stats, warnings, errors);

    out.push({
      id: beat.id ? String(beat.id) : `step_${pathLabel.replace(/[^a-zA-Z0-9_]/g, '_')}`,
      label: String(beat.label || `ደረጃ ${pathLabel}`),
      say: String(beat.say || beat.label || ''),
      ...(beat.isSolution || beat.is_solution ? { isSolution: true } : {}),
      ...(highlightPrev?.length ? { highlightPrev } : {}),
      ...(cleanDetail ? { detail: cleanDetail } : {}),
      tokens
    });
    stats.totalNodes++;
    prevIdSet = curIds;
  });

  return out;
}

export function validateAndSanitizeLessonJSON(rawInput) {
  const warnings = [];
  const errors = [];
  let parsed = null;

  if (rawInput && typeof rawInput === 'object') {
    parsed = rawInput;
  } else {
    try {
      parsed = JSON.parse(extractCleanJsonString(rawInput));
    } catch (err) {
      return { ok: false, errors: [`JSON Parse Error: ${err.message}`], warnings, data: null };
    }
  }

  // Support both direct math JSON ({ beats }) and full DB/pipeline record ({ lesson_json, audio_url, cue_timeline })
  const mathBody = (parsed && !Array.isArray(parsed.beats) && parsed.lesson_json && typeof parsed.lesson_json === 'object')
    ? parsed.lesson_json
    : parsed;

  if (!mathBody || typeof mathBody !== 'object' || !Array.isArray(mathBody.beats) || !mathBody.beats.length) {
    return { ok: false, errors: ['Missing or empty "beats" array.'], warnings, data: null };
  }

  const counterObj = { n: 0 };
  const stats = { beats: 0, totalNodes: 0, details: 0, trackedIds: 0 };
  const cleanBeats = validateBeatList(mathBody.beats, new Set(), '', 0, counterObj, stats, warnings, errors);
  stats.beats = cleanBeats.length;

  if (!cleanBeats.length) {
    return { ok: false, errors: errors.length ? errors : ['No valid beats found.'], warnings, data: null };
  }

  const audioUrl = parsed.audio_url || mathBody.audio_url || null;
  const cueTimeline = Array.isArray(parsed.cue_timeline)
    ? parsed.cue_timeline
    : (Array.isArray(mathBody.cue_timeline) ? mathBody.cue_timeline : null);
  const wordTimestamps = Array.isArray(parsed.word_timestamps)
    ? parsed.word_timestamps
    : (Array.isArray(mathBody.word_timestamps) ? mathBody.word_timestamps : null);
  const scriptRaw = typeof parsed.script_raw === 'string'
    ? parsed.script_raw
    : (typeof mathBody.script_raw === 'string' ? mathBody.script_raw : null);
  const durationSeconds = typeof parsed.duration_seconds === 'number'
    ? parsed.duration_seconds
    : (typeof mathBody.duration_seconds === 'number' ? mathBody.duration_seconds : null);

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats,
    data: {
      ...(parsed.id ? { id: String(parsed.id) } : {}),
      title: String(mathBody.title || parsed.title || 'የሂሳብ ጥያቄ').trim(),
      goal: String(mathBody.goal || 'ደረጃ በደረጃ እንፈታዋለን።').trim(),
      beats: cleanBeats,
      ...(scriptRaw ? { script_raw: scriptRaw } : {}),
      ...(audioUrl ? { audio_url: String(audioUrl) } : {}),
      ...(durationSeconds ? { duration_seconds: durationSeconds } : {}),
      ...(cueTimeline ? { cue_timeline: cueTimeline } : {}),
      ...(wordTimestamps ? { word_timestamps: wordTimestamps } : {})
    }
  };
}

const MATH_UPRIGHT_WORDS = new Set([
  'sin', 'cos', 'tan', 'csc', 'sec', 'cot',
  'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth',
  'asinh', 'acosh', 'atanh',
  'log', 'ln', 'lim', 'det', 'adj', 'rank', 'dom', 'range', 'exp', 'max', 'min', 'mod',
  'arg', 'gcf', 'lcm',
  'for', 'and', 'or', 'if', 'then', 'iff', 'not', 'all', 'true', 'false'
]);
const MATH_EXACT_UPRIGHT_WORDS = new Set(['Re', 'Im', 'Arg']);
const MATH_OP_CHARS = new Set([
  '+', '-', '=', '×', '÷', '→', '⇒', '⇔', '⊢', '∴',
  '∧', '∨', '¬', '∀', '∃', '∈', '∉', '⊆', '⊂', '⊈', '⊄', '⊃', '⊇',
  '∪', '∩', 'Δ', '△', '≠', '≤', '≥', '<', '>', '±', '≈', '≡', '≢',
  '∥', '⊥', '∠', '≅', '∼'
]);

export function formatMathText(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < text.length && /[a-zA-Z]/.test(text[j])) j++;
      const word = text.slice(i, j);
      if (word.length >= 2 && (MATH_UPRIGHT_WORDS.has(word.toLowerCase()) || MATH_EXACT_UPRIGHT_WORDS.has(word))) {
        out += `<span class="mv-math-fn">${escapeHtml(word)}</span>`;
      } else {
        for (let k = 0; k < word.length; k++) {
          out += `<span class="mv-math-var">${word[k]}</span>`;
        }
      }
      i = j;
      continue;
    }
    if (MATH_OP_CHARS.has(ch)) out += `<span class="mv-math-op">${escapeHtml(ch)}</span>`;
    else if (ch === '·') out += `<span class="mv-math-dot">·</span>`;
    else out += escapeHtml(ch);
    i++;
  }
  return out;
}

function renderExpHtml(tok) {
  if (!tok.exp) return '';
  const supHtml = `<span class="mv-math-sup">${escapeHtml(tok.exp)}</span>`;
  if (tok.cutExp && tok.replaceExpWith) {
    return `<span class="mv-math-rep-wrap is-exp-rep"><span class="mv-math-cut-wrap is-exp-cut"><span class="mv-math-cut-inner">${supHtml}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span><span class="mv-rep-badge">${escapeHtml(tok.replaceExpWith)}</span></span>`;
  }
  if (tok.cutExp) {
    return `<span class="mv-math-cut-wrap is-exp-cut"><span class="mv-math-cut-inner">${supHtml}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span>`;
  }
  return supHtml;
}
export function renderTokenHtml(tok) {
  if (tok.type === 'tight') {
    const attrs = [
      'class="mv-math-tight"',
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.from ? `data-from="${escapeHtml(tok.from)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    return `<span ${attrs}>${tok.items.map(renderTokenHtml).join('')}</span>`;
  }
  if (tok.type === 'paren') {
    const classes = ['mv-math-token', 'mv-math-paren-wrap'];
    if (tok.group) classes.push(`mv-math-group-${tok.group}`);
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const bracketPairs = { round: ['(', ')'], square: ['[', ']'], curly: ['{', '}'], abs: ['|', '|'] };
    const pair = bracketPairs[tok.variant] || ['(', ')'];
    const leftGlyph = tok.left !== undefined ? tok.left : pair[0];
    const rightGlyph = tok.right !== undefined ? tok.right : pair[1];
    const sub = tok.sub ? `<span class="mv-math-sub">${escapeHtml(tok.sub)}</span>` : '';
    const sup = renderExpHtml(tok);
    const bodyHtml = `<span class="mv-math-paren-glyph">${escapeHtml(leftGlyph)}</span>${tok.inner.map(renderTokenHtml).join('')}<span class="mv-math-paren-glyph">${escapeHtml(rightGlyph)}</span>`;
    if (tok.cut && tok.replaceWith) {
      return `<span ${attrs}><span class="mv-math-rep-wrap"><span class="mv-math-cut-wrap"><span class="mv-math-cut-inner">${bodyHtml}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span><span class="mv-rep-badge">${escapeHtml(tok.replaceWith)}</span></span>${sub}${sup}</span>`;
    }
    if (tok.cut) {
      return `<span ${attrs}><span class="mv-math-cut-wrap"><span class="mv-math-cut-inner">${bodyHtml}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span>${sub}${sup}</span>`;
    }
    return `<span ${attrs}>${bodyHtml}${sub}${sup}</span>`;
  }
  if (tok.type === 'root' || tok.type === 'sqrt') {
    const classes = ['mv-math-token', 'mv-math-root'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const idxHtml = tok.index ? `<span class="mv-root-index">${escapeHtml(tok.index)}</span>` : '';
    const isCutRad = Boolean(tok.cutRadical || tok.cut);
    const radCore = `${idxHtml}<span class="mv-root-radical">√</span>`;
    const radHtml = isCutRad
      ? `<span class="mv-math-cut-wrap is-rad-cut"><span class="mv-math-cut-inner">${radCore}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span>`
      : radCore;
    return `<span ${attrs}>${radHtml}<span class="mv-root-body${isCutRad ? ' is-cut-bar' : ''}">${tok.inner.map(renderTokenHtml).join('')}</span></span>`;
  }
  if (tok.type === 'stack') {
    const classes = ['mv-math-token', 'mv-math-stack'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const braceHtml = tok.brace === 'left' ? `<span class="mv-stack-brace">{</span>` : '';
    const rowsHtml = tok.rows.map(row => `<div class="mv-stack-row">${row.map(renderTokenHtml).join('')}</div>`).join('');
    return `<span ${attrs}>${braceHtml}<span class="mv-stack-rows">${rowsHtml}</span></span>`;
  }
  if (tok.type === 'matrix') {
    const classes = ['mv-math-token', 'mv-math-matrix'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const cols = Math.max(1, ...tok.rows.map(r => r.length));
    const divCol = tok.dividerCol || 0;
    const pair = tok.bracket === 'round' ? ['(', ')'] : (tok.bracket === 'det' ? ['|', '|'] : ['[', ']']);
    const cellsHtml = tok.rows.flatMap(row =>
      row.map((cell, cIdx) => {
        const divCls = (divCol > 0 && cIdx === divCol - 1) ? ' has-divider-after' : '';
        return `<span class="mv-matrix-cell${divCls}">${cell.map(renderTokenHtml).join('')}</span>`;
      })
    ).join('');
    return `<span ${attrs}><span class="mv-matrix-bracket">${pair[0]}</span><span class="mv-matrix-grid" style="grid-template-columns:repeat(${cols},auto)">${cellsHtml}</span><span class="mv-matrix-bracket">${pair[1]}</span></span>`;
  }
  if (tok.type === 'eval') {
    const classes = ['mv-math-token', 'mv-math-eval'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const isBracket = tok.variant === 'bracket';
    const leftB = isBracket ? `<span class="mv-eval-bracket">[</span>` : '';
    const rightB = `<span class="mv-eval-bracket">${isBracket ? ']' : '|'}</span>`;
    const upHtml = Array.isArray(tok.upper) && tok.upper.length
      ? `<span class="mv-eval-bound is-upper">${tok.upper.map(renderTokenHtml).join('')}</span>` : '<span></span>';
    const lowHtml = Array.isArray(tok.lower) && tok.lower.length
      ? `<span class="mv-eval-bound is-lower">${tok.lower.map(renderTokenHtml).join('')}</span>` : '<span></span>';
    return `<span ${attrs}>${leftB}<span class="mv-eval-inner">${tok.inner.map(renderTokenHtml).join('')}</span>${rightB}<span class="mv-eval-limits">${upHtml}${lowHtml}</span></span>`;
  }
  if (tok.type === 'table') {
    const classes = ['mv-math-token', 'mv-math-table'];
    if (tok.variant === 'truth') classes.push('is-truth');
    if (tok.variant === 'proof') classes.push('is-proof');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : ''
    ].filter(Boolean).join(' ');
    const headHtml = tok.headers?.length
      ? `<thead><tr>${tok.headers.map(h => `<th>${h.map(renderTokenHtml).join('')}</th>`).join('')}</tr></thead>`
      : '';
    const bodyHtml = tok.rows.map(row =>
      `<tr>${row.map(cell => {
        const rawTxt = cell.map(c => c.text || '').join('').trim().toUpperCase();
        const tfCls = tok.variant === 'truth'
          ? (rawTxt === 'T' ? ' is-tf-true' : (rawTxt === 'F' ? ' is-tf-false' : ''))
          : '';
        return `<td class="mv-table-cell${tfCls}">${cell.map(renderTokenHtml).join('')}</td>`;
      }).join('')}</tr>`
    ).join('');
    return `<div ${attrs}><table class="mv-table-el">${headHtml}<tbody>${bodyHtml}</tbody></table></div>`;
  }
  if (tok.type === 'signchart') {
    const classes = ['mv-math-token', 'mv-math-signchart'];
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : ''
    ].filter(Boolean).join(' ');
    const pts = tok.points || [];
    const numIntervals = Math.max(1, pts.length - 1);
    const colTracks = ['auto'];
    for (let i = 0; i < pts.length; i++) {
      colTracks.push('auto');
      if (i < pts.length - 1) colTracks.push('minmax(2.2em, 1fr)');
    }
    let cells = `<div class="mv-sc-label is-head">x</div>`;
    for (let i = 0; i < pts.length; i++) {
      cells += `<div class="mv-sc-pt">${renderTokenHtml(pts[i])}</div>`;
      if (i < pts.length - 1) cells += `<div class="mv-sc-axis-seg"></div>`;
    }
    (tok.rows || []).forEach(r => {
      const lblHtml = Array.isArray(r.label) ? r.label.map(renderTokenHtml).join('') : formatMathText(r.label || '');
      cells += `<div class="mv-sc-label">${lblHtml}</div>`;
      for (let i = 0; i < pts.length; i++) {
        const isEnd = i === 0 || i === pts.length - 1;
        const cutTok = (!isEnd && Array.isArray(r.cuts) && r.cuts[i - 1]) ? r.cuts[i - 1] : null;
        cells += `<div class="mv-sc-cut ${isEnd ? 'is-end' : ''}">${cutTok ? renderTokenHtml(cutTok) : (isEnd ? '' : '<span class="mv-sc-vline"></span>')}</div>`;
        if (i < numIntervals) {
          const mTok = Array.isArray(r.marks) && r.marks[i] ? r.marks[i] : null;
          cells += `<div class="mv-sc-mark">${mTok ? renderTokenHtml(mTok) : ''}</div>`;
        }
      }
    });
    return `<div ${attrs}><div class="mv-sc-grid" style="grid-template-columns:${colTracks.join(' ')}">${cells}</div></div>`;
  }
  if (tok.type === 'longdiv') {
    const attrs = [
      'class="mv-math-token mv-math-longdiv"',
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : ''
    ].filter(Boolean).join(' ');
    const stepsHtml = (tok.steps || []).map((st, sIdx) =>
      `<div class="mv-ld-step ${sIdx % 2 === 0 ? 'is-sub' : 'is-rem'}">${st.map(renderTokenHtml).join('')}</div>`
    ).join('');
    return `<div ${attrs}>
      <div class="mv-ld-top-empty"></div>
      <div class="mv-ld-quotient">${(tok.quotient || []).map(renderTokenHtml).join('')}</div>
      <div class="mv-ld-divisor">${tok.divisor.map(renderTokenHtml).join('')}</div>
      <div class="mv-ld-body">
        <div class="mv-ld-dividend">${tok.dividend.map(renderTokenHtml).join('')}</div>
        ${stepsHtml}
      </div>
    </div>`;
  }
  if (tok.type === 'deduction') {
    const attrs = [
      'class="mv-math-token mv-math-deduction"',
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : ''
    ].filter(Boolean).join(' ');
    const premHtml = tok.premises.map(p => `<div class="mv-ded-row">${p.map(renderTokenHtml).join('')}</div>`).join('');
    const concHtml = `<div class="mv-ded-conclusion">${tok.conclusion.map(renderTokenHtml).join('')}</div>`;
    return `<div ${attrs}>${premHtml}<div class="mv-ded-bar"></div>${concHtml}</div>`;
  }
  if (tok.type === 'bigop') {
    const classes = ['mv-math-token', 'mv-math-bigop'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    const upperHtml = Array.isArray(tok.upper) && tok.upper.length
      ? `<span class="mv-bigop-bound is-upper">${tok.upper.map(renderTokenHtml).join('')}</span>` : '';
    const lowerHtml = Array.isArray(tok.lower) && tok.lower.length
      ? `<span class="mv-bigop-bound is-lower">${tok.lower.map(renderTokenHtml).join('')}</span>` : '';
    const symClass = tok.op === 'lim' ? 'mv-bigop-symbol is-text' : 'mv-bigop-symbol';
    return `<span ${attrs}>${upperHtml}<span class="${symClass}">${escapeHtml(tok.op)}</span>${lowerHtml}</span>`;
  }
  if (tok.type === 'plot') return renderPlotHtml(tok);
  if (tok.type === 'numberline') return renderNumberLineHtml(tok);
  if (tok.type === 'venn') return renderVennHtml(tok);
  if (tok.type === 'sketch') return renderSketchHtml(tok);
  if (tok.type === 'frac') {
    const attrs = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
    return `<span class="mv-math-frac" ${attrs}><span class="mv-frac-num">${tok.num.map(renderTokenHtml).join('')}</span><span class="mv-frac-bar"></span><span class="mv-frac-den">${tok.den.map(renderTokenHtml).join('')}</span></span>`;
  }
  if (tok.type === 'overline') {
    const classes = ['mv-math-token', 'mv-math-overline'];
    if (tok.accent) classes.push('is-accent');
    const attrs = [
      `class="${classes.join(' ')}"`,
      tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
      tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
    ].filter(Boolean).join(' ');
    return `<span ${attrs}>${tok.inner.map(renderTokenHtml).join('')}</span>`;
  }
  if (tok.type === 'box') {
    return `<span class="mv-math-box" data-box="true">${tok.inner.map(renderTokenHtml).join('')}</span>`;
  }
  if (tok.type === 'hold') {
    return `<span class="mv-math-token mv-math-hold" data-tid="${escapeHtml(tok.id)}" data-hold-id="${escapeHtml(tok.holdId)}" data-role="new"><span class="mv-hold-tag">የተያዘ</span> ${escapeHtml(tok.text)}</span>`;
  }
  if (tok.type === 'drop') {
    return `<span class="mv-math-token mv-math-drop" data-tid="${escapeHtml(tok.id)}" data-drop-from="${escapeHtml(tok.dropFrom)}" data-role="carry">${escapeHtml(tok.text)}</span>`;
  }

  const classes = ['mv-math-token'];
  if (tok.group) classes.push(`mv-math-group-${tok.group}`);
  if (tok.accent) classes.push('is-accent');
  const attrs = [
    `class="${classes.join(' ')}"`,
    tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '',
    tok.from ? `data-from="${escapeHtml(tok.from)}"` : '',
    tok.role ? `data-role="${escapeHtml(tok.role)}"` : ''
  ].filter(Boolean).join(' ');
  const sub = tok.sub ? `<span class="mv-math-sub">${escapeHtml(tok.sub)}</span>` : '';
  const sup = renderExpHtml(tok);
  const baseTextHtml = tok.overline
    ? `<span class="mv-math-overline">${formatMathText(tok.text)}</span>`
    : formatMathText(tok.text);
  const inner = baseTextHtml + sub + sup;

  if (tok.cut && tok.replaceWith) {
    return `<span ${attrs}><span class="mv-math-rep-wrap"><span class="mv-math-cut-wrap"><span class="mv-math-cut-inner">${inner}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span><span class="mv-rep-badge">${escapeHtml(tok.replaceWith)}</span></span></span>`;
  }
  if (tok.cut) {
    return `<span ${attrs}><span class="mv-math-cut-wrap"><span class="mv-math-cut-inner">${inner}</span><svg class="mv-cut-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="mv-cut-line" pathLength="1" x1="8" y1="88" x2="92" y2="12" /></svg></span></span>`;
  }
  return `<span ${attrs}>${inner}</span>`;
}

export function getBeatFrames(beat) {
  if (!beat || beat.type === 'checkpoint') return [];
  return Array.isArray(beat.frames) && beat.frames.length > 0 ? beat.frames : [beat];
}

export function getBeatFinalTokens(beat) {
  if (!beat || beat.type === 'checkpoint') return [];
  const frames = getBeatFrames(beat);
  return frames[frames.length - 1].tokens || [];
}

export function getBeatSummaryLabel(beat) {
  if (!beat) return '';
  if (beat.summaryLabel) return beat.summaryLabel;
  const frames = getBeatFrames(beat);
  return frames[0]?.label || '';
}

export function getBeforeTokensFor(colNode, activeIdx, frameIdx) {
  const beat = colNode.beats[activeIdx];
  const frames = getBeatFrames(beat);
  if (frameIdx > 0 && frames[frameIdx - 1]) return frames[frameIdx - 1].tokens;
  for (let i = activeIdx - 1; i >= 0; i--) {
    if (colNode.beats[i] && colNode.beats[i].type !== 'checkpoint') {
      return getBeatFinalTokens(colNode.beats[i]);
    }
  }
  return null;
}

export function collectAccentIds(tokens) {
  const ids = [];
  (tokens || []).forEach(t => {
    if (!t) return;
    if (t.accent && t.id) ids.push(t.id);
    if (Array.isArray(t.items)) ids.push(...collectAccentIds(t.items));
    if (Array.isArray(t.inner)) ids.push(...collectAccentIds(t.inner));
    if (Array.isArray(t.num)) ids.push(...collectAccentIds(t.num));
    if (Array.isArray(t.den)) ids.push(...collectAccentIds(t.den));
    if (Array.isArray(t.lower)) ids.push(...collectAccentIds(t.lower));
    if (Array.isArray(t.upper)) ids.push(...collectAccentIds(t.upper));
    if (Array.isArray(t.headers)) ids.push(...collectAccentIds(t.headers));
    if (Array.isArray(t.points)) ids.push(...collectAccentIds(t.points));
    if (Array.isArray(t.divisor)) ids.push(...collectAccentIds(t.divisor));
    if (Array.isArray(t.dividend)) ids.push(...collectAccentIds(t.dividend));
    if (Array.isArray(t.quotient)) ids.push(...collectAccentIds(t.quotient));
    if (Array.isArray(t.conclusion)) ids.push(...collectAccentIds(t.conclusion));
    if (Array.isArray(t.steps)) t.steps.forEach(s => ids.push(...collectAccentIds(s)));
    if (Array.isArray(t.premises)) t.premises.forEach(p => ids.push(...collectAccentIds(p)));
    if (Array.isArray(t.rows)) {
      t.rows.forEach(row => {
        if (Array.isArray(row)) {
          row.forEach(cell => {
            if (Array.isArray(cell)) ids.push(...collectAccentIds(cell));
            else if (cell && typeof cell === 'object') ids.push(...collectAccentIds([cell]));
          });
        } else if (row && typeof row === 'object') {
          if (Array.isArray(row.marks)) ids.push(...collectAccentIds(row.marks));
          if (Array.isArray(row.cuts)) ids.push(...collectAccentIds(row.cuts));
          if (Array.isArray(row.label)) ids.push(...collectAccentIds(row.label));
        }
      });
    }
  });
  return ids;
}
export function indexLessonStructure(lessonData) {
  const stepMap = new Map();
  const branchMap = new Map();

  const walk = (beats, branchPath = []) => {
    if (!Array.isArray(beats)) return;
    beats.forEach((beat, beatIdx) => {
      if (!beat || typeof beat !== 'object') return;
      if (beat.type === 'checkpoint') {
        if (beat.id) {
          stepMap.set(beat.id, {
            branchPath,
            beatIdx,
            frameIdx: 0,
            tokenIds: new Set(),
            isCheckpoint: true
          });
        }
        return;
      }

      const frames = getBeatFrames(beat);
      if (Array.isArray(beat.frames) && beat.frames.length > 0 && beat.id) {
        const firstTokens = collectTokenIds(frames[0]?.tokens || []);
        stepMap.set(beat.id, {
          branchPath,
          beatIdx,
          frameIdx: 0,
          tokenIds: firstTokens,
          isCheckpoint: false
        });
      }

      frames.forEach((fr, frameIdx) => {
        const stepId = fr.id || (!Array.isArray(beat.frames) ? beat.id : null);
        const tokenIds = collectTokenIds(fr.tokens || []);
        if (stepId) {
          stepMap.set(stepId, {
            branchPath,
            beatIdx,
            frameIdx,
            tokenIds,
            isCheckpoint: false
          });
        }
        if (fr.detail && Array.isArray(fr.detail.beats) && fr.detail.beats.length > 0) {
          const bId = fr.detail.id || `${stepId || `${beatIdx}_${frameIdx}`}_detail`;
          const childBranchKey = `${beatIdx}:${frameIdx}`;
          const nextPath = [...branchPath, childBranchKey];
          branchMap.set(bId, {
            branchId: bId,
            parentBranchPath: branchPath,
            branchKey: childBranchKey,
            beatIdx,
            frameIdx,
            detail: fr.detail,
            highlightIds: fr.highlightPrev || [],
            landedIds: collectAccentIds(fr.tokens)
          });
          walk(fr.detail.beats, nextPath);
        }
      });
    });
  };

  if (lessonData && Array.isArray(lessonData.beats)) {
    walk(lessonData.beats, []);
  }

  return { stepMap, branchMap };
}