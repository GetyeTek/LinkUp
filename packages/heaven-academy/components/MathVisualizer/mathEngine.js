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
  });
  return outSet;
}

function sanitizeTokenTree(tok, pathLabel, counterObj, warnings) {
  if (!tok || typeof tok !== 'object') {
    warnings.push(`${pathLabel}: Skipped non-object token.`);
    return null;
  }
  const clean = { ...tok };

  if (clean.type === 'tight') {
    clean.items = (Array.isArray(clean.items) ? clean.items : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings))
      .filter(Boolean);
    return clean.items.length ? clean : null;
  }
  if (clean.type === 'paren' || clean.type === 'box') {
    if (!clean.id) {
      clean.id = `auto_${++counterObj.n}`;
      warnings.push(`${pathLabel}: Auto-assigned ${clean.type} id.`);
    }
    clean.inner = (Array.isArray(clean.inner) ? clean.inner : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings))
      .filter(Boolean);
    if (clean.exp !== undefined) clean.exp = String(clean.exp).replace(/\$/g, '').trim();
    return clean.inner.length ? clean : null;
  }
  if (clean.type === 'frac') {
    if (!clean.id) clean.id = `auto_frac_${++counterObj.n}`;
    clean.num = (Array.isArray(clean.num) ? clean.num : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings))
      .filter(Boolean);
    clean.den = (Array.isArray(clean.den) ? clean.den : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings))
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
  if (clean.replaceWith !== undefined) clean.replaceWith = String(clean.replaceWith).trim();
  return clean;
}

function validateDetailObj(detail, pathLabel, depth, counterObj, stats, warnings, errors) {
  if (!detail || typeof detail !== 'object' || !Array.isArray(detail.beats) || detail.beats.length === 0) {
    return undefined;
  }
  stats.details++;
  const cleanBeats = validateBeatList(detail.beats, new Set(), `${pathLabel}>`, depth + 1, counterObj, stats, warnings, errors);
  if (!cleanBeats.length) return undefined;
  return { title: String(detail.title || 'Detailed steps'), beats: cleanBeats };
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
        const tokens = (Array.isArray(fr.tokens) ? fr.tokens : [])
          .map(t => sanitizeTokenTree(t, fPath, counterObj, warnings))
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
        summaryLabel: String(beat.summaryLabel || cleanFrames.map(f => f.label).join(' / ')),
        ...(beat.isSolution ? { isSolution: true } : {}),
        frames: cleanFrames
      });
      prevIdSet = framePrevIds;
      return;
    }

    const tokens = (Array.isArray(beat.tokens) ? beat.tokens : [])
      .map(t => sanitizeTokenTree(t, pathLabel, counterObj, warnings))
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
      label: String(beat.label || `ደረጃ ${pathLabel}`),
      say: String(beat.say || beat.label || ''),
      ...(beat.isSolution ? { isSolution: true } : {}),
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

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.beats) || !parsed.beats.length) {
    return { ok: false, errors: ['Missing or empty "beats" array.'], warnings, data: null };
  }

  const counterObj = { n: 0 };
  const stats = { beats: 0, totalNodes: 0, details: 0, trackedIds: 0 };
  const cleanBeats = validateBeatList(parsed.beats, new Set(), '', 0, counterObj, stats, warnings, errors);
  stats.beats = cleanBeats.length;

  if (!cleanBeats.length) {
    return { ok: false, errors: errors.length ? errors : ['No valid beats found.'], warnings, data: null };
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats,
    data: {
      title: String(parsed.title || 'የሂሳብ ጥያቄ').trim(),
      goal: String(parsed.goal || 'ደረጃ በደረጃ እንፈታዋለን።').trim(),
      beats: cleanBeats
    }
  };
}

export function formatMathText(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/[a-zA-Z]/.test(ch)) out += `<span class="mv-math-var">${ch}</span>`;
    else if (['+', '-', '=', '×', '÷', '→'].includes(ch)) out += `<span class="mv-math-op">${ch}</span>`;
    else if (ch === '·') out += `<span class="mv-math-dot">·</span>`;
    else out += escapeHtml(ch);
  }
  return out;
}

export function renderTokenHtml(tok) {
  if (tok.type === 'tight') {
    return `<span class="mv-math-tight">${tok.items.map(renderTokenHtml).join('')}</span>`;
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
    const sup = tok.exp ? `<span class="mv-math-sup">${escapeHtml(tok.exp)}</span>` : '';
    return `<span ${attrs}><span class="mv-math-paren-glyph">(</span>${tok.inner.map(renderTokenHtml).join('')}<span class="mv-math-paren-glyph">)</span>${sup}</span>`;
  }
  if (tok.type === 'frac') {
    const attrs = tok.id ? `data-tid="${escapeHtml(tok.id)}"` : '';
    return `<span class="mv-math-frac" ${attrs}><span class="mv-frac-num">${tok.num.map(renderTokenHtml).join('')}</span><span class="mv-frac-bar"></span><span class="mv-frac-den">${tok.den.map(renderTokenHtml).join('')}</span></span>`;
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
  const sup = tok.exp ? `<span class="mv-math-sup">${escapeHtml(tok.exp)}</span>` : '';
  const inner = formatMathText(tok.text) + sup;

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
  });
  return ids;
}