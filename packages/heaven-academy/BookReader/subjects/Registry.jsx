import React, { useState } from 'react';
import DOMPurify from 'dompurify';
import { getCachedBook } from '@linkup-platform/sdk-core';
import { resolveStyles, formatText, renderAIExtension, resolveAssetUrl } from './utils.jsx';

const bulletCharMap = {
    'arrow': '➢',
    'diamond': '❖',
    'check': '✓',
    'dot': '•',
    'star': '★',
    'square': '▪',
    'dash': '–',
    'default': '•'
};

export const resolveBookPrefix = (courseCode, bookTitle, explicitPrefix = null) => {
    const title = (bookTitle || '').toLowerCase();
    const code = (courseCode || '').toLowerCase();
    if (explicitPrefix) {
        if (explicitPrefix === 'flen' && (code.includes('1012') || title.includes('flen2') || /\bii\b/i.test(bookTitle || ''))) {
            return 'flen2';
        }
        return explicitPrefix;
    }
    if (courseCode) {
        const cached = getCachedBook(courseCode);
        if (cached?.prefix) return cached.prefix;
    }
    if (bookTitle) {
        const cached = getCachedBook(bookTitle);
        if (cached?.prefix) return cached.prefix;
    }
    if (title.includes('anthro')) return 'anthro';
    if (title.includes('biol')) return 'biol';
    if (title.includes('chem')) return 'chem';
    if (title.includes('econ')) return 'econ';
    if (title.includes('emerging') || title.includes('emte')) return 'emte';
    if (title.includes('geog')) return 'geog';
    if (title.includes('global') || title.includes('glaf')) return 'glaf';
    if (title.includes('hist')) return 'history';
    if (title.includes('inclus') || title.includes('snie')) return 'snie';
    if (title.includes('logic') || title.includes('loct') || title.includes('phil')) return 'logic';
    if (title.includes('math')) return 'math';
    if (title.includes('civic') || title.includes('moral') || title.includes('mced')) return 'mced';
    if (title.includes('entre') || title.includes('mgmt')) return 'entre';
    if (title.includes('fitness') || title.includes('spsc') || code.includes('spsc')) return 'spsc';
    if (title.includes('phys')) return 'phys';
    if (title.includes('psyc')) return 'psych';
    if (title.includes('english') && (title.includes('ii') || code.includes('1012') || title.includes('flen2'))) return 'flen2';
    if (title.includes('english') || code.includes('flen')) return 'flen';
    return '';
};

const DynamicImage = ({ src, alt, className, style, bookTitle, svgCode, fallbackText, fallbackNode }) => {
    const [hasError, setHasError] = useState(false);

    if (svgCode) {
        let normalizedSvg = String(svgCode);
        let rawW = 600;
        const vbM = normalizedSvg.match(/viewBox\s*=\s*["']?\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)/i);
        if (vbM) {
            rawW = parseFloat(vbM[1]) || 600;
        } else {
            const wM = normalizedSvg.match(/\bwidth\s*=\s*["']?([0-9.]+)/i);
            const hM = normalizedSvg.match(/\bheight\s*=\s*["']?([0-9.]+)/i);
            if (wM && hM) {
                rawW = parseFloat(wM[1]) || 600;
                normalizedSvg = normalizedSvg.replace(/<svg\b/i, `<svg viewBox="0 0 ${wM[1]} ${hM[1]}"`);
            }
        }

        let displayMaxW = 645;
        if (rawW <= 260) displayMaxW = 250;
        else if (rawW <= 380) displayMaxW = 420;
        else if (rawW <= 480) displayMaxW = 540;

        normalizedSvg = normalizedSvg.replace(/<svg\b([^>]*)>/i, (full, attrs) => {
            const cleanAttrs = attrs
                .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, '')
                .replace(/\bheight\s*=\s*["'][^"']*["']/gi, '');
            return `<svg width="100%" ${cleanAttrs}>`;
        });

        const safeSvg = DOMPurify.sanitize(normalizedSvg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ['pattern', 'mask', 'clipPath', 'defs', 'marker', 'tspan', 'ellipse', 'polygon', 'polyline'],
            ADD_ATTR: ['id', 'viewBox', 'preserveAspectRatio', 'marker-end', 'marker-start', 'marker-mid', 'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'text-anchor', 'dominant-baseline', 'transform', 'clip-path', 'mask', 'patternUnits', 'font-family', 'font-size', 'font-style', 'font-weight', 'width', 'height', 'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'x', 'y', 'dx', 'dy', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'points', 'd']
        });

        const svgWrapStyle = { ...style };
        delete svgWrapStyle.height;

        return (
            <div 
                className={`book-graphic-svg-wrap ${className || ''}`}
                style={{ width: '100%', maxWidth: svgWrapStyle.width || `${displayMaxW}px`, margin: '0 auto', display: 'flex', justifyContent: 'center', alignItems: 'center', ...svgWrapStyle }}
                dangerouslySetInnerHTML={{ __html: safeSvg }} 
            />
        );
    }

    if (!src || hasError) {
        if (fallbackNode) return fallbackNode;
        return fallbackText ? <div className="glaf-img-fallback">{fallbackText}</div> : null;
    }

    const resolvedUrl = resolveAssetUrl(src, bookTitle);
    if (!resolvedUrl) return null;

    const imgStyle = { ...style };
    delete imgStyle.height;

    return (
        <img 
            src={resolvedUrl} 
            alt={alt || ""} 
            className={className} 
            decoding="async"
            style={Object.keys(imgStyle).length > 0 ? imgStyle : undefined}
            onError={() => setHasError(true)}
        />
    );
};

const renderSafeLogicSvg = (svgMarkup, maxWidth = null) => {
    const safeSvg = DOMPurify.sanitize(String(svgMarkup || ''), {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_TAGS: ['pattern', 'mask', 'clipPath', 'defs', 'marker'],
        ADD_ATTR: ['viewBox', 'preserveAspectRatio', 'marker-end', 'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'text-anchor', 'dominant-baseline', 'transform', 'clip-path', 'mask', 'patternUnits', 'font-family', 'font-size', 'font-style', 'font-weight', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'points', 'd', 'id', 'style']
    });
    return (
        <div
            style={{ width: '100%', maxWidth: maxWidth || '100%', margin: '0 auto', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
            dangerouslySetInnerHTML={{ __html: safeSvg }}
        />
    );
};

const stripAngleBrackets = (val) => String(val || '').replace(/[<>]/g, '');

const buildLogicVennSvg = (cfg = {}, uid = '0') => {
    const form = (cfg.form || '').toUpperCase();
    let shadeLeft = Boolean(cfg.shadeLeft);
    let shadeOverlap = Boolean(cfg.shadeOverlap);
    let shadeRight = Boolean(cfg.shadeRight);
    let shadeOutside = Boolean(cfg.shadeOutside);
    let xLeft = Boolean(cfg.xLeft);
    let xOverlap = Boolean(cfg.xOverlap);
    let xRight = Boolean(cfg.xRight);
    let xOutside = Boolean(cfg.xOutside);

    if (form === 'A') shadeLeft = true;
    else if (form === 'E') shadeOverlap = true;
    else if (form === 'I') xOverlap = true;
    else if (form === 'O') xLeft = true;
    else if (form === 'NOT-A') xLeft = true;
    else if (form === 'NOT-E') xOverlap = true;
    else if (form === 'NOT-I') shadeOverlap = true;
    else if (form === 'NOT-O') shadeLeft = true;
    else if (form === 'CONTRA-E' || form === 'CONTRAPOSITIVE-E') shadeOutside = true;
    else if (form === 'CONTRA-I' || form === 'CONTRAPOSITIVE-I') xOutside = true;

    const leftLabel = stripAngleBrackets(cfg.leftLabel || (cfg.useAB ? 'A' : 'S'));
    const rightLabel = stripAngleBrackets(cfg.rightLabel || (cfg.useAB ? 'B' : 'P'));
    const patId = `logic-hatch-${String(uid).replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const clipLeftId = `clip-l-${patId}`;
    const maskNotLeftId = `mask-nl-${patId}`;
    const maskNotRightId = `mask-nr-${patId}`;
    const maskNotBothId = `mask-nb-${patId}`;

    const w = cfg.compact ? 145 : 175;
    const h = cfg.compact ? 82 : 96;
    const cx1 = cfg.compact ? 54 : 66;
    const cx2 = cfg.compact ? 91 : 109;
    const cy = cfg.compact ? 40 : 46;
    const r = cfg.compact ? 30 : 35;

    let fills = '';
    if (shadeOutside) fills += `<rect x="4" y="4" width="${w - 8}" height="${h - 14}" fill="url(#${patId})" mask="url(#${maskNotBothId})" />`;
    if (shadeLeft) fills += `<circle cx="${cx1}" cy="${cy}" r="${r}" fill="url(#${patId})" mask="url(#${maskNotRightId})" />`;
    if (shadeRight) fills += `<circle cx="${cx2}" cy="${cy}" r="${r}" fill="url(#${patId})" mask="url(#${maskNotLeftId})" />`;
    if (shadeOverlap) fills += `<g clip-path="url(#${clipLeftId})"><circle cx="${cx2}" cy="${cy}" r="${r}" fill="url(#${patId})" /></g>`;

    let marks = '';
    const midX = (cx1 + cx2) / 2;
    const lMarkX = cx1 - r * 0.42;
    const rMarkX = cx2 + r * 0.42;
    if (xLeft) marks += `<text x="${lMarkX}" y="${cy + 5}" text-anchor="middle" fill="#c0392b" font-family="Arial, sans-serif" font-size="14" font-weight="bold">X</text>`;
    if (xOverlap) marks += `<text x="${midX}" y="${cy + 5}" text-anchor="middle" fill="#c0392b" font-family="Arial, sans-serif" font-size="14" font-weight="bold">X</text>`;
    if (xRight) marks += `<text x="${rMarkX}" y="${cy + 5}" text-anchor="middle" fill="#c0392b" font-family="Arial, sans-serif" font-size="14" font-weight="bold">X</text>`;
    if (xOutside) marks += `<text x="${w - 14}" y="18" text-anchor="middle" fill="#c0392b" font-family="Arial, sans-serif" font-size="14" font-weight="bold">X</text>`;

    const labelY = cy + r + 4;
    const lx = cx1 - r - 6;
    const rx = cx2 + r + 6;

    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" style="display:block;">
        <defs>
            <pattern id="${patId}" width="6" height="5" patternUnits="userSpaceOnUse">
                <line x1="0" y1="2.5" x2="6" y2="2.5" stroke="#8b2626" stroke-width="1.1" />
            </pattern>
            <clipPath id="${clipLeftId}"><circle cx="${cx1}" cy="${cy}" r="${r}" /></clipPath>
            <mask id="${maskNotRightId}"><rect width="${w}" height="${h}" fill="white" /><circle cx="${cx2}" cy="${cy}" r="${r}" fill="black" /></mask>
            <mask id="${maskNotLeftId}"><rect width="${w}" height="${h}" fill="white" /><circle cx="${cx1}" cy="${cy}" r="${r}" fill="black" /></mask>
            <mask id="${maskNotBothId}"><rect width="${w}" height="${h}" fill="white" /><circle cx="${cx1}" cy="${cy}" r="${r}" fill="black" /><circle cx="${cx2}" cy="${cy}" r="${r}" fill="black" /></mask>
        </defs>
        ${fills}
        <circle cx="${cx1}" cy="${cy}" r="${r}" fill="none" stroke="#222" stroke-width="1.1" />
        <circle cx="${cx2}" cy="${cy}" r="${r}" fill="none" stroke="#222" stroke-width="1.1" />
        ${marks}
        <text x="${lx}" y="${labelY}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="13" fill="#000">${leftLabel}</text>
        <text x="${rx}" y="${labelY}" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-size="13" fill="#000">${rightLabel}</text>
    </svg>`;
};

const buildLogicSquareSvg = (variant = 'traditional') => {
    const isModern = String(variant).toLowerCase().includes('modern') || String(variant).toLowerCase().includes('boolean');
    const strokeColor = '#4f81bd';
    if (isModern) {
        return `<svg width="420" height="250" viewBox="0 0 420 250" xmlns="http://www.w3.org/2000/svg">
            <rect x="125" y="45" width="170" height="150" fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-dasharray="6,6" />
            <line x1="125" y1="45" x2="295" y2="195" stroke="${strokeColor}" stroke-width="1.5" />
            <line x1="295" y1="45" x2="125" y2="195" stroke="${strokeColor}" stroke-width="1.5" />
            <text x="115" y="42" text-anchor="end" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">A</text>
            <text x="305" y="42" text-anchor="start" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">E</text>
            <text x="115" y="202" text-anchor="end" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">I</text>
            <text x="305" y="202" text-anchor="start" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">O</text>
            <text x="210" y="22" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Logically</text>
            <text x="210" y="36" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">undetermined</text>
            <text x="210" y="214" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Logically</text>
            <text x="210" y="228" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">undetermined</text>
            <text x="114" y="116" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#000">Logically</text>
            <text x="114" y="130" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#000">undetermined</text>
            <text x="306" y="116" text-anchor="start" font-family="Arial, sans-serif" font-size="12" fill="#000">Logically</text>
            <text x="306" y="130" text-anchor="start" font-family="Arial, sans-serif" font-size="12" fill="#000">undetermined</text>
            <g transform="translate(210,120) rotate(41)">
                <rect x="-45" y="-12" width="90" height="16" fill="#fff" />
                <text x="0" y="0" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Contra  dictory</text>
            </g>
            <g transform="translate(210,120) rotate(-41)">
                <rect x="-45" y="-12" width="90" height="16" fill="#fff" />
                <text x="0" y="0" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Contra  dictory</text>
            </g>
        </svg>`;
    }
    return `<svg width="460" height="245" viewBox="0 0 460 245" xmlns="http://www.w3.org/2000/svg">
        <rect x="135" y="40" width="190" height="160" fill="none" stroke="${strokeColor}" stroke-width="1.6" />
        <line x1="135" y1="40" x2="325" y2="200" stroke="${strokeColor}" stroke-width="1.5" />
        <line x1="325" y1="40" x2="135" y2="200" stroke="${strokeColor}" stroke-width="1.5" />
        <text x="135" y="32" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">A</text>
        <text x="325" y="32" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">E</text>
        <text x="135" y="218" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">I</text>
        <text x="325" y="218" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="14" fill="#000">O</text>
        <text x="230" y="32" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" fill="#000">Contrary</text>
        <text x="230" y="218" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" fill="#000">Subcontrary</text>
        <text x="118" y="124" text-anchor="end" font-family="Arial, sans-serif" font-size="12.5" fill="#000">Subalternation</text>
        <text x="342" y="124" text-anchor="start" font-family="Arial, sans-serif" font-size="12.5" fill="#000">Subalternation</text>
        <text x="122" y="64" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#000">T</text>
        <polygon points="135,76 131,68 139,68" fill="${strokeColor}" />
        <text x="122" y="182" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#000">F</text>
        <polygon points="135,164 131,172 139,172" fill="${strokeColor}" />
        <text x="338" y="64" text-anchor="start" font-family="Arial, sans-serif" font-size="12" fill="#000">T</text>
        <polygon points="325,76 321,68 329,68" fill="${strokeColor}" />
        <text x="338" y="182" text-anchor="start" font-family="Arial, sans-serif" font-size="12" fill="#000">F</text>
        <polygon points="325,164 321,172 329,172" fill="${strokeColor}" />
        <g transform="translate(230,120) rotate(40)">
            <rect x="-44" y="-11" width="88" height="14" fill="#fff" />
            <text x="0" y="0" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Contra  dictory</text>
        </g>
        <g transform="translate(230,120) rotate(-40)">
            <rect x="-44" y="-11" width="88" height="14" fill="#fff" />
            <text x="0" y="0" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#000">Contra  dictory</text>
        </g>
    </svg>`;
};

const buildLogicDiagramSvg = (variant) => {
    if (variant === 'conditional') {
        return `<svg width="480" height="145" viewBox="0 0 480 145" xmlns="http://www.w3.org/2000/svg">
            <text x="200" y="20" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">Antecedent</text>
            <text x="355" y="20" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">Consequent</text>
            <line x1="185" y1="26" x2="145" y2="48" stroke="#000" stroke-width="1.3" />
            <polygon points="145,48 153,47 149,41" fill="#000" />
            <line x1="340" y1="26" x2="300" y2="48" stroke="#000" stroke-width="1.3" />
            <polygon points="300,48 308,47 304,41" fill="#000" />
            <text x="240" y="64" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">If ---------------------------- then ---------------------------------.</text>
            <text x="200" y="92" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">Consequent</text>
            <text x="345" y="92" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">Antecedent</text>
            <line x1="185" y1="98" x2="145" y2="120" stroke="#000" stroke-width="1.3" />
            <polygon points="145,120 153,119 149,113" fill="#000" />
            <line x1="330" y1="98" x2="290" y2="120" stroke="#000" stroke-width="1.3" />
            <polygon points="290,120 298,119 294,113" fill="#000" />
            <text x="240" y="136" text-anchor="middle" font-family="Times New Roman, serif" font-style="italic" font-weight="bold" font-size="14">---------------------------- if ---------------------------------.</text>
        </svg>`;
    }
    if (variant === 'argument-vs-explanation') {
        return `<svg width="560" height="170" viewBox="0 0 560 170" xmlns="http://www.w3.org/2000/svg">
            <text x="45" y="18" font-family="Times New Roman, serif" font-weight="bold" font-size="14">Argument</text>
            <rect x="45" y="28" width="90" height="28" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="90" y="47" text-anchor="middle" font-family="Times New Roman, serif" font-size="14">Premise</text>
            <polygon points="145,38 175,38 175,32 192,42 175,52 175,46 145,46" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="198" y="47" font-family="Times New Roman, serif" font-size="13.5">Accepted fact</text>
            <polygon points="82,62 98,62 98,94 106,94 90,112 74,94 82,94" fill="#4f81bd" stroke="#2f528f" stroke-width="1.2" />
            <polygon points="120,90 165,90 165,83 185,95 165,107 165,100 120,100" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="192" y="99" font-family="Times New Roman, serif" font-size="13.5">Claimed to prove</text>
            <rect x="45" y="122" width="90" height="28" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="90" y="141" text-anchor="middle" font-family="Times New Roman, serif" font-size="14">Conclusion</text>
            <text x="315" y="18" font-family="Times New Roman, serif" font-weight="bold" font-size="14">Explanation</text>
            <rect x="315" y="28" width="105" height="28" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="367" y="47" text-anchor="middle" font-family="Times New Roman, serif" font-size="14">Explanans</text>
            <polygon points="360,62 376,62 376,94 384,94 368,112 352,94 360,94" fill="#4f81bd" stroke="#2f528f" stroke-width="1.2" />
            <polygon points="396,90 436,90 436,83 456,95 436,107 436,100 396,100" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="462" y="99" font-family="Times New Roman, serif" font-size="13.5">Claimed to shed light on</text>
            <rect x="315" y="122" width="105" height="28" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="367" y="141" text-anchor="middle" font-family="Times New Roman, serif" font-size="14">Explanandum</text>
            <polygon points="432,132 462,132 462,126 479,136 462,146 462,140 432,140" fill="#fff" stroke="#000" stroke-width="1.2" />
            <text x="485" y="141" font-family="Times New Roman, serif" font-size="13.5">Accepted fact</text>
        </svg>`;
    }
    return '';
};
export const renderBookBlock = (block, idx, actions) => {
    if (!block) return null;

    const style = resolveStyles(block);
    const bType = (typeof block.type === 'string' ? block.type : '') || 'paragraph';
    const bookTitle = actions?.bookTitle || block.bookTitle || '';
    const courseCode = actions?.courseCode || block.course_code || '';
    const prefix = resolveBookPrefix(courseCode, bookTitle, actions?.prefix || block.prefix);
    const effectiveBookTitle = bookTitle || (prefix === 'anthro' ? 'Anthropology' : '');
    const customClass = block.className || '';

    // Dynamic Class Synthesis: Base + Universal + Subject-Specific
    const subjectClass = prefix ? (prefix === 'logic' && (bType === 'header' || bType === 'sub-header') ? `${prefix}-sub-header` : `${prefix}-${bType}`) : '';
    const univClass = bType === 'paragraph' ? 'univ-p-block' : (bType === 'header' || bType.includes('head') ? 'univ-h-block' : '');
    const blockClass = `book-block type-${bType} ${univClass} ${subjectClass} ${customClass}`.trim();

        // 00. Logic & Critical Thinking Dedicated Primitives (LOCT 1011 / PHIL 1011)
    if (prefix === 'logic') {
        if (bType === 'logic-header') {
            return <div key={idx} className={`logic-running-header logic-header ${customClass}`} style={style} />;
        }

        if (bType === 'logic-footer') {
            const rawVal = block.val || block.page || '';
            const numMatch = String(rawVal).match(/\d+/);
            const num = numMatch ? parseInt(numMatch[0], 10) : null;
            const pageLabel = block.pageLabel || (num !== null ? (num <= 65 ? `Page ${num}` : `${num}`) : rawVal);
            return (
                <div key={idx} className={`book-footer univ-footer type-logic-footer logic-footer ${customClass}`} style={style}>
                    <span className="footer-authors logic-footer-authors">{formatText(block.authors || 'By: Teklay G. (AkU), Adane T. (MU), and Zelalem M. (HMU)')}</span>
                    <span className="footer-page logic-footer-page">{formatText(String(pageLabel))}</span>
                </div>
            );
        }

        if (bType === 'logic-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`logic-cover-container ${customClass}`} style={style}>
                    <div className="logic-cover-ministry">
                        <div>{formatText(block.country || 'FEDERAL DEMOCRATIC REPUBLIC OF ETHIOPIA')}</div>
                        <div>{formatText(block.ministry || 'MINISTRY OF SCIENCE AND HIGHER EDUCATION')}</div>
                    </div>
                    <div className="logic-cover-title-wrap">
                        <div>{formatText(block.title || 'LOGIC AND CRITICAL THINKING')}</div>
                        <div>{formatText(block.code || 'COURSE CODE: PHIL 1011')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'title-page' || bType === 'logic-title-page') {
            const list = Array.isArray(block.authors) ? block.authors : (Array.isArray(block.contributors) ? block.contributors : null);
            return (
                <div key={idx} className={`logic-title-container ${customClass}`} style={style}>
                    {(block.main || block.title) && (
                        <div className="logic-title-main">{formatText(block.main || block.title || '')}</div>
                    )}
                    {block.sub && <div className="logic-title-sub">{formatText(block.sub)}</div>}
                    {list ? (
                        <div className="logic-contributors">
                            <div>{formatText(block.preparedLabel || 'PREPARED BY:')}</div>
                            {list.map((a, aI) => <div key={aI}>{formatText(a)}</div>)}
                        </div>
                    ) : block.contributors ? (
                        <div className="logic-contributors">{formatText(block.contributors)}</div>
                    ) : null}
                    {(block.date || block.location) && (
                        <div className="logic-title-date-block">
                            {block.date && <div>{formatText(block.date)}</div>}
                            {block.location && <div>{formatText(block.location)}</div>}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-org' || bType === 'organization') {
            return (
                <div key={idx} className={customClass} style={style}>
                    <div className="logic-org-title">{formatText(block.title || 'ORGANIZATION OF THE MODULE:')}</div>
                    <ol className="logic-org-list">
                        {(block.items || []).map((it, oIdx) => (
                            <li key={oIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chapter-title' || bType === 'logic-chapter-header' || bType === 'chapter-header') {
            if (block.number !== undefined && block.number !== null && block.number !== '') {
                return (
                    <div key={idx} className={`chapter-header ${customClass}`} style={style}>
                        <span className="logic-chapter-num">CHAPTER {formatText(String(block.number))}</span>
                        <span className="logic-chapter-title">{formatText(block.title || block.body || '')}</span>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            return (
                <div key={idx} className={`logic-section-banner ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'header' || bType === 'logic-section-header') {
            return (
                <div key={idx} className={`book-block type-header univ-h-block logic-sub-header level-1 ${customClass}`} style={style}>
                    <div className="book-block-body univ-h-block" style={{ fontWeight: 'bold' }}>
                        {formatText(block.body || block.text || block.title || '')}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'sub-header' || bType === 'logic-sub-header') {
            const level = block.level !== undefined ? block.level : 1;
            return (
                <div key={idx} className={`logic-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div className="logic-toc-title">{formatText(block.title)}</div>}
                    <div className="logic-toc-container">
                        {entries.map((entry, eIdx) => {
                            const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                            const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                            const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                            return (
                                <div key={eIdx} className={`logic-toc-entry logic-toc-level-${lvl}`}>
                                    <span className="logic-toc-text">{formatText(text)}</span>
                                    <span className="logic-toc-dots"></span>
                                    <span className="logic-toc-page">{formatText(String(pg))}</span>
                                </div>
                            );
                        })}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'bullet-list' || bType === 'logic-bullet-list') {
            const items = block.items || [];
            if (items.length >= 10 && items.every(it => String(typeof it === 'object' && it !== null ? it.text : it).trim().length <= 24)) {
                return (
                    <div key={idx} className={`logic-indicators-grid ${customClass}`} style={style}>
                        {items.map((item, bIdx) => (
                            <div key={bIdx}>{formatText(typeof item === 'object' && item !== null ? item.text : item)}</div>
                        ))}
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            const logicCharMap = { 'arrow': '➢', 'diamond': '❖', 'check': '✓', 'dot': '•', 'star': '★', 'spade': '✦', 'pointer': '☞', 'dash': '-', 'default': '•' };
            const bChar = block.char || logicCharMap[block.bullet] || logicCharMap['default'];
            return (
                <div key={idx} className={`logic-bullet-list ${customClass}`} style={style}>
                    {items.map((text, bIdx) => (
                        <div key={bIdx} className="logic-bullet-item">
                            <div className="logic-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-grid' || bType === 'logic-indicators') {
            const cols = block.columns || block.cols || 3;
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div className="logic-grid-title">{formatText(block.title)}</div>}
                    <div className="logic-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
                        {Array.isArray(block.headers) && block.headers.map((h, hIdx) => (
                            <div key={`h-${hIdx}`} className="logic-grid-header">{formatText(h)}</div>
                        ))}
                        {(block.items || []).map((cell, cIdx) => (
                            <div key={`c-${cIdx}`}>{formatText(typeof cell === 'object' && cell !== null ? cell.text : cell)}</div>
                        ))}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-activity' || bType === 'activity-box') {
            return (
                <div key={idx} className={`logic-activity-box ${customClass}`} style={style}>
                    {(block.label || block.title) && (
                        <span className="logic-activity-label">{formatText(block.label || block.title)}</span>
                    )}
                    {block.body && <span>{formatText(block.body)}</span>}
                    {Array.isArray(block.items) && (
                        <div className="logic-bullet-list" style={{ margin: '6px 0 0 0', paddingLeft: '18px' }}>
                            {block.items.map((it, iIdx) => (
                                <div key={iIdx} className="logic-bullet-item" style={{ fontStyle: 'italic' }}>
                                    <div className="logic-bullet-char">✓</div>
                                    <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                                </div>
                            ))}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-callout' || bType === 'callout-box') {
            return (
                <div key={idx} className={`logic-callout-box ${customClass}`} style={style}>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-note' || bType === 'note-box') {
            return (
                <div key={idx} className={`logic-note-box ${customClass}`} style={style}>
                    <span className="logic-note-label">{formatText(block.label || 'Note:')}</span>
                    <div className="logic-note-body">
                        {Array.isArray(block.lines)
                            ? block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)
                            : formatText(block.body || block.text || '')}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-formula' || bType === 'formula-box' || bType === 'equation') {
            const rawBody = String(block.body || block.text || '');
            const hasRule = /-{4,}/.test(rawBody);
            if (hasRule) {
                const parts = rawBody.split(/-{4,}/);
                const preLines = parts[0].trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                const conLines = (parts[1] || '').trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                return (
                    <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                        <div style={{ textAlign: 'left', display: 'inline-block' }}>
                            {preLines.map((l, lI) => <div key={`p-${lI}`}>{formatText(l)}</div>)}
                            <hr className="logic-argument-line" />
                            {conLines.map((l, lI) => <div key={`c-${lI}`}>{formatText(l)}</div>)}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            return (
                <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                    {formatText(rawBody)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-argument' || (Array.isArray(block.premises) && bType !== 'logic-examples-pair' && bType !== 'examples-pair')) {
            return (
                <div key={idx} className={`book-argument-block logic-argument-block ${customClass}`} style={style}>
                    {(block.premises || []).map((p, pI) => (
                        <div key={pI} className="book-argument-premise logic-argument-premise">{formatText(p)}</div>
                    ))}
                    <hr className={`book-argument-line logic-argument-line ${block.solidLine ? 'solid' : ''}`.trim()} />
                    <div className="book-argument-conclusion logic-argument-conclusion">{formatText(block.conclusion || '')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-standard-form') {
            return (
                <div key={idx} className={`logic-standard-form ${customClass}`} style={style}>
                    {(block.lines || block.items || []).map((l, lI) => (
                        <div key={lI}>{formatText(typeof l === 'object' && l !== null ? l.text : l)}</div>
                    ))}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-quote' || bType === 'quote') {
            return (
                <div key={idx} className={`logic-quote-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {(block.author || block.citation) && (
                        <div style={{ textAlign: 'right', fontStyle: 'normal', marginTop: '4px' }}>
                            {formatText(block.author || block.citation)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-examples-pair' || bType === 'logic-argument-pair' || bType === 'examples-pair') {
            return (
                <div key={idx} className={`logic-examples-pair ${customClass}`} style={style}>
                    {(block.columns || block.examples || []).map((col, cIdx) => (
                        <div key={cIdx} className="logic-examples-col">
                            {(col.label || col.title) && <span className="logic-example-label">{formatText(col.label || col.title)}</span>}
                            {col.premises && Array.isArray(col.premises) && (
                                <div className="book-argument-block logic-argument-block">
                                    {col.premises.map((p, pI) => <div key={pI} className="book-argument-premise logic-argument-premise">{formatText(p)}</div>)}
                                    <hr className={`book-argument-line logic-argument-line ${col.solidLine ? 'solid' : ''}`.trim()} />
                                    {col.conclusion && <div className="book-argument-conclusion logic-argument-conclusion">{formatText(col.conclusion)}</div>}
                                </div>
                            )}
                            {col.lines && Array.isArray(col.lines) && (
                                <div className="logic-example-body">
                                    {col.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)}
                                </div>
                            )}
                            {col.body && <div className="logic-example-body">{formatText(col.body)}</div>}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-example' || bType === 'example') {
            return (
                <div key={idx} className={`book-block type-logic-example ${customClass}`} style={style}>
                    <div>
                        <span className="logic-example-label">{formatText(block.label || block.title || 'Example:')}</span>
                    </div>
                    {Array.isArray(block.lines) ? (
                        <div className="logic-example-body">
                            {block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)}
                        </div>
                    ) : block.body ? (
                        <div className="logic-example-body">{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-self-check' || bType === 'self-check') {
            const lineCount = block.lines !== undefined ? block.lines : 2;
            return (
                <div key={idx} className={`book-block type-logic-self-check ${customClass}`} style={style}>
                    <div className="logic-exercise-question">
                        {block.number !== undefined && <b>{formatText(String(block.number))}. </b>}
                        {formatText(block.question || block.body || '')}
                    </div>
                    {Array.from({ length: lineCount }).map((_, lIdx) => (
                        <div key={lIdx} className="logic-exercise-line" />
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-divider' || bType === 'divider') {
            return <div key={idx} className={`logic-divider ${customClass}`} style={style} />;
        }

        if (bType === 'logic-reference' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`logic-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-footnote' || bType === 'footnote') {
            return (
                <div key={idx} className={`logic-footnote ${customClass}`} style={style}>
                    {block.number && <sup>{formatText(String(block.number))} </sup>}
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'logic-table' || bType === 'table' || (Array.isArray(block.rows) && bType !== 'logic-venn' && bType !== 'venn-diagram')) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.caption || block.title) && (
                        <div className="logic-table-caption">{formatText(block.caption || block.title)}</div>
                    )}
                    <table className={`logic-table ${block.fullWidth ? 'full-width' : ''} ${block.tableClass || ''}`.trim()}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null && c.align ? { textAlign: c.align } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-venn' || bType === 'venn-diagram') {
            return (
                <div key={idx} className={`logic-venn-container ${customClass}`} style={style}>
                    {Array.isArray(block.rows) ? (
                        <table className="logic-venn-table">
                            <thead>
                                <tr>
                                    <th>{formatText(block.leftHeader || 'Given statement form')}</th>
                                    <th></th>
                                    <th>{formatText(block.rightHeader || 'Result')}</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {block.rows.map((r, rIdx) => (
                                    <tr key={rIdx}>
                                        <td className="prop-cell">{formatText(r.leftProp || '')}</td>
                                        <td>{renderSafeLogicSvg(buildLogicVennSvg({ ...(r.left || {}), compact: true, useAB: true }, `${idx}-l-${rIdx}`), '145px')}</td>
                                        <td className="prop-cell">{formatText(r.rightProp || '')}</td>
                                        <td>{renderSafeLogicSvg(buildLogicVennSvg({ ...(r.right || {}), compact: true, useAB: true }, `${idx}-r-${rIdx}`), '145px')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : block.svgCode ? (
                        <DynamicImage svgCode={block.svgCode} alt={block.caption || 'Venn diagram'} bookTitle={effectiveBookTitle} />
                    ) : block.url ? (
                        <DynamicImage src={block.url} alt={block.caption || 'Venn diagram'} bookTitle={effectiveBookTitle} />
                    ) : (block.proposition || block.label) ? (
                        <div className="logic-venn-row">
                            <div className="logic-venn-prop">{formatText(block.proposition || block.label)}</div>
                            <div>{renderSafeLogicSvg(buildLogicVennSvg(block, `s-${idx}`), block.compact ? '145px' : '175px')}</div>
                        </div>
                    ) : (
                        renderSafeLogicSvg(buildLogicVennSvg(block, `s-${idx}`), block.compact ? '145px' : '175px')
                    )}
                    {block.caption && (
                        <div style={{ fontStyle: 'italic', fontSize: '13.5px', marginTop: '6px' }}>{formatText(block.caption)}</div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-square' || bType === 'square-of-opposition') {
            const isModern = String(block.variant || 'traditional').toLowerCase().includes('modern') || String(block.variant || '').toLowerCase().includes('boolean');
            return (
                <div key={idx} className={`logic-square-container ${customClass}`} style={style}>
                    {block.svgCode ? (
                        <DynamicImage svgCode={block.svgCode} alt="Square of opposition" bookTitle={effectiveBookTitle} />
                    ) : block.url ? (
                        <DynamicImage src={block.url} alt="Square of opposition" bookTitle={effectiveBookTitle} />
                    ) : (
                        renderSafeLogicSvg(buildLogicSquareSvg(block.variant || 'traditional'), isModern ? '420px' : '460px')
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-diagram') {
            const diagSvg = buildLogicDiagramSvg(block.variant);
            const maxW = block.variant === 'conditional' ? '480px' : '560px';
            return (
                <div key={idx} className={`logic-diagram-container ${customClass}`} style={style}>
                    {block.svgCode ? (
                        <DynamicImage svgCode={block.svgCode} alt="Logic diagram" bookTitle={effectiveBookTitle} />
                    ) : block.url ? (
                        <DynamicImage src={block.url} alt="Logic diagram" bookTitle={effectiveBookTitle} />
                    ) : diagSvg ? (
                        renderSafeLogicSvg(diagSvg, maxW)
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }
    // 00b. Global Affairs Dedicated Primitives (GLAF---- / GLTR 1012)
    if (prefix === 'glaf') {
        const glafBulletMap = {
            'hand': '☞',
            'arrow': '➢',
            'arrow-alt': '➢',
            'check': '✓',
            'check-alt': '✓',
            'diamond': '❖',
            'diamond-alt': '❖',
            'dot': '•',
            'dot-alt': '•',
            'star': '✦',
            'default': '•'
        };

        if (bType === 'glaf-header' || bType === 'glaf-running-header') {
            return (
                <div key={idx} className={`glaf-running-header ${customClass}`} style={style}>
                    {formatText(block.title || block.body || 'Global Affairs Module')}
                </div>
            );
        }

        if (bType === 'glaf-cover' || bType === 'cover') {
            let authorsNode = null;
            if (Array.isArray(block.authors) && block.authors.length > 0) {
                const firstAuthor = String(block.authors[0]);
                const hasPrepared = /^prepared by/i.test(firstAuthor.trim());
                const firstLine = hasPrepared ? firstAuthor : `Prepared by: ${firstAuthor}`;
                authorsNode = (
                    <div className="glaf-cover-authors">
                        <div>{formatText(firstLine)}</div>
                        {block.authors.slice(1).map((a, aIdx) => <div key={aIdx}>{formatText(a)}</div>)}
                    </div>
                );
            } else if (block.authors) {
                authorsNode = <div className="glaf-cover-authors">{formatText(block.authors)}</div>;
            }

            return (
                <div key={idx} className={`glaf-cover-container ${customClass}`} style={style}>
                    <div className="glaf-cover-top">
                        <div>{formatText(block.institution || 'Ministry of Science and Higher Education (MoSHE)')}</div>
                        <div className="glaf-cover-sub">{formatText(block.subtitle || 'Common Course Teaching Module')}</div>
                        <div className="glaf-cover-title">{formatText(block.title || 'Course Title: Global Affairs')}</div>
                        <div className="glaf-cover-code">{formatText(block.code || 'Course Code: GLAF----')}</div>
                    </div>
                    {authorsNode}
                    <div className="glaf-cover-location">
                        <div>{formatText(block.location || 'Addis Ababa, Ethiopia')}</div>
                        <div>{formatText(block.date || 'September 2019')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-chapter-header' || bType === 'chapter-header') {
            const rawTitle = String(block.title || block.body || '');
            const chapPrefix = (block.number && !/^chapter/i.test(rawTitle.trim())) ? `Chapter ${block.number}: ` : '';
            return (
                <div key={idx} className={`glaf-chapter-title ${customClass}`} style={style}>
                    {formatText(chapPrefix + rawTitle)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-sub-header' || bType === 'sub-header' || bType === 'header') {
            const rawText = String(block.body || block.title || block.text || '').trim();
            const isNumbered = /^\d+(?:\s*\.\s*\d+)*\.?\s*/.test(rawText) || /^chapter\b/i.test(rawText);
            const isSectionKeyword = /^(module\s+introduction|introduction|course\s+objectives|objectives:?|summary|self[-\s]?check\s+(?:exercise|questions)|references)$/i.test(rawText);
            let level = block.level || 1;
            if (block.italic || level === 3) {
                level = 3;
            } else if (!isNumbered && !isSectionKeyword) {
                level = 4;
            }
            return (
                <div key={idx} className={`glaf-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(rawText)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`book-block type-paragraph univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-brainstorm' || bType === 'brainstorming-box') {
            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const bChar = glafBulletMap[block.bullet] || '☞';

            return (
                <div key={idx} className={`glaf-brainstorm-box ${customClass}`} style={boxStyle}>
                    <span className="glaf-brainstorm-title">{formatText(block.title || block.label || 'Brainstorming Question:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-activity' || bType === 'activity-box' || bType === 'activity') {
            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const bChar = glafBulletMap[block.bullet] || '☞';

            return (
                <div key={idx} className={`glaf-activity-box ${customClass}`} style={boxStyle}>
                    <span className="glaf-activity-tag">{formatText(block.label || block.title || 'Activity:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-box' || bType === 'glaf-key-concepts' || bType === 'key-concepts') {
            let themeClass = '';
            if (block.theme === 'peach') themeClass = 'peach-theme';
            else if (block.theme === 'wto' || (block.title && block.title.includes('WTO'))) themeClass = 'wto-box';
            else if (block.theme === 'wb' || (block.title && block.title.includes('WB'))) themeClass = 'wb-box';
            else if (block.theme === 'imf' || (block.title && block.title.includes('IMF'))) themeClass = 'imf-box';

            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const defaultChar = (bType === 'glaf-key-concepts' || bType === 'key-concepts') ? '☞' : '•';
            const bChar = block.bullet ? (glafBulletMap[block.bullet] || defaultChar) : defaultChar;

            return (
                <div key={idx} className={`glaf-box ${themeClass} ${customClass}`} style={boxStyle}>
                    {block.title && <span className="glaf-box-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-trio' || bType === 'trio-portraits') {
            const list = block.portraits || block.images || [];
            return (
                <div key={idx} className={`glaf-trio-portraits ${customClass}`} style={style}>
                    {list.map((p, pIdx) => {
                        const labelTxt = p.name || p.label || p.caption || '';
                        return (
                            <div key={pIdx} className="glaf-trio-item">
                                <DynamicImage 
                                    src={p.url || p.src} 
                                    alt={labelTxt} 
                                    bookTitle={effectiveBookTitle}
                                    fallbackText={`[Portrait: ${labelTxt || 'Image'}]`}
                                />
                                {(p.showLabel || (bType === 'trio-portraits' && p.caption)) && labelTxt && (
                                    <div className="glaf-trio-label">{formatText(labelTxt)}</div>
                                )}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-bullet-list' || bType === 'bullet-list') {
            const bChar = glafBulletMap[block.bullet] || glafBulletMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((it, bIdx) => (
                        <div key={bIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx} style={{ marginBottom: '6px', textAlign: 'justify', fontSize: '15px', lineHeight: '1.55' }}>
                                {formatText(typeof li === 'object' && li !== null ? li.text : li)}
                            </li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-figure' || bType === 'figure' || bType === 'graphic' || bType.includes('image') || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`glaf-figure ${customClass}`} style={figStyle}>
                    <DynamicImage 
                        src={imgUrl} 
                        svgCode={block.svgCode} 
                        alt={captionText} 
                        bookTitle={effectiveBookTitle}
                        fallbackText={`[Figure unavailable${captionText ? `: ${captionText}` : ''}]`}
                    />
                    {captionText && <div className="glaf-figure-caption">{formatText(captionText)}</div>}
                    {block.source && <div className="glaf-table-source">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const shadedClass = block.shaded ? 'shaded' : '';
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`glaf-table ${shadedClass} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((cell, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle === true);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const cellContent = typeof cell === 'object' && cell !== null ? cell.text : cell;
                                        const cellStyle = typeof cell === 'object' && cell !== null ? {
                                            backgroundColor: cell.bg || undefined,
                                            color: cell.color || undefined,
                                            textAlign: cell.align || undefined,
                                            fontWeight: cell.bold ? 'bold' : undefined,
                                            fontStyle: cell.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={cell?.colSpan} rowSpan={cell?.rowSpan} style={cellStyle}>
                                                {formatText(cellContent)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {block.caption && <div className="glaf-table-caption">{formatText(block.caption)}</div>}
                    {block.source && <div className="glaf-table-source">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-toc' || bType === 'toc' || (block.entries && Array.isArray(block.entries))) {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`glaf-toc-container ${customClass}`} style={style}>
                    {(block.showHeader || block.leftHeader || block.rightHeader) && (
                        <div className="glaf-toc-header-row">
                            <span>{formatText(block.leftHeader || 'Contents')}</span>
                            <span className="glaf-toc-header-dots"></span>
                            <span>{formatText(block.rightHeader || 'Page')}</span>
                        </div>
                    )}
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        if (eIdx === 0 && /^contents$/i.test(String(text).trim()) && !block.showHeader) {
                            return (
                                <div key={eIdx} className="glaf-toc-header-row">
                                    <span>{formatText(text)}</span>
                                    <span className="glaf-toc-header-dots"></span>
                                    <span>{formatText(pg || 'Page')}</span>
                                </div>
                            );
                        }
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        return (
                            <div key={eIdx} className={`glaf-toc-item glaf-toc-level-${lvl}`}>
                                <span className="glaf-toc-text">{formatText(text)}</span>
                                <span className="glaf-toc-dots"></span>
                                <span className="glaf-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-exercise' || bType === 'glaf-mcq' || bType === 'self-check') {
            let qNum = 0;
            return (
                <div key={idx} className={`glaf-exercise-box ${customClass}`} style={style}>
                    {block.title !== false && (
                        <div className="glaf-exercise-header">{formatText(block.title || 'Self-Check Exercise')}</div>
                    )}
                    {block.subHeader && (
                        <div className="glaf-exercise-sub">{formatText(block.subHeader)}</div>
                    )}
                    {Array.isArray(block.questions) && block.questions.map((q, qIdx) => {
                        const qText = typeof q === 'string' ? q : (q?.text || q?.question || '');
                        const trimmed = qText.trim();
                        if (/^HEADER\s*:/i.test(trimmed)) {
                            const headerText = trimmed.replace(/^HEADER\s*:\s*/i, '');
                            return <div key={qIdx} className="glaf-exercise-sub">{formatText(headerText)}</div>;
                        }
                        qNum++;
                        const hasManualNum = /^\d+[\.\)]/.test(trimmed);
                        const numChar = block.parenNum ? ')' : '.';
                        const prefixTxt = (block.numbered !== false && !hasManualNum) ? `${qNum}${numChar} ` : '';
                        return (
                            <div key={qIdx} className="glaf-mcq-item">
                                {prefixTxt}{formatText(qText)}
                                {typeof q === 'object' && Array.isArray(q.options) && (
                                    <div className="glaf-mcq-options">
                                        {q.options.map((opt, oIdx) => <div key={oIdx}>{formatText(opt)}</div>)}
                                    </div>
                                )}
                                {typeof q === 'object' && Array.isArray(q.subItems) && (
                                    <div style={{ marginTop: '4px' }}>
                                        {q.subItems.map((sub, sIdx) => (
                                            <div key={sIdx} className="glaf-bullet-item">
                                                <div className="glaf-bullet-char">☞</div>
                                                <div>{formatText(sub)}</div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-reference' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`glaf-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer glaf-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(block.val || block.page || '')}</span>
                </div>
            );
        }
    }
    // 00c. Psychology Dedicated Primitives (PSYC 1011)
    if (prefix === 'psych') {
        if (bType === 'chapter-header' || bType === 'psych-chapter-header') {
            const numText = block.number ? `CHAPTER ${block.number}` : '';
            return (
                <div key={idx} className={`chapter-header ${customClass}`} style={style}>
                    {numText && <span className="chapter-number">{formatText(numText)}</span>}
                    <span className="chapter-title">{formatText(block.title || block.body || '')}</span>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'psych-sub-header' || bType === 'sub-header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`psych-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'appetizer') {
            return (
                <div key={idx} className={`appetizer-block ${customClass}`} style={style}>
                    <span className="appetizer-label">{formatText(block.label || 'Learning Appetizer')}</span>
                    {formatText(block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'reference' || bType === 'reference-item') {
            return (
                <div key={idx} className={`reference-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'psych-cover' || bType === 'cover') {
            const contributorsList = Array.isArray(block.contributors)
                ? block.contributors
                : (Array.isArray(block.contributorsList) ? block.contributorsList : null);
            return (
                <div key={idx} className={`psych-cover-container ${customClass}`} style={style}>
                    <div style={{ fontSize: '16px', fontWeight: 'bold', textAlign: 'center' }}>
                        <div>{formatText(block.institution || 'Federal Democratic Republic of Ethiopia')}</div>
                        <div>{formatText(block.ministry || 'Ministry of Science and Higher Education')}</div>
                    </div>
                    <div>
                        <div className="psych-cover-title">{formatText(block.title || 'General Psychology')}</div>
                        <div className="psych-cover-code">{formatText(block.code || '(Psyc 1011)')}</div>
                    </div>
                    {contributorsList && (
                        <div className="psych-cover-contributors">
                            <b>Contributors:</b>
                            {contributorsList.map((c, cIdx) => (
                                <div key={cIdx} style={{ marginTop: '10px' }}>
                                    <b>{formatText(typeof c === 'object' ? c.name : c)}</b>
                                    {typeof c === 'object' && c.detail && (
                                        <>
                                            <br />
                                            <i>{formatText(c.detail)}</i>
                                        </>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                    <div style={{ textAlign: 'center', fontSize: '15px', marginTop: 'auto' }}>
                        <div>
                            <b>Revised and Edited by:</b>
                            <br />
                            {formatText(block.editor || 'Belay Tefera, Addis Ababa University')}
                        </div>
                        <div style={{ marginTop: '15px', fontWeight: 'bold' }}>{formatText(block.date || 'September, 2019')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'title-page') {
            return (
                <div key={idx} className={`title-page ${customClass}`} style={style}>
                    <div className="title-main">{formatText(block.main || block.title || '')}</div>
                    {block.sub && <div className="title-sub">{formatText(block.sub)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'contributor') {
            return (
                <div key={idx} className={`contributor-item ${customClass}`} style={style}>
                    <span className="contributor-name">{formatText(block.name || '')}</span>
                    {block.detail && <span className="contributor-detail">{formatText(block.detail)}</span>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'section-header') {
            return (
                <div key={idx} className={`section-header ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'overview') {
            return (
                <div key={idx} className={`overview-block ${customClass}`} style={style}>
                    <span className="overview-label">{formatText(block.title || 'Chapter Overview')}</span>
                    <div className="univ-p-block">{formatText(block.body || '')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'summary') {
            const listData = block.items || block.points;
            return (
                <div key={idx} className={`summary-block ${block.hideTitle ? 'no-title' : ''} ${customClass}`} style={style}>
                    {!block.hideTitle && <span className="summary-label">{formatText(block.title || 'Summary')}</span>}
                    {block.body && <div className="univ-p-block">{formatText(block.body)}</div>}
                    {Array.isArray(listData) && (
                        <ul>
                            {listData.map((p, pIdx) => (
                                <li key={pIdx}>{formatText(typeof p === 'object' && p !== null ? p.text : p)}</li>
                            ))}
                        </ul>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'definition-box') {
            return (
                <div key={idx} className={`definition-highlight ${customClass}`} style={style}>
                    {block.title && (
                        <div style={{ fontWeight: 'bold', fontStyle: 'normal', marginBottom: '4px' }}>
                            {formatText(block.title)}
                        </div>
                    )}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && (
                        <ul>
                            {block.items.map((it, iIdx) => (
                                <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                            ))}
                        </ul>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'psych-box' || bType === 'reflection' || bType === 'brainstorming-questions' || bType === 'academic-container') {
            const isRef = bType === 'reflection';
            const labelText = block.title || block.label || (isRef ? 'Reflection' : 'Brainstorming Questions');
            const listData = block.questions || block.items || block.points;
            const boxVariantClass = block.variant === 'white' ? 'box-white' : '';
            return (
                <div key={idx} className={`academic-container ${customClass}`} style={style}>
                    {!block.hideLabel && <span className="academic-label">{formatText(labelText)}</span>}
                    <div className={`academic-box ${boxVariantClass}`}>
                        {block.body && <div>{formatText(block.body)}</div>}
                        {Array.isArray(listData) && listData.length > 0 && (
                            <ul style={{ marginTop: block.body ? '6px' : '0' }}>
                                {listData.map((q, qIdx) => (
                                    <li key={qIdx}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</li>
                                ))}
                            </ul>
                        )}
                        {block.table && Array.isArray(block.table.rows) && (
                            <table className="univ-table">
                                <tbody>
                                    {block.table.rows.map((row, rIdx) => (
                                        <tr key={rIdx}>
                                            {Array.isArray(row) && row.map((cell, cIdx) => {
                                                const isHeader = rIdx === 0 && block.table.headerStyle !== false;
                                                const Tag = isHeader ? 'th' : 'td';
                                                return (
                                                    <Tag key={cIdx}>
                                                        {Array.isArray(cell) ? (
                                                            <ul>
                                                                {cell.map((it, itIdx) => (
                                                                    <li key={itIdx}>{formatText(it)}</li>
                                                                ))}
                                                            </ul>
                                                        ) : (
                                                            formatText(cell)
                                                        )}
                                                    </Tag>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'discussion-questions' || bType === 'review-questions') {
            const listData = block.questions || block.items || [];
            return (
                <div key={idx} className={`psych-discussion-box ${customClass}`} style={style}>
                    <div className="psych-discussion-header">{formatText(block.title || 'Discussion Questions')}</div>
                    <ol style={{ paddingLeft: '22px', margin: 0 }}>
                        {listData.map((q, qIdx) => (
                            <li key={qIdx} style={{ marginBottom: '8px', textAlign: 'justify', fontSize: '14.5px' }}>
                                {formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}
                            </li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'psych-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`psych-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="psych-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'list' || bType === 'bullet-list') {
            const ulStyle = (style?.listStyle || style?.listStyleType)
                ? { listStyle: style.listStyle, listStyleType: style.listStyleType }
                : undefined;
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ul style={ulStyle}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ul>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            const olStyle = (style?.listStyle || style?.listStyleType)
                ? { listStyle: style.listStyle, listStyleType: style.listStyleType }
                : undefined;
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol start={block.start || 1} type={block.listType || undefined} style={olStyle}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'nested-list') {
            return (
                <div key={idx} className={`univ-list-block type-${block.listType || 'disc'} ${customClass}`} style={style}>
                    {(block.items || []).map((it, nIdx) => (
                        <li key={nIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'canvas') {
            return (
                <div key={idx} className={`univ-canvas-placeholder ${customClass}`} style={{ width: block.w || '100%', height: block.h || '200px', ...style }}>
                    [ RASTER IMAGE: {block.label || 'Empty'} ]
                </div>
            );
        }

        if (bType === 'toc' || bType === 'psych-toc') {
            return (
                <div key={idx} className={`toc-container ${customClass}`} style={style}>
                    {(block.entries || block.items || []).map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`toc-entry level-${lvl}`}>
                                <span className="toc-text">{formatText(text)}</span>
                                <span className="toc-dots"></span>
                                <span className="toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'header') {
            return (
                <div key={idx} className={`univ-h-block ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00d. Anthropology Dedicated Primitives (ANTH 1012)
    if (prefix === 'anthro') {
        const getAnthroIconNode = (iconKind, customUrl) => {
            const isBooks = iconKind === 'books' || iconKind === 'reading';
            const src = customUrl || (isBooks ? 'icon-books.png' : 'icon-question-man.png');
            const fallbackSvg = isBooks ? (
                <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
            ) : (
                <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
            );
            return (
                <div className="anthro-callout-icon">
                    <DynamicImage src={src} alt="" bookTitle={effectiveBookTitle} fallbackNode={fallbackSvg} />
                </div>
            );
        };

        const anthroBoxStyle = { ...style };
        if (block.bg) anthroBoxStyle.backgroundColor = block.bg;
        if (block.borderColor) anthroBoxStyle.borderColor = block.borderColor;
        if (block.textColor) anthroBoxStyle.color = block.textColor;

        if (bType === 'unit-header' || bType === 'anthro-unit-header') {
            const unitNumWordMap = { 'one': '1', 'two': '2', 'three': '3', 'four': '4', 'five': '5', 'six': '6', 'seven': '7' };
            const rawUnitTitle = String(block.title || block.body || '');
            const mappedUnitNum = unitNumWordMap[String(block.number || '').trim().toLowerCase()] || '';
            const fullUnitTitle = (mappedUnitNum && !/^\d+\./.test(rawUnitTitle.trim()))
                ? `${mappedUnitNum}. ${rawUnitTitle}`
                : rawUnitTitle;
            const unitLabelText = String(block.number || '').toLowerCase() === 'three'
                ? 'Unit-Three'
                : `Unit ${block.number || ''}`;
            return (
                <div key={idx} className={`anthro-unit-header ${customClass}`} style={style}>
                    <span className="anthro-unit-label">{unitLabelText}</span>
                    <span className="anthro-unit-title">{formatText(fullUnitTitle)}</span>
                    <span className="anthro-unit-hours">Study Hours: {block.hours || ''}</span>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'callout-box') {
            return (
                <div key={idx} className={`anthro-callout ${customClass}`} style={anthroBoxStyle}>
                    {!block.hideIcon && getAnthroIconNode(block.icon || 'question', block.iconUrl)}
                    <div className="anthro-callout-content">
                        <span className="anthro-callout-title">{formatText(block.label || block.title || '')}</span>
                        {block.body && formatText(block.body)}
                        {Array.isArray(block.items) && (
                            <div className="anthro-list">
                                {block.items.map((it, iIdx) => (
                                    <div key={iIdx} className="anthro-list-item">
                                        <DynamicImage
                                            src="bullet-swirl.png"
                                            alt="➢"
                                            className="anthro-bullet-img"
                                            bookTitle={effectiveBookTitle}
                                            fallbackNode={<div className="anthro-bullet-char">➢</div>}
                                        />
                                        <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'reflection-box' || bType === 'reflection' || bType === 'prompt-box') {
            const list = block.items || block.questions;
            return (
                <div key={idx} className={`anthro-reflection-box ${customClass}`} style={anthroBoxStyle}>
                    {!block.hideIcon && getAnthroIconNode('question', block.iconUrl)}
                    <div className="anthro-callout-content">
                        {(block.label || block.title || !customClass.includes('continuation')) && (
                            <span className="anthro-reflection-title">
                                {formatText(block.label || block.title || 'Reflect your views on the following questions.')}
                            </span>
                        )}
                        {block.body && <div className="anthro-callout-body">{formatText(block.body)}</div>}
                        {Array.isArray(list) && (
                            <div className="anthro-list">
                                {list.map((it, iIdx) => (
                                    <div key={iIdx} className="anthro-list-item">
                                        {block.bullet === 'dash' ? (
                                            <div className="anthro-bullet-char">-</div>
                                        ) : (
                                            <DynamicImage
                                                src="bullet-swirl.png"
                                                alt="➢"
                                                className="anthro-bullet-img"
                                                bookTitle={effectiveBookTitle}
                                                fallbackNode={<div className="anthro-bullet-char">➢</div>}
                                            />
                                        )}
                                        <div>{formatText(typeof it === 'object' && it !== null ? (it.text || it.question) : it)}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {block.footer && <div className="anthro-callout-footer">{formatText(block.footer)}</div>}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'reading-box' || bType === 'reading' || bType === 'case-box') {
            const list = block.items || block.questions;
            return (
                <div key={idx} className={`anthro-reading-box ${customClass}`} style={anthroBoxStyle}>
                    {!block.hideIcon && getAnthroIconNode('reading', block.iconUrl)}
                    <div className="anthro-callout-content">
                        {(block.label || block.title || !customClass.includes('continuation')) && (
                            <span className="anthro-reading-title">
                                {formatText(block.label || block.title || 'Reading & Discussion')}
                            </span>
                        )}
                        {block.body && <div className="anthro-callout-body">{formatText(block.body)}</div>}
                        {Array.isArray(list) && (
                            <div className="anthro-list">
                                {list.map((it, iIdx) => (
                                    <div key={iIdx} className="anthro-list-item">
                                        {block.bullet === 'dash' ? (
                                            <div className="anthro-bullet-char">-</div>
                                        ) : (
                                            <DynamicImage
                                                src="bullet-swirl.png"
                                                alt="➢"
                                                className="anthro-bullet-img"
                                                bookTitle={effectiveBookTitle}
                                                fallbackNode={<div className="anthro-bullet-char">➢</div>}
                                            />
                                        )}
                                        <div>{formatText(typeof it === 'object' && it !== null ? (it.text || it.question) : it)}</div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {block.footer && <div className="anthro-callout-footer">{formatText(block.footer)}</div>}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'unit-outcomes' || bType === 'outcomes') {
            const useCheck = block.bullet === 'check' || block.bullet === 'checkmark';
            return (
                <div key={idx} className={`anthro-outcomes-box ${block.borderless ? 'borderless' : ''} ${customClass}`} style={anthroBoxStyle}>
                    <span className="anthro-outcomes-title">
                        {formatText(block.title || 'Module Learning Competencies / Outcomes:')}
                    </span>
                    {block.subtitle && <span className="anthro-outcomes-sub">{formatText(block.subtitle)}</span>}
                    {block.body && formatText(block.body)}
                    {Array.isArray(block.items) && (
                        <div className="anthro-list">
                            {block.items.map((it, iIdx) => (
                                <div key={iIdx} className="anthro-list-item">
                                    {useCheck ? (
                                        <div className="anthro-bullet-char">✓</div>
                                    ) : (
                                        <DynamicImage
                                            src="bullet-swirl.png"
                                            alt="➢"
                                            className="anthro-bullet-img"
                                            bookTitle={effectiveBookTitle}
                                            fallbackNode={<div className="anthro-bullet-char">➢</div>}
                                        />
                                    )}
                                    <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                                </div>
                            ))}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'bullet-list' || bType === 'anthro-bullet-list') {
            const charMap = { 'arrow': '➢', 'check': '✓', 'dot': '•', 'square': '▪', 'star': '❖', 'diamond': '❖', 'default': '•' };
            const isCharMode = block.bullet === 'char' || block.bullet === 'dot' || block.bullet === 'square' || Boolean(block.char);
            let bImg = 'bullet-swirl.png';
            let fallbackChar = '➢';
            if (block.bullet === 'spark' || block.bullet === 'diamond' || block.bullet === 'star') { bImg = 'bullet-spark.png'; fallbackChar = '❖'; }
            if (block.bullet === 'checkmark' || block.bullet === 'check') { bImg = 'bullet-check.png'; fallbackChar = '✓'; }
            const bulletChar = block.char || charMap[block.bullet] || charMap['default'];

            return (
                <div key={idx} className={`anthro-list ${customClass}`} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="anthro-list-item">
                            {isCharMode ? (
                                <div className="anthro-bullet-char">{bulletChar}</div>
                            ) : (
                                <DynamicImage
                                    src={block.bulletImg || bImg}
                                    alt={fallbackChar}
                                    className="anthro-bullet-img"
                                    bookTitle={effectiveBookTitle}
                                    fallbackNode={<div className="anthro-bullet-char">{fallbackChar}</div>}
                                />
                            )}
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'anthro-toc' || bType === 'toc') {
            const entries = block.items || block.entries || [];
            return (
                <div key={idx} className={`anthro-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => (
                        <div key={eIdx} className={`anthro-toc-item anthro-toc-level-${entry.level || 0}`}>
                            <span>{formatText(entry.text || entry.label || '')}</span>
                            <div className="anthro-toc-dots"></div>
                            <span className="anthro-toc-page">{entry.page || ''}</span>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'title-block') {
            return (
                <div key={idx} className={`anthro-title-block ${customClass}`} style={style}>
                    {block.top && <div className="anthro-title-sub">{formatText(block.top)}</div>}
                    <div className="anthro-title-main">{formatText(block.main || block.title || '')}</div>
                    {block.bottom && <div className="anthro-title-sub">{formatText(block.bottom)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`anthro-reference ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'term-header') {
            return (
                <div key={idx} className={`anthro-term ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'kv-list') {
            return (
                <div key={idx} className={`anthro-kv-container ${customClass}`} style={style}>
                    {(block.items || []).map((row, rIdx) => (
                        <div key={rIdx} className="anthro-kv-row">
                            <div className="anthro-kv-label">{formatText(row.label)}</div>
                            <div className="anthro-kv-separator">:</div>
                            <div className="anthro-kv-value">{formatText(row.value)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'anthro-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const inferredBlue = block.headerBg === '#5b9bd5' ? 'blue-theme' : '';
            const mergedTableClass = [
                'anthro-table',
                block.greyTheme ? 'grey-theme' : '',
                inferredBlue,
                block.tableClass || ''
            ].filter(Boolean).join(' ');
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={mergedTableClass} data-header-bg={block.headerBg || undefined}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = {};
                                        if (isHeader) {
                                            if (block.headerBg) cellStyle.backgroundColor = block.headerBg;
                                            if (block.headerColor) cellStyle.color = block.headerColor;
                                        }
                                        if (typeof c === 'object' && c !== null) {
                                            if (c.bg) cellStyle.backgroundColor = c.bg;
                                            if (c.color) cellStyle.color = c.color;
                                            if (c.align) cellStyle.textAlign = c.align;
                                            if (c.bold) cellStyle.fontWeight = 'bold';
                                            if (c.italic) cellStyle.fontStyle = 'italic';
                                        }
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'footnote') {
            return (
                <div key={idx} className={`anthro-footnote ${customClass}`} style={style}>
                    {block.number && <sup>{formatText(String(block.number))} </sup>}
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'header' || bType === 'sub-header') {
            return (
                <div key={idx} className={`univ-h-block ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00e. Entrepreneurship Dedicated Primitives (MGMT 1012)
    if (prefix === 'entre') {
        if (bType === 'chapter-header' || bType === 'entre-chapter-header') {
            const numText = block.number ? `CHAPTER ${block.number}: ` : '';
            return (
                <div key={idx} className={`entre-chapter-title ${customClass}`} style={style}>
                    {numText}{formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`entre-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`entre-cover-container ${customClass}`} style={style}>
                    <div className="entre-cover-title">{formatText(block.title || 'Entrepreneurship')}</div>
                    {(block.svgCode || block.url || block.src) && (
                        <DynamicImage
                            src={block.url || block.src}
                            svgCode={block.svgCode}
                            alt="Cover Diagram"
                            style={{ maxHeight: '260px', width: 'auto' }}
                            bookTitle={effectiveBookTitle}
                        />
                    )}
                    <div className="entre-cover-institution">
                        {formatText(block.institution || 'Ministry of Science and Higher Education (MoSHE)')}
                    </div>
                    {Array.isArray(block.authors) && (
                        <div className="entre-cover-authors">
                            <b>Prepared by:</b>
                            {block.authors.map((a, aIdx) => <div key={aIdx}>{formatText(a)}</div>)}
                        </div>
                    )}
                    <div style={{ fontWeight: 'bold', fontSize: '15px', marginTop: 'auto' }}>
                        <div>{formatText(block.location || 'Addis Ababa, Ethiopia')}</div>
                        <div style={{ marginTop: '4px' }}>{formatText(block.date || 'September 2019')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-case' || bType === 'case-box') {
            return (
                <div key={idx} className={`entre-case-box ${customClass}`} style={style}>
                    <span className="entre-case-label">{formatText(block.label || block.title || 'Case Study')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '6px' }}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-activity' || bType === 'activity-box' || bType === 'activity') {
            const rawNum = block.number ? String(block.number).trim() : '';
            const numHasWord = /^(activity|practical)/i.test(rawNum);
            const tagLabel = rawNum ? (numHasWord ? rawNum : `Activity ${rawNum}`) : 'Activity';
            const rawTitle = block.title ? String(block.title).trim() : '';
            const titleIsDup = rawTitle && rawTitle.replace(/[:.\s]+$/g, '').toLowerCase() === tagLabel.replace(/[:.\s]+$/g, '').toLowerCase();
            const showTag = !block.hideTag;
            const showInstructionsBottom = block.instructionsPosition === 'bottom';
            const instrNode = block.instructions ? (
                <div style={{ marginTop: showInstructionsBottom ? '8px' : '4px' }}>
                    {block.hideInstructionsLabel ? null : <b>Instructions: </b>}
                    {formatText(block.instructions)}
                </div>
            ) : null;
            return (
                <div key={idx} className={`entre-activity-box ${customClass}`} style={style}>
                    {showTag && <div className="entre-activity-tag">{tagLabel}</div>}
                    {rawTitle && !titleIsDup && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(rawTitle)}</div>}
                    {block.objective && <div><b>Objective of activity:</b> {formatText(block.objective)}</div>}
                    {!showInstructionsBottom && instrNode}
                    {block.body && <div style={{ marginTop: '8px' }}>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '6px', display: block.listBullet ? 'flex' : 'block', gap: block.listBullet ? '8px' : undefined }}>
                            {block.listBullet && <span className="entre-bullet-char">{block.listBullet === 'dot' ? '•' : block.listBullet}</span>}
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {showInstructionsBottom && instrNode}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-reflection' || bType === 'reflection-box' || bType === 'reflection') {
            return (
                <div key={idx} className={`entre-reflection-box ${customClass}`} style={style}>
                    <span className="entre-reflection-label">{formatText(block.label || block.title || 'Reflection Question')}:</span>
                    <div style={{ fontStyle: 'italic' }}>{formatText(block.body || '')}</div>
                    {Array.isArray(block.items) && (
                        <ul style={{ marginTop: '6px', paddingLeft: '20px' }}>
                            {block.items.map((it, iIdx) => <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>)}
                        </ul>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'hand': '☞', 'pen': '☞', 'arrow': '➢', 'check': '✓', 'square': '▪', 'chevron': '➤', 'circle': '○', 'diamond': '❖', 'dot': '•', 'default': '•' };
            const explicitPrefixRe = /^(?:Step\s+\d+\b|\d+(?:\.\d+)*[.)]|\d+\.\d+\b|[ivxIVX]{1,4}\)|[ivxIVX]{1,4}\.(?=\s|$)|[a-zA-Z][.)](?=\s|$))/;
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => {
                        const rawVal = typeof text === 'object' && text !== null ? (text.text || '') : String(text || '');
                        const plainVal = rawVal.replace(/<[^>]+>/g, '').trim();
                        const suppressBullet = block.bullet === 'none' || ((block.bullet === 'dot' || block.bullet === 'default' || !block.bullet) && explicitPrefixRe.test(plainVal));
                        return (
                            <div key={bIdx} className={`entre-bullet-item ${suppressBullet ? 'entre-numbered-item' : ''}`}>
                                {!suppressBullet && (
                                    block.bullet === 'spark' ? (
                                        <DynamicImage
                                            src="bullet-spark.png"
                                            alt="✦"
                                            className="entre-bullet-img"
                                            bookTitle={effectiveBookTitle}
                                            fallbackNode={<div className="entre-bullet-char">✦</div>}
                                        />
                                    ) : (
                                        <div className="entre-bullet-char">{charMap[block.bullet] || charMap['default']}</div>
                                    )
                                )}
                                <div>{formatText(rawVal)}</div>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-likert-grid' || bType === 'self-assessment') {
            return (
                <div key={idx} className={customClass} style={style}>
                    <table className="entre-likert-table">
                        <tbody>
                            <tr>
                                <th style={{ width: '45px' }}>S. No</th>
                                <th>Characteristic</th>
                                <th style={{ width: '30px' }}>1</th>
                                <th style={{ width: '30px' }}>2</th>
                                <th style={{ width: '30px' }}>3</th>
                                <th style={{ width: '30px' }}>4</th>
                                <th style={{ width: '30px' }}>5</th>
                            </tr>
                            {(block.rows || []).map((r, rIdx) => (
                                <tr key={rIdx}>
                                    <td style={{ textAlign: 'center' }}>{r.no || r.sno || ''}</td>
                                    <td>{formatText(r.text || r.characteristic || '')}</td>
                                    <td></td><td></td><td></td><td></td><td></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-form' || bType === 'form-fields' || bType === 'form-row') {
            const hasList = Array.isArray(block.lines) || Array.isArray(block.items);
            const lines = block.lines || block.items || (block.label ? [block] : []);
            return (
                <div key={idx} className={customClass} style={style}>
                    {hasList && block.label && <div className="entre-form-heading">{formatText(block.label)}</div>}
                    {lines.map((line, lIdx) => {
                        const labelText = typeof line === 'string' ? line : line.label;
                        const lineWidth = typeof line === 'object' && line.width ? line.width : 'auto';
                        const noLine = typeof line === 'object' && line.noLine;
                        const extraLines = typeof line === 'object' && line.extraLines ? Number(line.extraLines) : 0;
                        return (
                            <React.Fragment key={lIdx}>
                                <div className="entre-form-row">
                                    <span className="entre-form-label">{formatText(labelText)}</span>
                                    {!noLine && <span className="entre-form-line" style={{ width: lineWidth }}></span>}
                                </div>
                                {extraLines > 0 && Array.from({ length: extraLines }).map((_, eIdx) => (
                                    <div key={`ex-${eIdx}`} className="entre-answer-line"></div>
                                ))}
                            </React.Fragment>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`entre-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="entre-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-ansoff-matrix' || bType === 'ansoff-matrix') {
            return (
                <div key={idx} className={customClass} style={style}>
                    <table className="entre-ansoff-matrix">
                        <tbody>
                            <tr>
                                <td></td>
                                <td className="entre-label-axis">Existing Products</td>
                                <td className="entre-label-axis">New Products</td>
                            </tr>
                            <tr>
                                <td className="entre-label-axis" style={{ writingMode: 'vertical-lr', transform: 'rotate(180deg)' }}>Existing Markets</td>
                                <td className="entre-ansoff-quadrant">Market Penetration</td>
                                <td className="entre-ansoff-quadrant" style={{ background: '#e8f0fe' }}>Product Development</td>
                            </tr>
                            <tr>
                                <td className="entre-label-axis" style={{ writingMode: 'vertical-lr', transform: 'rotate(180deg)' }}>New Markets</td>
                                <td className="entre-ansoff-quadrant" style={{ background: '#e8f0fe' }}>Market Development</td>
                                <td className="entre-ansoff-quadrant" style={{ background: '#fce8e6' }}>Diversification</td>
                            </tr>
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-toc' || bType === 'toc') {
            return (
                <div key={idx} className={`entre-toc-container ${customClass}`} style={style}>
                    {(block.entries || block.items || []).map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`entre-toc-item entre-toc-level-${lvl}`}>
                                <span className="entre-toc-text">{formatText(text)}</span>
                                <span className="entre-toc-dots"></span>
                                <span className="entre-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'entre-review' || bType === 'review-questions') {
            const qs = block.questions || block.items || [];
            const hasExplicitNum = qs.some((q) => {
                const s = String(typeof q === 'object' && q !== null ? (q.text || q.question || '') : q).replace(/<[^>]+>/g, '').trim();
                return /^\d+[.)]\s+/.test(s);
            });
            const linesPerQ = block.linesPerQuestion ? Number(block.linesPerQuestion) : 0;
            const leadingLines = block.leadingLines ? Number(block.leadingLines) : 0;
            return (
                <div key={idx} className={`entre-review-box ${customClass}`} style={style}>
                    {block.title && !block.hideTitle && <div className="entre-review-header">{formatText(block.title)}</div>}
                    {leadingLines > 0 && Array.from({ length: leadingLines }).map((_, lIdx) => (
                        <div key={`lead-${lIdx}`} className="entre-answer-line"></div>
                    ))}
                    {hasExplicitNum ? (
                        <div className="entre-review-list">
                            {qs.map((q, qIdx) => (
                                <div key={qIdx} className="entre-review-q">
                                    <div>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</div>
                                    {linesPerQ > 0 && Array.from({ length: linesPerQ }).map((_, lIdx) => (
                                        <div key={`ans-${lIdx}`} className="entre-answer-line"></div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <ol style={{ paddingLeft: '22px', margin: 0 }}>
                            {qs.map((q, qIdx) => (
                                <li key={qIdx} style={{ marginBottom: '10px', textAlign: 'justify', fontSize: '14.5px' }}>
                                    <div>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</div>
                                    {linesPerQ > 0 && Array.from({ length: linesPerQ }).map((_, lIdx) => (
                                        <div key={`ans-${lIdx}`} className="entre-answer-line"></div>
                                    ))}
                                </li>
                            ))}
                        </ol>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00f. History Dedicated Primitives (HIST 1012)
    if (prefix === 'history') {
        const histStyle = { position: 'relative', zIndex: 2, ...style };

        if (bType === 'history-cover') {
            return (
                <div key={idx} className={`history-cover-frame ${customClass}`} style={{ minHeight: '1010px', ...histStyle }}>
                    <div className="history-bolt" style={{ top: -10, left: -10 }}></div>
                    <div className="history-bolt" style={{ top: -10, right: -10 }}></div>
                    <div className="history-bolt" style={{ bottom: -10, left: -10 }}></div>
                    <div className="history-bolt" style={{ bottom: -10, right: -10 }}></div>
                    <div style={{ width: '100%' }}>
                        <div className="history-header-text">
                            {formatText(block.topHeader || 'History of Ethiopia and the Horn Module (Hist.1102)')}
                        </div>
                        {block.title && (
                            <div className="history-cover-title">
                                {formatText(block.title)}
                            </div>
                        )}
                        {(block.sections || []).map((sec, sIdx) => (
                            <div key={sIdx} style={{ width: '100%' }}>
                                {sec.heading && (
                                    <div className="history-cover-section-bar">
                                        {formatText(sec.heading)}
                                    </div>
                                )}
                                <table className="history-cover-table">
                                    <tbody>
                                        {(sec.rows || []).map((r, rIdx) => (
                                            <tr key={rIdx}>
                                                <td>{formatText(r[0] || '')}</td>
                                                <td>{formatText(r[1] || '')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ))}
                    </div>
                    <div style={{ width: '100%', marginTop: 'auto' }}>
                        {block.dateLocation && (
                            <div className="history-cover-date">
                                {formatText(block.dateLocation)}
                            </div>
                        )}
                        {block.footer && (
                            <div className="history-cover-footer">
                                {formatText(block.footer)}
                            </div>
                        )}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'history-header') {
            return (
                <div key={idx} className={`history-header-text ${customClass}`} style={histStyle}>
                    {formatText(block.title || block.body || 'History of Ethiopia and the Horn Module (Hist.1102)')}
                </div>
            );
        }

        if (bType === 'history-unit-header' || bType === 'unit-header' || bType === 'chapter-header') {
            const hrsText = block.hours ? ` (${/hour|hr/i.test(String(block.hours)) ? block.hours : `${block.hours} hours`})` : '';
            return (
                <div key={idx} className={`history-unit-title ${customClass}`} style={histStyle}>
                    UNIT {block.number || ''}
                    <br />
                    {formatText(block.title || block.body || '')}{hrsText}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'history-arrow-list' || bType === 'bullet-list') {
            return (
                <ul key={idx} className={`history-arrow-list ${customClass}`} style={histStyle}>
                    {(block.items || []).map((it, iIdx) => (
                        <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </ul>
            );
        }

        if (bType === 'history-sub-list' || bType === 'bulleted-list') {
            return (
                <ul key={idx} className={`history-sub-list ${customClass}`} style={histStyle}>
                    {(block.items || []).map((it, iIdx) => (
                        <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </ul>
            );
        }

        if (bType === 'history-check-list') {
            return (
                <ul key={idx} className={`history-check-list ${customClass}`} style={histStyle}>
                    {(block.items || []).map((it, iIdx) => (
                        <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </ul>
            );
        }

        if (bType === 'numbered-list' || bType === 'history-numbered-list') {
            return (
                <ol key={idx} className={`history-numbered-list ${customClass}`} start={block.start || 1} style={histStyle}>
                    {(block.items || []).map((it, iIdx) => (
                        <li key={iIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </ol>
            );
        }

        if (bType === 'history-source-line' || bType === 'source-line') {
            return (
                <div key={idx} className={`history-source-line ${customClass}`} style={histStyle}>
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'history-toc-table' || block.variant === 'toc' || customClass.includes('history-toc-table')) {
            return (
                <table key={idx} className={`history-toc-table ${customClass}`} style={histStyle}>
                    <tbody>
                        {(block.rows || []).map((row, rIdx) => {
                            const isObj = row && !Array.isArray(row) && typeof row === 'object';
                            const cells = isObj ? (row.cells || []) : (Array.isArray(row) ? row : []);
                            const rowClass = isObj && row.rowType === 'unit' ? 'toc-unit-row' : 'toc-section-row';
                            return (
                                <tr key={rIdx} className={rowClass}>
                                    <td>{formatText(cells[0] || '')}</td>
                                    <td className="toc-page">{formatText(cells[1] || '')}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            );
        }

        if (bType === 'table' && Array.isArray(block.rows)) {
            const isGreen = block.variant === 'green' || customClass.includes('history-table-green');
            const isCover = block.variant === 'cover' || customClass.includes('history-cover-table');
            const tblClass = isGreen
                ? `history-table-green ${customClass}`
                : isCover
                ? `history-cover-table ${customClass}`
                : `history-table-white ${customClass}`;
            return (
                <div key={idx} className="book-table-wrapper" style={histStyle}>
                    {block.title && (
                        <div className="book-table-title history-table-caption">
                            {formatText(block.title)}
                        </div>
                    )}
                    <table className={tblClass}>
                        <tbody>
                            {block.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((cell, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const isCellObj = typeof cell === 'object' && cell !== null;
                                        const cellContent = isCellObj ? cell.text : cell;
                                        const cellStyle = isCellObj ? {
                                            backgroundColor: cell.bg || undefined,
                                            color: cell.color || undefined,
                                            textAlign: cell.align || undefined,
                                            fontWeight: cell.bold ? 'bold' : undefined,
                                            fontStyle: cell.italic ? 'italic' : undefined,
                                            verticalAlign: cell.vAlign || undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={isCellObj ? cell.colSpan : undefined} rowSpan={isCellObj ? cell.rowSpan : undefined} style={cellStyle}>
                                                {formatText(cellContent)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (block.url || block.src || block.imageUrl || block.img || block.svgCode || bType === 'graphic' || bType === 'figure' || bType.includes('image')) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const titleText = block.title || '';
            const sourceText = block.source || block.caption || '';
            const isPicture = /^picture\b/i.test(String(titleText).trim());
            const figStyle = { ...histStyle };
            delete figStyle.height;
            return (
                <div key={idx} className={`history-figure-block ${customClass}`} style={figStyle}>
                    {titleText && (
                        <div className={`history-figure-title ${isPicture ? 'is-picture' : ''}`}>
                            {formatText(titleText)}
                        </div>
                    )}
                    <DynamicImage
                        src={imgUrl}
                        svgCode={block.svgCode}
                        alt={titleText || sourceText || ''}
                        className="book-graphic-img"
                        bookTitle={bookTitle}
                    />
                    {sourceText && (
                        <div className="history-source-line">
                            {formatText(sourceText)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={histStyle}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'header' || bType === 'sub-header') {
            return (
                <div key={idx} className={`univ-h-block ${customClass}`} style={histStyle}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00g. Emerging Technology Dedicated Primitives (EMTE 1012)
    if (prefix === 'emte' || prefix === 'emerging') {
        if (bType === 'emte-top-header' || bType === 'top-header') {
            return (
                <div key={idx} className={`emte-top-header ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                </div>
            );
        }

        if (bType === 'emte-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`emte-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`emte-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-activity' || bType === 'activity-box' || bType === 'activity') {
            const leadText = block.prompt || block.body || '';
            const isGrid = Boolean(block.grid || block.twoColumns);
            const itemChar = block.itemBullet === 'dot' ? '•' : (block.itemBullet === 'arrow' ? '➢' : (leadText ? '•' : '➢'));
            const itemsClass = [
                isGrid ? 'emte-activity-grid' : '',
                leadText ? 'emte-activity-subitems' : ''
            ].filter(Boolean).join(' ');
            return (
                <div key={idx} className={`emte-activity-box ${customClass}`} style={style}>
                    <span className="emte-activity-tag">{formatText(block.label || block.title || 'Activity')}</span>
                    {leadText && (
                        <div className="emte-bullet-item">
                            <div className="emte-bullet-char">➢</div>
                            <div>{formatText(leadText)}</div>
                        </div>
                    )}
                    {Array.isArray(block.items) && block.items.length > 0 && (
                        <div className={itemsClass}>
                            {block.items.map((it, iIdx) => (
                                <div key={iIdx} className="emte-bullet-item">
                                    <div className="emte-bullet-char">{itemChar}</div>
                                    <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                                </div>
                            ))}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-outcomes' || bType === 'outcomes') {
            return (
                <div key={idx} className={`emte-outcomes-box ${customClass}`} style={style}>
                    <span className="emte-outcomes-title">
                        {formatText(block.title || 'After completing this chapter, the students will be able to:')}
                    </span>
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="emte-bullet-item">
                            <div className="emte-bullet-char">➢</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'arrow': '➢', 'dot': '•', 'circle': '○', 'check': '✓', 'dash': '-', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="emte-bullet-item">
                            <div className="emte-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <ol key={idx} start={block.start || 1} className={`emte-numbered-list ${customClass}`} style={style}>
                    {(block.items || []).map((it, nIdx) => (
                        <li key={nIdx}>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</li>
                    ))}
                    {renderAIExtension(block, actions)}
                </ol>
            );
        }

        if (bType === 'emte-logo-row') {
            return (
                <div key={idx} className={`emte-cover-logos-row ${customClass}`} style={style}>
                    {(block.images || []).map((img, lIdx) => (
                        <DynamicImage
                            key={lIdx}
                            src={typeof img === 'string' ? img : (img.url || img.src)}
                            alt={typeof img === 'object' && img !== null ? (img.alt || 'Logo') : 'Logo'}
                            bookTitle={effectiveBookTitle}
                        />
                    ))}
                </div>
            );
        }

        if (bType !== 'emte-cover' && bType !== 'cover' && (bType === 'emte-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode)) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`univ-graphic-container ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="emte-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-footer' || bType === 'footer') {
            const num = block.val || block.page || '';
            return (
                <div key={idx} className={`book-footer univ-footer emte-footer ${customClass}`} style={style}>
                    <span className="footer-page">{`{ ${num} }`}</span>
                </div>
            );
        }

        if (bType === 'emte-formula' || bType === 'formula-box') {
            return (
                <div key={idx} className={`emte-formula-box ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-review-questions' || bType === 'review-questions') {
            const qs = block.questions || block.items || [];
            return (
                <div key={idx} className={`emte-review-questions ${customClass}`} style={style}>
                    <div className="emte-review-header">{formatText(block.title || 'Chapter Review Questions')}</div>
                    <ol>
                        {qs.map((q, qIdx) => (
                            <li key={qIdx}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-toc' || bType === 'emte-tof' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`emte-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`emte-toc-item emte-toc-level-${lvl}`}>
                                <span className="emte-toc-text">{formatText(text)}</span>
                                <span className="emte-toc-dots"></span>
                                <span className="emte-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-bib-item' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`emte-bib-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'emte-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`emte-cover-container ${customClass}`} style={style}>
                    <div className="emte-cover-top">{formatText(block.topHeader || block.topTitle || '')}</div>
                    {Array.isArray(block.logos) && (
                        <div className="emte-cover-logos">
                            {block.logos.map((l, lIdx) => (
                                <DynamicImage key={lIdx} src={typeof l === 'string' ? l : l.src} alt="Logo" bookTitle={effectiveBookTitle} />
                            ))}
                        </div>
                    )}
                    <div className="emte-cover-title">{formatText(block.title || '')}</div>
                    <div className="emte-cover-code">{formatText(block.code || '')}</div>
                    {Array.isArray(block.credits) && (
                        <div className="emte-cover-credits">
                            {block.credits.map((c, cIdx) => <div key={cIdx}>{formatText(c)}</div>)}
                        </div>
                    )}
                    <div className="emte-cover-date">{formatText(block.date || '')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    
    // 00h. Moral & Citizenship Education / Civics Dedicated Primitives (MCED 1011 / MCIE 1012)
    if (prefix === 'mced') {
        if (bType === 'mced-top-banner') {
            return (
                <div key={idx} className={`mced-top-banner ${customClass}`} style={style}>
                    {formatText(block.title || block.body || 'MORAL AND CITIZENSHIP EDUCATION (MCED 1011)')}
                </div>
            );
        }

        if (bType === 'mced-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`mced-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-epigraph' || bType === 'epigraph') {
            return (
                <div key={idx} className={`mced-epigraph ${customClass}`} style={style}>
                    {formatText(block.quote || block.body || '')}
                    {block.author && <b>- {formatText(block.author)}</b>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`mced-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-activity' || bType === 'activity-box' || bType === 'activity') {
            const activityLabel = block.label !== undefined ? block.label : (block.title || 'Class Activity:');
            return (
                <div key={idx} className={`mced-activity-box ${customClass}`} style={style}>
                    {activityLabel && <span className="mced-activity-tag">{formatText(activityLabel)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="mced-bullet-item">
                            <div className="mced-bullet-char">•</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'circle': '•', 'opencircle': 'o', 'check': '✓', 'arrow': '➢', 'diamond': '❖', 'squarecheck': '☑', 'solidsquare': '▪', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="mced-bullet-item">
                            <div className="mced-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol start={block.start || undefined} type={block.listType || undefined} style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType !== 'mced-cover' && bType !== 'cover' && (bType === 'mced-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode)) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`univ-graphic-container ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="mced-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-footnote' || bType === 'footnote') {
            return (
                <div key={idx} className={`mced-footnote ${customClass}`} style={style}>
                    {block.number && <sup>{formatText(String(block.number))} </sup>}
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'mced-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const isOrange = block.theme === 'orange' || block.orangeTheme;
            const themeClass = isOrange
                ? (block.solidOrange ? 'orange-theme solid-orange' : 'orange-theme')
                : (block.solidBlue ? 'solid-blue' : '');
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`mced-table ${themeClass} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-footer' || bType === 'footer') {
            const leftText = block.label || block.left || 'MoSHE';
            const pageNum = block.val || block.page || '';
            return (
                <div key={idx} className={`book-footer univ-footer mced-footer ${customClass}`} style={style}>
                    <span>{formatText(leftText)}</span>
                    <span className="footer-page">{formatText(String(pageNum))}</span>
                </div>
            );
        }

        if (bType === 'mced-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`mced-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`mced-toc-item mced-toc-level-${lvl}`}>
                                <span className="mced-toc-text">{formatText(text)}</span>
                                <span className="mced-toc-dots"></span>
                                <span className="mced-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-bib-item' || bType === 'bib-item' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`mced-bib-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'mced-cover' || bType === 'cover') {
            const authorRows = block.authorGrid || (Array.isArray(block.authors) && typeof block.authors[0] === 'object' ? block.authors : null);
            const imgUrl = block.url || block.src;
            return (
                <div key={idx} className={`mced-cover-container ${customClass}`} style={style}>
                    <div className="mced-cover-title">{formatText(block.title || 'MORAL AND CITIZENSHIP EDUCATION (MCED 1011)')}</div>
                    <div className="mced-cover-subtitle">{formatText(block.subtitle || 'Teaching Module')}</div>
                    {authorRows ? (
                        <table className="mced-cover-author-grid">
                            <tbody>
                                {authorRows.map((a, aIdx) => (
                                    <tr key={aIdx}>
                                        <td className="author-name">{formatText(a.name || a.author || '')}</td>
                                        <td className="author-title">{formatText(a.title || a.rank || a.role || '')}</td>
                                        <td className="author-inst">{formatText(a.institution || a.university || a.inst || '')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : Array.isArray(block.authors) ? (
                        <div className="mced-cover-authors">
                            {block.authors.map((a, aIdx) => <div key={aIdx}>{formatText(a)}</div>)}
                        </div>
                    ) : null}
                    <div>
                        {(block.svgCode || imgUrl) && (
                            <DynamicImage src={imgUrl} svgCode={block.svgCode} alt="Cover Art" style={{ maxHeight: '280px', width: 'auto' }} bookTitle={effectiveBookTitle} />
                        )}
                        {block.artCaption && <div className="mced-cover-art-caption">{formatText(block.artCaption)}</div>}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00i. Geography of Ethiopia and the Horn Dedicated Primitives (GEES 1011)
    if (prefix === 'geog') {
        if (bType === 'geog-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`geog-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`geog-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-activity' || bType === 'activity-box' || bType === 'activity') {
            const boxClass = block.bordered === false ? 'geog-activity-box unboxed' : 'geog-activity-box';
            return (
                <div key={idx} className={`${boxClass} ${customClass}`} style={style}>
                    <span className="geog-activity-tag">{formatText(block.label || block.title || 'Activity')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>
                            <b>{iIdx + 1}.</b> {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-objectives' || bType === 'objectives-box' || bType === 'objectives') {
            return (
                <div key={idx} className={`geog-objectives-box ${customClass}`} style={style}>
                    <span className="geog-objectives-title">{formatText(block.title || 'Objectives')}</span>
                    {block.subtitle && <div style={{ marginBottom: '8px', fontWeight: 'bold' }}>{formatText(block.subtitle)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="geog-bullet-item">
                            <div className="geog-bullet-char">➢</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'double-arrow': '➔', 'arrow': '➢', 'dot': '•', 'check': '✓', 'diamond': '❖', 'star': '★', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="geog-bullet-item">
                            <div className="geog-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol type={block.listType || '1'} start={block.start || 1} style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType !== 'geog-cover' && bType !== 'cover' && (bType === 'geog-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode)) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`geog-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="geog-figure-caption">{formatText(captionText)}</div>}
                    {block.source && <div className="geog-source-line">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const headerRowCount = block.headerStyle === false ? 0 : (block.headerRows || 1);
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div className="geog-table-caption">{formatText(block.title)}</div>}
                    <table className={`geog-table ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isObj = typeof c === 'object' && c !== null;
                                        const isHeader = (isObj && c.isHeader === true) || rIdx < headerRowCount;
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = isObj ? c.text : c;
                                        const cellStyle = isObj ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={isObj ? c.colSpan : undefined} rowSpan={isObj ? c.rowSpan : undefined} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {block.source && <div className="geog-source-line">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-review-box' || bType === 'geog-review-questions' || bType === 'review-questions' || bType === 'review-box') {
            const qs = block.items || block.questions || [];
            return (
                <div key={idx} className={`geog-review-box ${customClass}`} style={style}>
                    <div className="geog-review-header">{formatText(block.title || 'Review Questions')}</div>
                    {block.subtitle && <div style={{ fontStyle: 'italic', marginBottom: '8px' }}>{formatText(block.subtitle)}</div>}
                    {qs.length > 0 && (
                        <div className="geog-review-questions">
                            <ol>
                                {qs.map((q, qIdx) => (
                                    <li key={qIdx}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</li>
                                ))}
                            </ol>
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer geog-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'geog-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`geog-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`geog-toc-item geog-toc-level-${lvl}`}>
                                <span className="geog-toc-text">{formatText(text)}</span>
                                <span className="geog-toc-dots"></span>
                                <span className="geog-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-bib-item' || bType === 'bib-item' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`geog-bib-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'geog-cover' || bType === 'cover') {
            const imgUrl = block.url || block.src;
            return (
                <div key={idx} className={`geog-cover-container ${customClass}`} style={style}>
                    {(block.svgCode || imgUrl) && (
                        <DynamicImage src={imgUrl} svgCode={block.svgCode} alt="Ethiopia Map" bookTitle={effectiveBookTitle} />
                    )}
                    {!block.hideTitle && (
                        <div className="geog-cover-title">{formatText(block.title || 'Geography of Ethiopia and The Horn')}</div>
                    )}
                    {Array.isArray(block.authors) && (
                        <div className="geog-cover-authors">
                            <b>Compiled By:</b>
                            <ol>{block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}</ol>
                        </div>
                    )}
                    <div className="geog-cover-date">{formatText(block.date || 'September, 2019')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00j. Inclusiveness Dedicated Primitives (SNIE 1012 / INCL 1012)
    if (prefix === 'snie') {
        if (bType === 'snie-top-header' || bType === 'top-header') {
            return (
                <div key={idx} className={`snie-top-header ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                </div>
            );
        }

        if (bType === 'snie-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`snie-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`snie-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        const hasSnieListMarker = (val) => /^\s*(?:<[^>]+>\s*)*(?:\d+[.)]|[IVXivx]+[.)]|[a-zA-Z][.)]|•|▪|–|-|✓)\s+/.test(String(val || ''));

        if (bType === 'snie-brainstorm' || bType === 'brainstorming-box') {
            const brainTitle = (block.title === '' || block.title === false || block.noTitle) ? '' : (block.title || 'Brainstorming Questions');
            return (
                <div key={idx} className={`snie-brainstorm-box ${customClass}`} style={style}>
                    {brainTitle && <span className="snie-brainstorm-title">{formatText(brainTitle)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => {
                        const rawItem = typeof it === 'object' && it !== null ? it.text : it;
                        const skipPrefix = block.noBullet || hasSnieListMarker(rawItem);
                        return (
                            <div key={iIdx} style={{ marginTop: '4px' }}>
                                {!skipPrefix && (block.numbered ? <b>{iIdx + 1}. </b> : '▪ ')}
                                {formatText(rawItem)}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-activity' || bType === 'activity-box' || bType === 'activity') {
            const actTitle = (block.label === '' || block.label === false || block.title === '' || block.title === false || block.noTitle) ? '' : (block.label || block.title || 'Activities');
            return (
                <div key={idx} className={`snie-activity-box ${customClass}`} style={style}>
                    {actTitle && <span className="snie-activity-tag">{formatText(actTitle)}</span>}
                    {block.body && <div style={{ marginBottom: '6px' }}>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => {
                        const rawItem = typeof it === 'object' && it !== null ? it.text : it;
                        const hasMarker = hasSnieListMarker(rawItem);
                        return (
                            <div key={iIdx} style={{ marginTop: '4px' }}>
                                {!hasMarker && block.numbered && <b>{iIdx + 1}. </b>}
                                {!hasMarker && !block.numbered && block.bullet && <>{formatText(block.bullet)} </>}
                                {formatText(rawItem)}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-reflection' || bType === 'reflection-box' || bType === 'reflection') {
            const refTitle = (block.title === '' || block.title === false || block.noTitle) ? '' : (block.title || 'Reflection activities:');
            return (
                <div key={idx} className={`snie-reflection-box ${customClass}`} style={style}>
                    {refTitle && <span className="snie-reflection-title">{formatText(refTitle)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => {
                        const rawItem = typeof it === 'object' && it !== null ? it.text : it;
                        const skipPrefix = block.noBullet || hasSnieListMarker(rawItem);
                        return (
                            <div key={iIdx} style={{ marginTop: '4px' }}>
                                {!skipPrefix && (block.bullet ? <>{formatText(block.bullet)} </> : '• ')}
                                {formatText(rawItem)}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'check': '✓', 'check-alt': '✓', 'dot': '•', 'dot-alt': '•', 'square': '▪', 'square-alt': '▪', 'dash': '-', 'diamond': '❖', 'default': '•' };
            const isNoBullet = Boolean(block.noBullet || block.bullet === 'none');
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className={`snie-bullet-item ${isNoBullet ? 'no-bullet' : ''}`}>
                            {!isNoBullet && <div className="snie-bullet-char">{bChar}</div>}
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`snie-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="snie-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`snie-table ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer snie-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'snie-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`snie-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`snie-toc-item snie-toc-level-${lvl}`}>
                                <span className="snie-toc-text">{formatText(text)}</span>
                                <span className="snie-toc-dots"></span>
                                <span className="snie-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-summary' || bType === 'chapter-summary' || bType === 'summary') {
            return (
                <div key={idx} className={`snie-summary-box ${customClass}`} style={style}>
                    <div className="snie-summary-header">{formatText(block.title || 'Chapter Summary')}</div>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="snie-bullet-item">
                            <div className="snie-bullet-char">•</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'snie-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`snie-cover-container ${customClass}`} style={style}>
                    <div>
                        <div className="snie-cover-title">{formatText(block.title || 'Inclusiveness')}</div>
                        <div className="snie-cover-subtitle">{formatText(block.subtitle || 'A Course for Higher Education of all Disciplines')}</div>
                    </div>
                    {Array.isArray(block.authors) && (
                        <div className="snie-cover-authors-box">
                            <div className="snie-cover-authors-title">Developed By:</div>
                            <ol className="snie-cover-authors-list">
                                {block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}
                            </ol>
                        </div>
                    )}
                    <div style={{ marginTop: 'auto', width: '100%' }}>
                        <div style={{ fontWeight: 'bold', fontSize: '15px', marginBottom: '40px' }}>
                            {formatText(block.editor || 'Editor: Alemayehu Teklemariam (PhD) Associate Professor, AAU')}
                        </div>
                        <div style={{ fontWeight: 'bold', fontSize: '15px' }}>
                            {formatText(block.date || 'January 2020')}
                        </div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00k. Introduction to Economics Dedicated Primitives (ECON 1011)
    if (prefix === 'econ') {
        if (bType === 'econ-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`econ-chapter-title ${customClass}`} style={style}>
                    {block.number && <span className="econ-chapter-num">Chapter {block.number}</span>}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`econ-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-chain' || bType === 'econ-chain-box') {
            return (
                <div key={idx} className={`econ-chain-box ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-prompt' || bType === 'econ-prompt-box' || bType === 'activity-box' || bType === 'prompt-box' || bType === 'activity') {
            return (
                <div key={idx} className={`econ-prompt-box ${customClass}`} style={style}>
                    {block.title && <span className="econ-prompt-title">{formatText(block.title)}</span>}
                    {block.body && <div className="econ-prompt-item">{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => {
                        const rawItem = typeof it === 'object' && it !== null ? it.text : it;
                        const alreadyNumbered = /^\s*\d+[\.\)]\s/.test(String(rawItem || ''));
                        const showNum = block.numbered !== false && block.items.length > 1 && !alreadyNumbered;
                        return (
                            <div key={iIdx} className="econ-prompt-item">
                                {showNum && <b>{iIdx + 1}. </b>}
                                {formatText(rawItem)}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-objectives' || bType === 'objectives-box' || bType === 'objectives') {
            return (
                <div key={idx} className={`econ-objectives-box ${customClass}`} style={style}>
                    <span className="econ-objectives-title">{formatText(block.title || 'Chapter objectives')}</span>
                    {(block.subtitle || block.prompt) && (
                        <span className="econ-objectives-sub">
                            {formatText(block.subtitle || block.prompt || 'After successful completion of this chapter, you will be able to:')}
                        </span>
                    )}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="econ-bullet-item">
                            <div className="econ-bullet-char">➢</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-compare-box' || bType === 'compare-grid') {
            const col1Header = block.col1Header || 'Microeconomics';
            const col2Header = block.col2Header || 'Macroeconomics';
            const col1Items = block.col1Items || [];
            const col2Items = block.col2Items || [];
            const noBullets = Boolean(block.noBullets);
            const gridTheme = block.theme === 'green' ? 'green-theme' : '';
            const renderCompareItem = (it, itemIdx) => {
                const text = typeof it === 'object' && it !== null ? it.text : it;
                const isPlain = noBullets || (typeof it === 'object' && it !== null && it.plain) || /^\s*Examples?:/i.test(String(text || ''));
                if (isPlain) {
                    return <div key={itemIdx} className="econ-compare-plain-item">{formatText(text)}</div>;
                }
                return (
                    <div key={itemIdx} className="econ-bullet-item">
                        <div className="econ-bullet-char">❖</div>
                        <div>{formatText(text)}</div>
                    </div>
                );
            };
            return (
                <div key={idx} className={customClass} style={style}>
                    <table className={`econ-compare-grid ${gridTheme}`}>
                        <tbody>
                            <tr>
                                <th>{formatText(col1Header)}</th>
                                <th>{formatText(col2Header)}</th>
                            </tr>
                            <tr>
                                <td>{col1Items.map(renderCompareItem)}</td>
                                <td>{col2Items.map(renderCompareItem)}</td>
                            </tr>
                        </tbody>
                    </table>
                    {block.note && (
                        <div style={{ fontStyle: 'italic', marginTop: '8px', fontSize: '14.5px' }}>
                            <b>Note:</b> {formatText(block.note)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-identity' || bType === 'econ-identity-box' || bType === 'identity-box') {
            return (
                <div key={idx} className={`econ-identity-box ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-proof' || bType === 'proof-block') {
            return (
                <div key={idx} className={`econ-proof-block ${customClass}`} style={style}>
                    {block.title && <span className="econ-proof-header">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.steps) && block.steps.map((st, sIdx) => (
                        <div key={sIdx} style={{ marginTop: '4px' }}>{formatText(st)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-equation' || bType === 'equation') {
            return (
                <div key={idx} className={`econ-equation-box ${customClass}`} style={style}>
                    {formatText(block.body || block.equation || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-bullet-list' || bType === 'bullet-list') {
            const charMap = {
                'hand': '☞',
                'write': '☞',
                'diamond': '❖',
                'diamond-alt': '❖',
                'arrow': '➢',
                'arrow-alt': '➢',
                'check': '✓',
                'check-alt': '✓',
                'dot': '•',
                'dot-alt': '•',
                'pointer': '➔',
                'circle': '○',
                'dash': '–',
                'none': '',
                'default': '•'
            };
            const isNumbered = block.bullet === 'number' || block.bullet === 'ordered';
            const isNoMarker = block.bullet === 'none';
            const startNum = Number(block.start || 1);
            const bChar = charMap[block.bullet] !== undefined ? charMap[block.bullet] : charMap['default'];
            const bulletClass = block.bullet === 'circle' ? 'bullet-circle' : (isNoMarker ? 'no-marker' : '');
            return (
                <div key={idx} className={`${isNoMarker ? 'econ-bullet-list no-marker' : ''} ${customClass}`} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className={`econ-bullet-item ${bulletClass}`}>
                            {isNumbered ? (
                                <div className="econ-bullet-char econ-num-char"><b>{startNum + bIdx}.</b></div>
                            ) : isNoMarker ? null : (
                                <div className="econ-bullet-char">{bChar}</div>
                            )}
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`econ-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="econ-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`econ-table ${block.shaded ? 'shaded-header' : ''} ${block.theme === 'green' ? 'green-theme' : ''} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const headerRowsCount = Number(block.headerRows || (block.headerStyle === false ? 0 : 1));
                                        const isHeader = rIdx < headerRowsCount;
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer econ-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'econ-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`econ-toc-container ${customClass}`} style={style}>
                    {block.title && <div className="econ-toc-heading">{formatText(block.title)}</div>}
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const num = typeof entry === 'object' && entry !== null ? (entry.num || '') : '';
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`econ-toc-item econ-toc-level-${lvl}`}>
                                <span className="econ-toc-text">
                                    {num && <span className="econ-toc-num">{num}</span>}
                                    {formatText(text)}
                                </span>
                                <span className="econ-toc-dots"></span>
                                <span className="econ-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-summary' || bType === 'chapter-summary' || bType === 'summary') {
            return (
                <div key={idx} className={`econ-summary-box ${customClass}`} style={style}>
                    <div className="econ-summary-header">{formatText(block.title || 'Chapter summary')}</div>
                    {block.body && <div className="econ-summary-para">{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="econ-summary-para">
                            {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-review' || bType === 'review-questions') {
            const renderEmbeddedTable = (tbl) => (
                <div className="econ-review-table-wrap">
                    {tbl.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(tbl.title)}</div>}
                    <table className={`econ-table ${tbl.shaded ? 'shaded-header' : ''} ${tbl.theme === 'green' ? 'green-theme' : ''} ${tbl.tableClass || ''}`}>
                        <tbody>
                            {(tbl.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && tbl.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            );

            const renderQuestionsOl = (qs, startNum) => (
                <ol start={startNum || undefined}>
                    {qs.map((q, qIdx) => {
                        if (typeof q === 'object' && q !== null) {
                            const subCls = q.subListStyle === 'upper-alpha' ? 'econ-review-subquestions upper-alpha' : 'econ-review-subquestions';
                            return (
                                <li key={qIdx}>
                                    {formatText(q.text || q.question || '')}
                                    {q.table && renderEmbeddedTable(q.table)}
                                    {q.prompt && <div className="econ-review-prompt">{formatText(q.prompt)}</div>}
                                    {Array.isArray(q.subItems) && q.subItems.length > 0 && (
                                        <ol className={subCls}>
                                            {q.subItems.map((s, sIdx) => <li key={sIdx}>{formatText(s)}</li>)}
                                        </ol>
                                    )}
                                </li>
                            );
                        }
                        return <li key={qIdx}>{formatText(q)}</li>;
                    })}
                </ol>
            );

            return (
                <div key={idx} className={`econ-review-box ${customClass}`} style={style}>
                    {block.title !== '' && <div className="econ-review-header">{formatText(block.title || 'Review questions')}</div>}
                    <div className="econ-review-questions">
                        {Array.isArray(block.sections) ? (
                            block.sections.map((sec, sIdx) => (
                                <React.Fragment key={sIdx}>
                                    {sec.title && <div className="econ-review-section-title">{formatText(sec.title)}</div>}
                                    {Array.isArray(sec.questions) && renderQuestionsOl(sec.questions, sec.start)}
                                </React.Fragment>
                            ))
                        ) : (block.questions || block.items) ? (
                            renderQuestionsOl(block.questions || block.items || [], block.start)
                        ) : null}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-bib-item' || bType === 'suggested-reading' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`econ-bib-item ${customClass}`} style={style}>
                    • {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'econ-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`econ-cover-container ${customClass}`} style={style}>
                    <div></div>
                    <div className="econ-cover-title">{formatText(block.title || 'Introduction to Economics')}</div>
                    <div className="econ-cover-date">{formatText(block.date || 'September 2019')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    
    // 00l. General Biology Dedicated Primitives (BIOL 1012)
    if (prefix === 'biol') {
        const hasItemPrefix = (val) => {
            const s = String(val || '').replace(/&lt;[^&gt;]+&gt;/g, '').trim();
            return /^(?:\d+[.)]|[a-zA-Z][.)]|•|➢|✓|–|-|Table\s+\d+)/i.test(s);
        };
        if (bType === 'biol-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`biol-chapter-title ${customClass}`} style={style}>
                    {block.number ? <>Chapter {block.number}<br /></> : null}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`biol-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-prompt-bar' || bType === 'prompt-bar' || bType === 'inline-prompt') {
            return (
                <div key={idx} className={`biol-prompt-bar ${customClass}`} style={style}>
                    {formatText(block.title || block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-arrow-box' || bType === 'arrow-box' || bType === 'arrow-callout') {
            const themeClass = block.theme === 'blue' ? 'blue-theme' : '';
            return (
                <div key={idx} className={`biol-arrow-box ${themeClass} ${customClass}`} style={style}>
                    {block.title && <span className="biol-arrow-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="biol-bullet-item">
                            <div className="biol-bullet-char">➢</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-pill-box' || bType === 'pill-box' || bType === 'oval-box') {
            return (
                <div key={idx} className={`biol-pill-box ${customClass}`} style={style}>
                    {block.title && <span className="biol-pill-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>
                            <b>{iIdx + 1}.</b> {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-banner-box' || bType === 'banner-box') {
            const colorClass = block.color || block.theme || 'blue';
            return (
                <div key={idx} className={`biol-banner-box ${customClass}`} style={style}>
                    <div className={`biol-banner-header ${colorClass}`}>{formatText(block.title || block.label || '')}</div>
                    <div className="biol-banner-body">
                        {block.body && <div>{formatText(block.body)}</div>}
                        {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                            <div key={iIdx} className="biol-bullet-item">
                                <div className="biol-bullet-char">➢</div>
                                <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                            </div>
                        ))}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-remember' || bType === 'biol-remember-box' || bType === 'remember-box') {
            return (
                <div key={idx} className={`biol-remember-box ${customClass}`} style={style}>
                    {block.title && <span className="biol-remember-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>
                            {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-author-box' || bType === 'author-box' || bType === 'prepared-by') {
            return (
                <div key={idx} className={`biol-author-box ${customClass}`} style={style}>
                    <span className="biol-author-title">{formatText(block.title || 'Prepared By:')}</span>
                    {Array.isArray(block.authors) ? (
                        <ul style={{ margin: '6px 0', paddingLeft: '20px' }}>
                            {block.authors.map((a, aIdx) => <li key={aIdx} style={{ marginBottom: '4px' }}>{formatText(a)}</li>)}
                        </ul>
                    ) : block.body ? (
                        <div>{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-selftest' || bType === 'biol-selftest-box') {
            return (
                <div key={idx} className={`biol-selftest-box ${customClass}`} style={style}>
                    <span className="biol-selftest-title">{formatText(block.title || 'Self test:-')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>
                            <b>{iIdx + 1}.</b> {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-activity' || bType === 'biol-activity-box' || bType === 'activity-box' || bType === 'activity') {
            return (
                <div key={idx} className={`biol-activity-box ${customClass}`} style={style}>
                    <span className="biol-activity-tag">{formatText(block.label || block.title || 'Activity')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginTop: '4px' }}>
                            <b>{iIdx + 1}.</b> {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-summary' || bType === 'biol-summary-box' || bType === 'summary') {
            return (
                <div key={idx} className={`biol-summary-box ${customClass}`} style={style}>
                    <span className="biol-summary-title">{formatText(block.title || 'Summary')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="biol-bullet-item">
                            <div className="biol-bullet-char">✓</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-tips' || bType === 'biol-tips-box') {
            return (
                <div key={idx} className={`biol-tips-box ${customClass}`} style={style}>
                    <span className="biol-tips-title">{formatText(block.title || 'Scientific Tips!!')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginBottom: '8px', lineHeight: 1.5 }}>
                            {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-note' || bType === 'biol-note-box' || bType === 'note-box') {
            return (
                <div key={idx} className={`biol-note-box ${customClass}`} style={style}>
                    <span className="biol-note-title">{formatText(block.title || 'Note that:')}</span>
                    {formatText(block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-equation' || bType === 'equation') {
            return (
                <div key={idx} className={`biol-equation-box ${customClass}`} style={style}>
                    {formatText(block.body || block.equation || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'check': '✓', 'check2': '✓', 'arrow': '➢', 'arrow2': '➢', 'right-arrow': '➔', 'dot': '•', 'dot2': '•', 'square': '▪', 'square2': '▪', 'diamond': '❖', 'diamond2': '❖', 'pointer': '☞', 'write': '✍', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="biol-bullet-item">
                            <div className="biol-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`biol-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="biol-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`biol-table ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer biol-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'biol-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`biol-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`biol-toc-item biol-toc-level-${lvl}`}>
                                <span className="biol-toc-text">{formatText(text)}</span>
                                <span className="biol-toc-dots"></span>
                                <span className="biol-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-review' || bType === 'biol-review-box' || bType === 'review-questions') {
            const qs = block.questions || block.items || [];
            return (
                <div key={idx} className={`biol-review-box ${customClass}`} style={style}>
                    <div className="biol-review-header">{formatText(block.title || 'Chapter Review Questions')}</div>
                    <div className="biol-review-questions">
                        <ol>
                            {qs.map((q, qIdx) => (
                                <li key={qIdx}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</li>
                            ))}
                        </ol>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'biol-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`biol-cover-container ${customClass}`} style={style}>
                    <div>
                        <div className="biol-cover-title">{formatText(block.title || 'Module for General Biology (Biol. 1012)')}</div>
                        <div className="biol-cover-institution">{formatText(block.institution || 'Ministry of Science and Higher Education')}</div>
                        <div style={{ fontStyle: 'italic' }}>{formatText(block.date || 'November, 2019 - Addis Ababa Ethiopia')}</div>
                    </div>
                    {Array.isArray(block.authors) && (
                        <div className="biol-cover-authors-box">
                            <div className="biol-cover-authors-title">Prepared By:</div>
                            <ul className="biol-cover-authors-list">
                                {block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}
                            </ul>
                        </div>
                    )}
                    {block.overview && (
                        <div className="biol-cover-overview">
                            <div style={{ fontWeight: 'bold', fontSize: '16px', marginBottom: '8px', textTransform: 'uppercase', color: '#000' }}>MODULE OVERVIEW</div>
                            <div>{formatText(block.overview)}</div>
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00m. General Chemistry Dedicated Primitives (CHEM 1012)
    if (prefix === 'chem') {
        if (bType === 'chem-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`chem-chapter-title ${customClass}`} style={style}>
                    {block.number ? <>CHAPTER {block.number}<br /></> : null}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`chem-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-check-learning' || bType === 'check-learning') {
            const rawPrompt = String(block.prompt || block.body || '');
            const cleanPrompt = rawPrompt.replace(/^\s*(?:✍\s*)?Check\s+Your\s+Learning\s*(?:<br\s*\/?>|\n)*/i, '').trim();
            const itemsArr = Array.isArray(block.items) ? block.items : [];
            const hasExplicitLabels = itemsArr.some((it) => {
                const tv = String(typeof it === 'object' && it !== null ? it.text : it || '');
                return /^\s*(?:\([a-z0-9]{1,2}\)|\d+[.)]|[a-z]\.)\s+/i.test(tv);
            });
            return (
                <div key={idx} className={`chem-check-learning-box ${customClass}`} style={style}>
                    <span className="chem-check-learning-title">✍ Check Your Learning</span>
                    {cleanPrompt && (
                        <div style={{ marginBottom: '6px', textAlign: 'justify' }}>
                            {formatText(cleanPrompt)}
                        </div>
                    )}
                    {itemsArr.map((it, iIdx) => {
                        const textVal = typeof it === 'object' && it !== null ? it.text : it;
                        const skipPrefix = Boolean(block.itemLabels) || hasExplicitLabels || (!block.letters && itemsArr.length === 1);
                        return (
                            <div key={iIdx} style={{ marginTop: '6px', textAlign: 'justify', lineHeight: 1.45 }}>
                                {!skipPrefix && (block.letters ? `(${String.fromCharCode(97 + iIdx)}) ` : <b>{iIdx + 1}. </b>)}
                                {formatText(textVal)}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-example' || bType === 'chem-example-cont' || bType === 'example') {
            if (block.continuation || bType === 'chem-example-cont') {
                const rawSol = typeof block.solution === 'string' ? block.solution.trim() : '';
                const hasSolLabel = /^\s*(?:<b>)?\s*Solution\b/i.test(rawSol);
                const showSolTitle = Boolean(block.body) && !hasSolLabel && rawSol !== '';
                return (
                    <div key={idx} className={`chem-example-box continuation ${customClass}`} style={style}>
                        <div className="chem-example-content">
                            {block.body && <div className="chem-example-body">{formatText(block.body)}</div>}
                            {Array.isArray(block.steps) && block.steps.map((st, sIdx) => (
                                <div key={sIdx} style={{ marginTop: '6px' }}><b>Step {sIdx + 1}:</b> {formatText(st)}</div>
                            ))}
                            {block.solution && (
                                <div className="chem-example-solution">
                                    {showSolTitle && <span className="chem-example-solution-title">Solution</span>}
                                    {formatText(block.solution)}
                                </div>
                            )}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }

            if (block.headerBar) {
                return (
                    <div key={idx} className={`chem-example-box ${customClass}`} style={style}>
                        <div className="chem-example-header-bar">
                            <div className="chem-example-title">{formatText(block.title || 'Example')}</div>
                            {block.subtitle && <div className="chem-example-subtitle">{formatText(block.subtitle)}</div>}
                        </div>
                        <div className="chem-example-content">
                            {block.body && <div className="chem-example-body">{formatText(block.body)}</div>}
                            {Array.isArray(block.steps) && block.steps.map((st, sIdx) => (
                                <div key={sIdx} style={{ marginTop: '6px' }}><b>Step {sIdx + 1}:</b> {formatText(st)}</div>
                            ))}
                            {block.solution && (
                                <div className="chem-example-solution">
                                    <span className="chem-example-solution-title">Solution</span>
                                    {formatText(block.solution)}
                                </div>
                            )}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }

            return (
                <div key={idx} className={`chem-example-box ${customClass}`} style={style}>
                    <div className="chem-example-header">{formatText(block.title || 'Example')}</div>
                    {block.subtitle && (
                        <div style={{ fontWeight: 'bold', padding: '8px 18px 0 18px' }}>{formatText(block.subtitle)}</div>
                    )}
                    {block.body && <div className="chem-example-body" style={{ padding: '12px 18px 6px 18px' }}>{formatText(block.body)}</div>}
                    {Array.isArray(block.steps) && (
                        <div className="chem-example-body" style={{ padding: '0 18px 10px 18px' }}>
                            {block.steps.map((st, sIdx) => (
                                <div key={sIdx} style={{ marginTop: '6px' }}><b>Step {sIdx + 1}:</b> {formatText(st)}</div>
                            ))}
                        </div>
                    )}
                    {block.solution && (() => {
                        const rawSol = String(block.solution).trim();
                        const onlyLabel = /^<b>\s*Solution\s*<\/b>$|^Solution$/i.test(rawSol);
                        const hasSolLabel = /^\s*(?:<b>)?\s*Solution\b/i.test(rawSol);
                        return (
                            <div className="chem-example-solution" style={{ padding: '10px 18px 14px 18px' }}>
                                {!hasSolLabel && <span className="chem-example-solution-title">Solution</span>}
                                {onlyLabel ? <span className="chem-example-solution-title">Solution</span> : formatText(block.solution)}
                            </div>
                        );
                    })()}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-everyday' || bType === 'everyday') {
            return (
                <div key={idx} className={`chem-everyday-box ${customClass}`} style={style}>
                    <span className="chem-everyday-title">{formatText(block.title || 'CHEMISTRY IN EVERYDAY LIFE')}</span>
                    {block.subtitle && <span className="chem-everyday-subtitle">{formatText(block.subtitle)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="chem-bullet-item">
                            <div className="chem-bullet-char">▪</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-brainstorm' || bType === 'brainstorming-box') {
            return (
                <div key={idx} className={`chem-brainstorm-box ${customClass}`} style={style}>
                    <span className="chem-brainstorm-title">✍ Brain storming</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="chem-bullet-item">
                            <div className="chem-bullet-char">➢</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-note-box' || bType === 'note-box') {
            return (
                <div key={idx} className={`chem-note-box ${customClass}`} style={style}>
                    {block.title && <b>{formatText(block.title)} </b>}
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-callout-box' || bType === 'callout-box') {
            return (
                <div key={idx} className={`chem-callout-box ${customClass}`} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>{formatText(block.title)}</div>}
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-equation' || bType === 'equation') {
            return (
                <div key={idx} className={`chem-equation-box ${block.boxed ? 'boxed' : ''} ${customClass}`} style={style}>
                    {formatText(block.body || block.equation || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-factor-chain' || bType === 'factor-chain' || bType === 'dimensional-analysis') {
            if (Array.isArray(block.chain)) {
                return (
                    <div key={idx} className={`chem-factor-chain ${customClass}`} style={style}>
                        {block.chain.map((it, i) => (
                            <span key={i} className={it.op ? 'chem-factor-op' : 'chem-factor-term'}>{formatText(it.text || it)}</span>
                        ))}
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            return (
                <div key={idx} className={`chem-factor-chain ${customClass}`} style={style}>
                    {block.initial && <div className="chem-factor-term">{formatText(block.initial)}</div>}
                    {(block.factors || []).map((factor, fIdx) => (
                        <React.Fragment key={fIdx}>
                            <span className="chem-factor-op">{factor.op || '×'}</span>
                            <span className="chem-fraction">
                                <span className="numerator">{formatText(factor.top || factor.numerator || '')}</span>
                                <span className="denominator">{formatText(factor.bot || factor.denominator || '')}</span>
                            </span>
                        </React.Fragment>
                    ))}
                    {block.result && (
                        <>
                            <span className="chem-factor-op">=</span>
                            <div className="chem-factor-term"><b>{formatText(block.result)}</b></div>
                        </>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-orbital-diagram' || bType === 'orbital-diagram') {
            const electronSymbolMap = {
                'up': '↑',
                'down': '↓',
                'up-down': '↑↓',
                'ud': '↑↓',
                'u': '↑',
                'd': '↓',
                'empty': '\u00A0',
                '': '\u00A0'
            };
            const groups = block.subshells || block.groups || [];
            return (
                <div key={idx} className={`chem-orbital-diagram ${customClass}`} style={style}>
                    {block.symbol && <div className="chem-orbital-symbol">{formatText(block.symbol)}</div>}
                    {groups.map((sub, sIdx) => {
                        const boxes = sub.electrons || sub.boxes;
                        if (Array.isArray(boxes) && boxes.length === 0) {
                            return <div key={sIdx} className="chem-orbital-symbol">{formatText(sub.label || '')}</div>;
                        }
                        return (
                            <div key={sIdx} className="chem-orbital-group">
                                <div className="chem-orbital-boxes">
                                    {(boxes || ['empty']).map((e, eIdx) => (
                                        <div key={eIdx} className="chem-orbital-box">
                                            {electronSymbolMap[e] !== undefined ? electronSymbolMap[e] : formatText(e)}
                                        </div>
                                    ))}
                                </div>
                                {sub.label && <span className="chem-orbital-label">{formatText(sub.label)}</span>}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'arrow': '➢', 'check': '✓', 'dot': '•', 'square': '▪', 'diamond': '❖', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => {
                        const rawItem = typeof text === 'object' && text !== null ? text.text : text;
                        const hasOwnLabel = /^\s*(?:\d+[.)]|\([a-z0-9]{1,2}\))\s+/i.test(String(rawItem || ''));
                        return (
                            <div key={bIdx} className="chem-bullet-item">
                                {!hasOwnLabel && <div className="chem-bullet-char">{bChar}</div>}
                                <div style={hasOwnLabel ? { paddingLeft: '14px' } : undefined}>{formatText(rawItem)}</div>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType !== 'chem-cover' && bType !== 'cover' && (bType === 'chem-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode || block.svg)) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const svgMarkup = block.svgCode || block.svg;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`chem-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={svgMarkup} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="chem-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-table' || bType === 'chem-ice-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const iceClass = (bType === 'chem-ice-table' || block.ice || block.isIceTable) ? 'chem-ice-table' : '';
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`chem-table ${iceClass} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer chem-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'chem-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`chem-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`chem-toc-item chem-toc-level-${lvl}`}>
                                <span className="chem-toc-text">{formatText(text)}</span>
                                <span className="chem-toc-dots"></span>
                                <span className="chem-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-review' || bType === 'review-questions') {
            const qs = block.questions || block.items || [];
            const hasOwnNumbers = qs.some((q) => {
                const tv = String(typeof q === 'object' && q !== null ? (q.text || q.question) : q || '');
                return /^\s*\d+[.)]\s+/.test(tv);
            });
            return (
                <div key={idx} className={`chem-review-box ${customClass}`} style={style}>
                    <div className="chem-review-header">{formatText(block.title || 'Review Exercise')}</div>
                    {qs.length > 0 && (
                        <div className="chem-review-questions">
                            <ol style={hasOwnNumbers ? { listStyle: 'none', paddingLeft: 0 } : undefined}>
                                {qs.map((q, qIdx) => (
                                    <li key={qIdx}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question) : q)}</li>
                                ))}
                            </ol>
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'chem-cover' || bType === 'cover') {
            const imgUrl = block.url || block.src;
            return (
                <div key={idx} className={`chem-cover-container ${customClass}`} style={style}>
                    <div>
                        <div className="chem-cover-title">{formatText(block.title || 'MODULE FOR GENERAL CHEMISTRY<br>(CHEM.1012)')}</div>
                        <div className="chem-cover-institution">{formatText(block.institution || 'Ministry of Science and Higher Education')}</div>
                    </div>
                    {(block.svgCode || imgUrl) && (
                        <DynamicImage src={imgUrl} svgCode={block.svgCode} alt="Cover Art" style={{ maxWidth: '100%', maxHeight: '280px', objectFit: 'contain' }} bookTitle={effectiveBookTitle} />
                    )}
                    {Array.isArray(block.authors) && (
                        <div className="chem-cover-authors-box">
                            <div className="chem-cover-authors-title">Prepared By:</div>
                            <ul className="chem-cover-authors-list">
                                {block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}
                            </ul>
                        </div>
                    )}
                    <div className="chem-cover-location">
                        <div>{formatText(block.date || 'November, 2019')}</div>
                        <div>{formatText(block.location || 'Bishoftu')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00n. General Physics Dedicated Primitives (PHYS 1011)
    if (prefix === 'phys') {
        if (bType === 'phys-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`phys-chapter-title ${customClass}`} style={style}>
                    {block.number ? <>CHAPTER {block.number}<br /></> : null}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`phys-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-diagnostic' || bType === 'diagnostic-box') {
            return (
                <div key={idx} className={`phys-diagnostic-box ${customClass}`} style={style}>
                    <span className="phys-diagnostic-title">{formatText(block.title || 'Self Diagnostic Test:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="phys-bullet-item">
                            <div className="phys-bullet-char">•</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-activity' || bType === 'activity-box' || bType === 'activity') {
            return (
                <div key={idx} className={`phys-activity-box ${customClass}`} style={style}>
                    <span className="phys-activity-tag">{formatText(block.label || block.title || 'Activities:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="phys-bullet-item">
                            <div className="phys-bullet-char">{block.bullet ? '•' : ''}</div>
                            <div>
                                {!block.bullet && <b>{iIdx + 1}. </b>}
                                {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                            </div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-objectives' || bType === 'objectives-box' || bType === 'objectives') {
            return (
                <div key={idx} className={`phys-objectives-box ${customClass}`} style={style}>
                    <span className="phys-objectives-title">
                        {formatText(block.title || 'Learning Objectives: At the end of this chapter, you will be able to:')}
                    </span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="phys-bullet-item">
                            <div className="phys-bullet-char">▪</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-example' || bType === 'example') {
            return (
                <div key={idx} className={`phys-example-box ${customClass}`} style={style}>
                    <span className="phys-example-title">{formatText(block.title || block.label || 'Example')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {block.solution && (
                        <>
                            <span className="phys-solution-title">Solution:</span>
                            <div>{formatText(block.solution)}</div>
                        </>
                    )}
                    {Array.isArray(block.steps) && block.steps.map((st, sIdx) => (
                        <div key={sIdx} style={{ marginTop: '4px' }}>{formatText(st)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-equation' || bType === 'equation' || bType === 'equation-row' || block.equationRow) {
            const eqNum = block.eqNum || block.number || block.num;
            const eqBody = block.body || block.equation || block.text || '';
            return (
                <div key={idx} className={`phys-equation-box ${customClass}`} style={style}>
                    {eqNum ? (
                        <div className="phys-equation-row">
                            <div className="phys-eq-body">{formatText(eqBody)}</div>
                            <div className="phys-eq-num">({formatText(String(eqNum))})</div>
                        </div>
                    ) : formatText(eqBody)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'square': '▪', 'arrow': '➢', 'arrow2': '➢', 'dot': '•', 'dot2': '•', 'check': '✓', 'diamond': '❖', 'default': '▪' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="phys-bullet-item">
                            <div className="phys-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`phys-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="phys-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const gridClass = block.gridTheme ? 'grid-theme' : '';
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px', textAlign: 'center' }}>{formatText(block.title)}</div>}
                    <table className={`phys-table ${gridClass} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer phys-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'phys-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`phys-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`phys-toc-item phys-toc-level-${lvl}`}>
                                <span className="phys-toc-text">{formatText(text)}</span>
                                <span className="phys-toc-dots"></span>
                                <span className="phys-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-summary' || bType === 'chapter-summary' || bType === 'summary') {
            return (
                <div key={idx} className={`phys-summary-box ${customClass}`} style={style}>
                    <div className="phys-summary-header">{formatText(block.title || 'Chapter Summary')}</div>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="phys-bullet-item">
                            <div className="phys-bullet-char">▪</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-review' || bType === 'review-questions') {
            const qs = block.questions || block.items || [];
            return (
                <div key={idx} className={`phys-review-box ${customClass}`} style={style}>
                    <div className="phys-review-header">{formatText(block.title || 'Chapter Review Questions and Problems')}</div>
                    <div className="phys-review-questions">
                        <ol>
                            {qs.map((q, qIdx) => {
                                if (typeof q === 'object' && q !== null) {
                                    return (
                                        <li key={qIdx}>
                                            {formatText(q.text || q.question || '')}
                                            {Array.isArray(q.subItems) && (
                                                <ol className="phys-review-subquestions">
                                                    {q.subItems.map((s, sIdx) => <li key={sIdx}>{formatText(s)}</li>)}
                                                </ol>
                                            )}
                                        </li>
                                    );
                                }
                                return <li key={qIdx}>{formatText(q)}</li>;
                            })}
                        </ol>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'phys-row-container' || bType === 'row-container' || bType === 'phys-row') {
            const rowStyle = {
                ...(block.alignItems ? { alignItems: block.alignItems } : {}),
                ...style
            };
            return (
                <div key={idx} className={`phys-row-container ${customClass}`} style={rowStyle}>
                    {Array.isArray(block.items) && block.items.map((child, cIdx) => {
                        const childWrapStyle = { minWidth: 0 };
                        if (child && typeof child === 'object') {
                            if (child.flex !== undefined) childWrapStyle.flex = child.flex;
                            if (child.width !== undefined) {
                                childWrapStyle.width = child.width;
                                childWrapStyle.flexShrink = 0;
                            }
                        }
                        return (
                            <div key={cIdx} className="phys-row-item" style={childWrapStyle}>
                                {renderBookBlock(child, `${idx}-${cIdx}`, actions)}
                            </div>
                        );
                    })}
                </div>
            );
        }

        if (bType === 'phys-cover' || bType === 'cover') {
            const imgUrl = block.url || block.src;
            return (
                <div key={idx} className={`phys-cover-container ${customClass}`} style={style}>
                    <div>
                        <div className="phys-cover-title">{formatText(block.title || 'MODULE<br>FOR<br>GENERAL PHYSICS<br>(Phys 1011)')}</div>
                    </div>
                    {(block.svgCode || imgUrl) && (
                        <DynamicImage src={imgUrl} svgCode={block.svgCode} alt="Cover Art" style={{ maxWidth: '100%', maxHeight: '260px', objectFit: 'contain' }} bookTitle={effectiveBookTitle} />
                    )}
                    <div>
                        <div className="phys-cover-institution">{formatText(block.institution || 'Ministry of Science and Higher Education')}</div>
                        {Array.isArray(block.authors) && (
                            <div className="phys-cover-authors-box">
                                <div className="phys-cover-authors-title">Prepared By:</div>
                                <ul className="phys-cover-authors-list">
                                    {block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}
                                </ul>
                            </div>
                        )}
                    </div>
                    <div className="phys-cover-location">
                        <div>{formatText(block.date || 'October – 2019')}</div>
                        <div>{formatText(block.location || 'Addis Ababa – Ethiopia')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00o. Unified Mathematics Dedicated Primitives (MATH 1011 & MATH 1012)
    if (prefix === 'math') {
        const t = bType.replace(/^(math1011|math1012|maths|math)-/, '');

        if (t === 'running-header' || t === 'header-bar') {
            return (
                <div key={idx} className={`math-running-header ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                </div>
            );
        }


        if (t === 'chapter-header' || t === 'unit-header') {
            return (
                <div key={idx} className={`math-chapter-title ${customClass}`} style={style}>
                    {block.number ? <>Chapter {block.number}<br /></> : null}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'sub-header' || t === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`math-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'def-box' || t === 'definition' || t === 'theorem' || t === 'prop' || t === 'proposition' || t === 'lemma' || t === 'corollary' || t === 'property' || t === 'axiom') {
            let accentClass = '';
            if (t === 'theorem') accentClass = 'theorem';
            else if (t === 'prop' || t === 'proposition') accentClass = 'proposition';
            else if (t === 'lemma') accentClass = 'lemma';
            else if (t === 'corollary') accentClass = 'corollary';

            return (
                <div key={idx} className={`math-def-box ${accentClass} ${customClass}`} style={style}>
                    {block.title && <span className="math-def-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="math-bullet-item">
                            <div className="math-bullet-char">•</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {block.table && Array.isArray(block.table.rows) && (
                        <table className="math-table def-inner-table">
                            {Array.isArray(block.table.header) && (
                                <thead>
                                    <tr>
                                        {block.table.header.map((h, hIdx) => (
                                            <th key={hIdx}>{formatText(h)}</th>
                                        ))}
                                    </tr>
                                </thead>
                            )}
                            <tbody>
                                {block.table.rows.map((row, rIdx) => (
                                    <tr key={rIdx}>
                                        {Array.isArray(row) && row.map((cell, cIdx) => (
                                            <td key={cIdx}>{formatText(typeof cell === 'object' && cell !== null ? cell.text : cell)}</td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'proof' || t === 'proof-box') {
            return (
                <div key={idx} className={`math-proof-box ${customClass}`} style={style}>
                    <span className="math-proof-header">{formatText(block.title || 'Proof:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.steps) && block.steps.map((st, sIdx) => (
                        <div key={sIdx} style={{ marginTop: '4px' }}>{formatText(st)}</div>
                    ))}
                    <span className="math-proof-tombstone">∎</span>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'matrix' || t === 'augmented-matrix' || t === 'determinant' || t === 'det') {
            const isDet = t === 'determinant' || t === 'det' || Boolean(block.det);
            const isAugmented = t === 'augmented-matrix' || Boolean(block.augmented) || Boolean(block.partitionCol);
            const partitionCol = block.partitionCol || (isAugmented ? (block.rows?.[0]?.length ? block.rows[0].length - 1 : 0) : 0);

            return (
                <div key={idx} className={`math-matrix-container ${customClass}`} style={style}>
                    {(block.label || block.name) && (
                        <span style={{ fontWeight: 'bold', marginRight: '8px', fontStyle: 'italic' }}>
                            {formatText(block.label || block.name)} ={' '}
                        </span>
                    )}
                    <div className={`math-matrix-wrap ${isDet ? 'det' : ''}`}>
                        <table className="math-matrix-table">
                            <tbody>
                                {(block.rows || []).map((row, rIdx) => (
                                    <tr key={rIdx}>
                                        {Array.isArray(row) && row.map((cell, cIdx) => {
                                            const isPartition = partitionCol && (cIdx + 1 === partitionCol);
                                            return (
                                                <td key={cIdx} className={isPartition ? 'partition-border' : ''}>
                                                    {formatText(typeof cell === 'object' && cell !== null ? cell.text : cell)}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {block.note && (
                        <span style={{ marginLeft: '8px', fontSize: '14px', fontStyle: 'italic' }}>{formatText(block.note)}</span>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'row-ops' || t === 'row-operations' || t === 'step-flow' || t === 'gauss-jordan') {
            const steps = block.steps || block.items || [];
            return (
                <div key={idx} className={`math-row-ops-flow ${customClass}`} style={style}>
                    {steps.map((step, sIdx) => {
                        const opText = typeof step === 'object' && step !== null ? (step.op || step.label || '') : '';
                        const showArrow = sIdx > 0 && typeof step === 'object' && step !== null && (step.op || step.label || step.arrow);
                        const mRows = typeof step === 'object' && step !== null ? (step.rows || step.matrix) : null;
                        const isAug = typeof step === 'object' && step !== null ? (step.augmented || block.augmented) : false;
                        const partCol = (typeof step === 'object' && step !== null && step.partitionCol) || block.partitionCol || (isAug ? (mRows?.[0]?.length ? mRows[0].length - 1 : 0) : 0);

                        return (
                            <React.Fragment key={sIdx}>
                                {showArrow && (
                                    <div className="math-row-op-arrow">
                                        <span className="op-label">{formatText(opText)}</span>
                                        <span className="op-symbol">⟶</span>
                                    </div>
                                )}
                                {mRows ? (
                                    <div className="math-matrix-wrap">
                                        <table className="math-matrix-table">
                                            <tbody>
                                                {mRows.map((r, rI) => (
                                                    <tr key={rI}>
                                                        {r.map((c, cI) => (
                                                            <td key={cI} className={partCol && (cI + 1 === partCol) ? 'partition-border' : ''}>
                                                                {formatText(typeof c === 'object' && c !== null ? c.text : c)}
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (typeof step === 'string' || step?.text) ? (
                                    <div>{formatText(typeof step === 'string' ? step : step.text)}</div>
                                ) : null}
                            </React.Fragment>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'system' || t === 'linear-system') {
            return (
                <div key={idx} className={`math-system-container ${customClass}`} style={style}>
                    {block.brace !== false && <div className="math-system-brace">{'{'}</div>}
                    <div className="math-system-eqs">
                        {(block.equations || block.items || []).map((eq, eIdx) => (
                            <div key={eIdx}>{formatText(typeof eq === 'object' && eq !== null ? eq.text : eq)}</div>
                        ))}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'sign-chart' || t === 'sign-analysis') {
            return (
                <div key={idx} className={`math-sign-chart ${customClass}`} style={style}>
                    {block.title && (
                        <div style={{ fontWeight: 'bold', marginBottom: '6px', textAlign: 'center' }}>{formatText(block.title)}</div>
                    )}
                    <table style={{ margin: '0 auto' }}>
                        <tbody>
                            {(block.rows || []).map((r, rIdx) => {
                                const isAxis = Boolean(r.axis || r.isAxis);
                                return (
                                    <tr key={rIdx} className={isAxis ? 'chart-axis' : ''}>
                                        {r.label && <td className="chart-label">{formatText(r.label)}</td>}
                                        {(r.values || r.signs || []).map((v, vIdx) => (
                                            <td key={vIdx}>{formatText(v)}</td>
                                        ))}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'exercise-box' || t === 'exercise-header' || t === 'exercise') {
            return (
                <div key={idx} className={`math-exercise-box ${customClass}`} style={style}>
                    {block.title && <div className="math-exercise-title">{formatText(block.title)}</div>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.questions) && block.questions.map((q, qIdx) => (
                        <div key={qIdx} style={{ marginTop: '6px' }}>{formatText(typeof q === 'object' && q !== null ? (q.text || q.question || '') : q)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'example' || t === 'example-box') {
            return (
                <div key={idx} className={`math-example-box ${customClass}`} style={style}>
                    <span className="math-example-title">{formatText(block.title || block.label || 'Example')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {block.solution && (
                        typeof block.solution === 'object' && Array.isArray(block.solution.rows) ? (
                            <>
                                <div style={{ marginTop: '8px' }}><b>Solution:</b></div>
                                <table className="math-table" style={{ marginTop: '6px' }}>
                                    <tbody>
                                        {block.solution.rows.map((r, rI) => (
                                            <tr key={rI}>
                                                {r.map((c, cI) => <td key={cI}>{formatText(typeof c === 'object' && c !== null ? c.text : c)}</td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </>
                        ) : (
                            <div style={{ marginTop: '8px' }}>
                                <b>Solution:</b>
                                <br />
                                {formatText(block.solution)}
                            </div>
                        )
                    )}
                    {Array.isArray(block.steps) && (
                        <div style={{ marginTop: '6px' }}>
                            {block.steps.map((st, sIdx) => (
                                <div key={sIdx}><b>Step {sIdx + 1}:</b> {formatText(st)}</div>
                            ))}
                        </div>
                    )}
                    {block.extra && (
                        <div style={{ marginTop: '8px' }}>
                            {formatText(block.extra)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'equation' || t === 'formula' || t === 'formula-box') {
            return (
                <div key={idx} className={`math-equation-box ${customClass}`} style={style}>
                    {formatText(block.body || block.equation || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'bullet-list') {
            const charMap = { 'star': '❖', 'check': '✓', 'arrow': '➢', 'arrow-alt': '➢', 'dot': '•', 'square': '▪', 'diamond': '❖', 'none': '', 'default': '•' };
            const isNone = block.bullet === 'none';
            const bChar = Object.prototype.hasOwnProperty.call(charMap, block.bullet) ? charMap[block.bullet] : charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="math-bullet-item" style={isNone ? { gap: 0 } : undefined}>
                            {!isNone && <div className="math-bullet-char">{bChar}</div>}
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'numbered-list' || t === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'table' || t === 'truth-table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px', textAlign: 'center' }}>{formatText(block.title)}</div>}
                    <table className={`math-table ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        const isRawSvg = typeof content === 'string' && content.trim().startsWith('<svg');
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {isRawSvg ? <DynamicImage svgCode={content} alt="" /> : formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'figure' || t === 'diagram' || t === 'graph' || t === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`math-figure ${customClass}`} style={figStyle}>
                    <DynamicImage src={imgUrl} svgCode={block.svgCode} alt={captionText} bookTitle={effectiveBookTitle} />
                    {captionText && <div className="math-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`math-toc-container ${customClass}`} style={style}>
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        return (
                            <div key={eIdx} className={`math-toc-item math-toc-level-${lvl}`}>
                                <span className="math-toc-text">{formatText(text)}</span>
                                <span className="math-toc-dots"></span>
                                <span className="math-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

if (t === 'review' || t === 'review-questions' || t === 'self-check') {
            const qs = block.questions || block.items || [];
            const hasExplicitMarkers = qs.some((q) => {
                const txt = typeof q === 'object' && q !== null ? (q.text || q.question || '') : String(q || '');
                return /^\s*(?:<[^>]+>\s*)*(?:\d+[.)]|[a-z][.)]|\([a-z0-9]+\)|[ivxlcdm]+[.)])\s+/i.test(txt);
            });
            return (
                <div key={idx} className={`math-review-box ${customClass}`} style={style}>
                    <div className="math-review-header">{formatText(block.title || 'Review Exercises')}</div>
                    <div className="math-review-questions">
                        <ol className={hasExplicitMarkers ? 'no-auto-marker' : undefined}>
                            {qs.map((q, qIdx) => {
                                if (typeof q === 'object' && q !== null) {
                                    return (
                                        <li key={qIdx}>
                                            {formatText(q.text || q.question || '')}
                                            {Array.isArray(q.subItems) && (
                                                <ol className="math-review-subquestions">
                                                    {q.subItems.map((s, sIdx) => <li key={sIdx}>{formatText(s)}</li>)}
                                                </ol>
                                            )}
                                        </li>
                                    );
                                }
                                return <li key={qIdx}>{formatText(q)}</li>;
                            })}
                        </ol>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer math-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (t === 'cover') {
            const isSocial = block.theme === 'social' || block.socialTheme || (block.title && block.title.toLowerCase().includes('social')) || (block.code && block.code.includes('1011'));
            const defaultTitle = isSocial ? 'Mathematics for Social<br>Sciences' : 'Mathematics for Natural<br>Sciences';
            return (
                <div key={idx} className={`math-cover-container ${isSocial ? 'social-theme' : ''} ${customClass}`} style={style}>
                    <div className="math-cover-top">{formatText(block.institution || 'MINISTRY OF SCIENCE AND HIGHER EDUCATION')}</div>
                    <div className="math-cover-main">
                        <div className="math-cover-title">{formatText(block.title || defaultTitle)}</div>
                        <div className="math-cover-prepared">Prepared by:</div>
                        <div className="math-cover-authors">
                            {Array.isArray(block.authors)
                                ? block.authors.map((a, aIdx) => <div key={aIdx}>{aIdx + 1}. {formatText(a)}</div>)
                                : block.authors ? formatText(block.authors) : null}
                        </div>
                        <div className="math-cover-moshe">MOSHE</div>
                    </div>
                    <div className="math-cover-grid">
                        <div className="math-cover-maroon"></div>
                        <div className="math-cover-teal"></div>
                    </div>
                    <div className="math-cover-bottom">{formatText(block.date || 'SEPTEMBER, 2019')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (t === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    
    // 00p. Communicative English Language Skills II Dedicated Primitives (FLEN 1012)
    if (prefix === 'flen2') {
        const skipAutoNumRegex = /^(?:[0-9]+[\.\)]|[a-zA-Z][\.\)]|[•➢✓▪❖\-\*]|_{2,}|\-{3,})/;

        if (bType === 'flen2-unit-header' || bType === 'unit-header') {
            return (
                <div key={idx} className={`flen2-unit-header ${customClass}`} style={style}>
                    {formatText(block.title || block.body || `Unit ${block.number || 'I'}`)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-unit-title') {
            return (
                <div key={idx} className={`flen2-unit-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-chapter-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`flen2-chapter-title ${customClass}`} style={style}>
                    {block.number ? <>Unit {block.number}<br /></> : null}
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-part-header' || bType === 'part-header') {
            const raw = String(block.title || block.body || '');
            const m = !block.part ? raw.match(/^(Part\s+[IVX]+)\s+(.+)$/i) : null;
            return (
                <div key={idx} className={`flen2-part-header ${customClass}`} style={style}>
                    {block.part && block.title ? (
                        <><span>{formatText(block.part)}</span><span>{formatText(block.title)}</span></>
                    ) : m ? (
                        <><span>{formatText(m[1])}</span><span>{formatText(m[2])}</span></>
                    ) : formatText(raw)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`flen2-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-reading-header' || bType === 'reading-title') {
            return (
                <div key={idx} className={customClass} style={style}>
                    <div className="flen2-reading-header">{formatText(block.title || block.body || '')}</div>
                    {block.author && <span className="flen2-reading-author">{formatText(block.author)}</span>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-activity' || bType === 'flen2-activity-box' || bType === 'activity-box' || bType === 'activity') {
            const isBoxed = block.boxed === true || (block.boxed !== false && bType === 'flen2-activity-box');
            const lineCls = block.solid ? 'flen2-solid-line' : 'flen2-dashed-line';
            let qNum = 0;
            let iNum = 0;

            return (
                <div key={idx} className={`${isBoxed ? 'flen2-activity-box' : 'flen2-activity-container'} ${customClass}`} style={style}>
                    {(block.title || block.label) && (
                        <div className="flen2-activity-title">{formatText(block.title || block.label)}</div>
                    )}
                    {block.instruction && <div className="flen2-instruction">{formatText(block.instruction)}</div>}
                    {block.context && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.context)}</div>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.questions) ? block.questions.map((q, qIdx) => {
                        const qText = typeof q === 'string' ? q : (q?.text || q?.question || '');
                        const shouldSkip = block.numbered === false || skipAutoNumRegex.test(qText.trim());
                        if (!shouldSkip) qNum++;
                        const qLines = typeof q === 'object' && q !== null && q.lines ? q.lines : 0;
                        const qLineCls = typeof q === 'object' && q !== null && q.solid ? 'flen2-solid-line' : 'flen2-dashed-line';
                        return (
                            <React.Fragment key={qIdx}>
                                <div className="flen2-activity-item">
                                    {!shouldSkip && <b>{qNum}. </b>}
                                    {formatText(qText)}
                                    {typeof q === 'object' && Array.isArray(q.options) && (
                                        <div style={{ paddingLeft: '18px', marginTop: '4px' }}>
                                            {q.options.map((opt, oIdx) => <div key={oIdx}>{formatText(opt)}</div>)}
                                        </div>
                                    )}
                                    {typeof q === 'object' && Array.isArray(q.subItems) && (
                                        <div style={{ paddingLeft: '18px', marginTop: '4px' }}>
                                            {q.subItems.map((s, sIdx) => <div key={sIdx}>{formatText(s)}</div>)}
                                        </div>
                                    )}
                                </div>
                                {qLines > 0 && Array.from({ length: qLines }).map((_, lIdx) => (
                                    <span key={`ql-${qIdx}-${lIdx}`} className={qLineCls} />
                                ))}
                            </React.Fragment>
                        );
                    }) : Array.isArray(block.items) ? block.items.map((it, iIdx) => {
                        const iText = typeof it === 'string' ? it : (it?.text || it?.body || '');
                        const shouldSkip = block.numbered === false || skipAutoNumRegex.test(iText.trim());
                        if (!shouldSkip) iNum++;
                        return (
                            <div key={iIdx} className="flen2-activity-item">
                                {!shouldSkip && <b>{iNum}. </b>}
                                {formatText(iText)}
                            </div>
                        );
                    }) : null}
                    {block.table && Array.isArray(block.table.rows) && (
                        <>
                            {block.table.title && <div className="flen2-table-caption">{formatText(block.table.title)}</div>}
                            <table className={`flen2-table ${block.table.shaded ? 'shaded' : ''} ${block.table.tableClass || ''}`}>
                                <tbody>
                                    {block.table.rows.map((row, rIdx) => (
                                        <tr key={rIdx}>
                                            {Array.isArray(row) && row.map((c, cIdx) => {
                                                const isHeader = (rIdx === 0 && block.table.headerStyle !== false);
                                                const Tag = isHeader ? 'th' : 'td';
                                                const content = typeof c === 'object' && c !== null ? c.text : c;
                                                const cellStyle = typeof c === 'object' && c !== null ? {
                                                    backgroundColor: c.bg || undefined,
                                                    color: c.color || undefined,
                                                    textAlign: c.align || undefined,
                                                    fontWeight: c.bold ? 'bold' : undefined,
                                                    fontStyle: c.italic ? 'italic' : undefined
                                                } : {};
                                                return (
                                                    <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                        {formatText(content)}
                                                    </Tag>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </>
                    )}
                    {typeof block.lines === 'number' && block.lines > 0 && Array.from({ length: block.lines }).map((_, lIdx) => (
                        <span key={`bl-${lIdx}`} className={lineCls} />
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-note' || bType === 'flen2-note-box' || bType === 'note-box' || bType === 'grammar-note') {
            return (
                <div key={idx} className={`flen2-note-box ${customClass}`} style={style}>
                    {block.title !== false && <span className="flen2-note-title">{formatText(block.title || 'Note')}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.sections) && block.sections.map((sec, sIdx) => (
                        <React.Fragment key={sIdx}>
                            {sec.title && <span className="flen2-note-subtitle">{formatText(sec.title)}</span>}
                            {sec.body && <div>{formatText(sec.body)}</div>}
                            {Array.isArray(sec.examples) && (
                                <>
                                    <div style={{ fontWeight: 'bold', fontStyle: 'italic', marginTop: '6px' }}>Example:</div>
                                    {sec.examples.map((ex, eIdx) => (
                                        <div key={eIdx} className="flen2-note-example">{formatText(ex)}</div>
                                    ))}
                                </>
                            )}
                        </React.Fragment>
                    ))}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="flen2-bullet-item">
                            <div className="flen2-bullet-char">•</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-wordbank' || bType === 'wordbank-box' || bType === 'word-bank') {
            const cols = block.columns || block.cols || 3;
            const gridWeight = block.boxed === false ? 'normal' : 'bold';
            const gridStyle = block.italic ? { fontWeight: gridWeight, fontStyle: 'italic' } : { fontWeight: gridWeight };
            return (
                <div key={idx} className={`${block.boxed === false ? 'flen2-wordbank-unboxed' : 'flen2-wordbank-box'} ${customClass}`} style={style}>
                    {block.title && <div className="flen2-wordbank-title">{formatText(block.title)}</div>}
                    {Array.isArray(block.words) ? (
                        block.layout === 'slash' ? (
                            <div>{block.words.map((w, wIdx) => <React.Fragment key={wIdx}>{wIdx > 0 ? ' / ' : ''}{formatText(w)}</React.Fragment>)}</div>
                        ) : (
                            <div className="flen2-wordbank-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, ...gridStyle }}>
                                {block.words.map((w, wIdx) => <span key={wIdx}>{formatText(w)}</span>)}
                            </div>
                        )
                    ) : block.body ? (
                        <div>{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-answers' || bType === 'answer-grid' || bType === 'answers-grid') {
            const columns = block.columns || 2;
            const items = block.items || block.slots || [];
            const perCol = Math.ceil(items.length / columns) || 1;
            return (
                <div key={idx} className={`flen2-answers-container ${customClass}`} style={style}>
                    {block.title !== false && <span className="flen2-answers-title">{formatText(block.title || 'Answers')}</span>}
                    <div className="flen2-answers-grid">
                        {Array.from({ length: columns }).map((_, cIdx) => {
                            const colItems = items.slice(cIdx * perCol, (cIdx + 1) * perCol);
                            return (
                                <div key={cIdx} className="flen2-answers-col">
                                    {colItems.map((slot, sIdx) => {
                                        const num = typeof slot === 'object' && slot !== null
                                            ? (slot.no || '')
                                            : (typeof slot === 'string' && /^[0-9]+/.test(slot) ? '' : `${cIdx * perCol + sIdx + 1}.`);
                                        const slotContent = typeof slot === 'object' && slot !== null ? (slot.text || '') : slot;
                                        return (
                                            <div key={sIdx} className="flen2-answer-row">
                                                <span className="flen2-answer-num">{num}</span>
                                                <span className="flen2-answer-line">{formatText(slotContent)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-ref-box' || bType === 'references-box' || bType === 'references') {
            return (
                <div key={idx} className={`flen2-ref-box ${customClass}`} style={style}>
                    <span className="flen2-ref-title">{formatText(block.title || 'References')}</span>
                    {Array.isArray(block.items) ? block.items.map((r, rIdx) => (
                        <div key={rIdx} className="flen2-ref-item">{formatText(r)}</div>
                    )) : block.body ? (
                        <div>{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-dialogue' || bType === 'dialogue-block') {
            return (
                <div key={idx} className={`flen2-dialogue-block ${customClass}`} style={style}>
                    {Array.isArray(block.exchanges) ? block.exchanges.map((ex, eIdx) => (
                        <div key={eIdx} className="flen2-dialogue-row">
                            <span className="flen2-dialogue-speaker">{formatText(ex.speaker)}:</span>
                            {formatText(ex.text)}
                        </div>
                    )) : Array.isArray(block.lines) ? block.lines.map((l, lIdx) => (
                        <div key={lIdx} className="flen2-dialogue-row">{formatText(l)}</div>
                    )) : block.body ? formatText(block.body) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-dotted-lines' || bType === 'flen2-dashed-lines' || bType === 'blank-lines') {
            const count = block.count || block.lines || 3;
            const lineCls = block.solid ? 'flen2-solid-line' : 'flen2-dashed-line';
            return (
                <div key={idx} className={customClass} style={style}>
                    {Array.from({ length: count }).map((_, lIdx) => <span key={lIdx} className={lineCls} />)}
                </div>
            );
        }

        if (bType === 'flen2-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'bullet': '•', 'dot': '•', 'check': '✓', 'arrow': '➢', 'square': '▪', 'dash': '-', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, bIdx) => (
                        <div key={bIdx} className="flen2-bullet-item">
                            <div className="flen2-bullet-char">{bChar}</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div className="flen2-table-caption">{formatText(block.title)}</div>}
                    <table className={`flen2-table ${block.shaded ? 'shaded' : ''} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`flen2-figure ${customClass}`} style={figStyle}>
                    <DynamicImage
                        src={imgUrl}
                        svgCode={block.svgCode}
                        alt={captionText}
                        bookTitle={effectiveBookTitle}
                        fallbackText={`[Figure unavailable${captionText ? `: ${captionText}` : ''}]`}
                    />
                    {captionText && <div className="flen2-figure-caption">{formatText(captionText)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`flen2-toc-container ${customClass}`} style={style}>
                    {(block.showHeader || block.leftHeader || block.rightHeader) && (
                        <div className="flen2-toc-header-row">
                            <span>{formatText(block.leftHeader || 'Table of Contents')}</span>
                            <span>{formatText(block.rightHeader || 'Page')}</span>
                        </div>
                    )}
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        const partMatch = (typeof entry === 'object' && !entry.part) ? String(text).match(/^(Part\s+[IVX]+|[A-C]\.)\s+(.+)$/i) : null;
                        return (
                            <div key={eIdx} className={`flen2-toc-item flen2-toc-level-${lvl}`}>
                                {typeof entry === 'object' && entry.part ? (
                                    <>
                                        <span className="flen2-toc-part">{formatText(entry.part)}</span>
                                        <span className="flen2-toc-text">{formatText(text)}</span>
                                    </>
                                ) : partMatch && lvl >= 1 ? (
                                    <>
                                        <span className="flen2-toc-part">{formatText(partMatch[1])}</span>
                                        <span className="flen2-toc-text">{formatText(partMatch[2])}</span>
                                    </>
                                ) : (
                                    <span className="flen2-toc-text">{formatText(text)}</span>
                                )}
                                <span className="flen2-toc-dots"></span>
                                <span className="flen2-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-divider' || bType === 'divider-page') {
            return (
                <div key={idx} className={`flen2-divider-container ${customClass}`} style={style}>
                    <div className="flen2-divider-title">{formatText(block.title || block.body || '')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen2-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer flen2-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'flen2-cover' || bType === 'cover') {
            const cornerSvg = (
                <svg viewBox="0 0 40 40" width="38" height="38" xmlns="http://www.w3.org/2000/svg">
                    <rect x="2" y="2" width="36" height="36" fill="#007a78" stroke="#111" strokeWidth="1.2" />
                    <path d="M6,36 C6,16 16,6 36,6 L36,36 Z" fill="#5bc0de" stroke="#111" strokeWidth="1.2" />
                    <path d="M12,36 C12,20 20,12 36,12 L36,36 Z" fill="#3c1e70" stroke="#111" strokeWidth="1" />
                    <path d="M18,36 C18,24 24,18 36,18" fill="none" stroke="#9b59b6" strokeWidth="2" />
                </svg>
            );
            return (
                <div key={idx} className={`flen2-cover-frame ${customClass}`} style={style}>
                    <div className="flen2-cover-corner tl">{cornerSvg}</div>
                    <div className="flen2-cover-corner tr">{cornerSvg}</div>
                    <div className="flen2-cover-corner bl">{cornerSvg}</div>
                    <div className="flen2-cover-corner br">{cornerSvg}</div>
                    <div className="flen2-cover-top-label">{formatText(block.topLabel || 'Module for')}</div>
                    <div className="flen2-cover-title">{formatText(block.title || 'Communicative English<br>Language Skills II')}</div>
                    <div className="flen2-cover-author">
                        <div>by</div>
                        <b>{formatText(block.author || 'Abiy Yigzaw')}</b>
                    </div>
                    <div className="flen2-cover-date">{formatText(block.date || 'Jan. 2020')}</div>
                    {block.page !== false && <div className="flen2-cover-page-num">{formatText(block.page || 'i')}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    // 00q. Communicative English Language Skills I Dedicated Primitives (FLEn 1011)
    if (prefix === 'flen') {
        const skipAutoNumRegex = /^(?:[0-9]+[\.\)]|[a-zA-Z][\.\)]|[•➢✓▪❖\-\*]|_{2,}|\-{3,})/;

        if (bType === 'flen-chapter-header' || bType === 'unit-header' || bType === 'chapter-header') {
            return (
                <div key={idx} className={`flen-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-sub-header' || bType === 'sub-header' || bType === 'header') {
            const level = block.level || 1;
            return (
                <div key={idx} className={`flen-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-activity' || bType === 'activity-box' || bType === 'activity') {
            const titleStr = String(block.title || block.label || '').trim();
            const isAnswersBlanks = /^answers$/i.test(titleStr) && Array.isArray(block.items) && block.items.length >= 6 && block.items.every(i => {
                const t = typeof i === 'string' ? i : (i?.text || i?.body || '');
                return /^[\d+\.\s\-_]+$/.test(t.trim());
            });
            let iNum = 0;

            const renderRows = () => (block.items || []).map((it, iIdx) => {
                const iText = typeof it === 'string' ? it : (it?.text || it?.body || '');
                const shouldSkip = block.numbered === false || skipAutoNumRegex.test(iText.trim());
                if (!shouldSkip) iNum++;
                const iLines = typeof it === 'object' && it !== null && it.lines ? it.lines : 0;
                return (
                    <React.Fragment key={iIdx}>
                        <div style={{ fontWeight: 'normal', marginTop: '6px', paddingLeft: isAnswersBlanks ? 0 : '18px', textAlign: 'justify' }}>
                            {!shouldSkip && <b>{iNum}. </b>}
                            {formatText(iText)}
                            {typeof it === 'object' && it !== null && Array.isArray(it.options) && (
                                <div style={{ paddingLeft: '20px', marginTop: '4px' }}>
                                    {it.options.map((opt, oIdx) => <div key={oIdx}>{formatText(opt)}</div>)}
                                </div>
                            )}
                            {typeof it === 'object' && it !== null && Array.isArray(it.subItems) && (
                                <div style={{ paddingLeft: '20px', marginTop: '4px' }}>
                                    {it.subItems.map((s, sIdx) => <div key={sIdx}>{formatText(s)}</div>)}
                                </div>
                            )}
                        </div>
                        {iLines > 0 && Array.from({ length: iLines }).map((_, lIdx) => (
                            <span key={`fl-${iIdx}-${lIdx}`} className="flen-blank-line" />
                        ))}
                    </React.Fragment>
                );
            });

            return (
                <div key={idx} className={`flen-activity-title ${customClass}`} style={style}>
                    {titleStr && <div>{formatText(titleStr)}</div>}
                    {block.instruction && <div className="flen-instruction">{formatText(block.instruction)}</div>}
                    {block.body && <div style={{ fontWeight: 'normal', marginTop: '6px' }}>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && (
                        isAnswersBlanks ? <div className="flen-answers-grid">{renderRows()}</div> : renderRows()
                    )}
                    {typeof block.lines === 'number' && block.lines > 0 && Array.from({ length: block.lines }).map((_, lIdx) => (
                        <span key={`bl-${lIdx}`} className="flen-blank-line" />
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-note-box' || bType === 'note-box') {
            const bChar = block.bullet === 'check' ? '✓' : '➢';
            const cols = block.columns || 3;
            return (
                <div key={idx} className={`flen-note-box ${customClass}`} style={style}>
                    {block.title && <span className="flen-note-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        block.numbered ? (
                            <div key={iIdx} style={{ marginTop: '6px', paddingLeft: '16px' }}>
                                <b>{iIdx + 1}.</b> {formatText(typeof it === 'object' && it !== null ? it.text : it)}
                            </div>
                        ) : (
                            <div key={iIdx} className="flen-bullet-item">
                                <div className="flen-bullet-char">{bChar}</div>
                                <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                            </div>
                        )
                    ))}
                    {Array.isArray(block.grid) && (
                        <div className="flen-word-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
                            {block.grid.map((w, wIdx) => <div key={wIdx}>{formatText(w)}</div>)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-dialogue' || bType === 'dialogue-block') {
            return (
                <div key={idx} className={`flen-dialogue-block ${customClass}`} style={style}>
                    {Array.isArray(block.exchanges) ? block.exchanges.map((ex, eIdx) => {
                        const hasText = ex.text !== undefined && ex.text !== null && String(ex.text).trim() !== '';
                        return (
                            <div key={eIdx} className={!hasText ? 'flen-dialogue-heading' : undefined}>
                                <span className="flen-dialogue-speaker">{formatText(ex.speaker)}{hasText ? ':' : ''}</span>
                                {hasText ? formatText(ex.text) : null}
                            </div>
                        );
                    }) : (
                        <div>
                            <span className="flen-dialogue-speaker">{formatText(block.speaker)}{(block.text || block.body) ? ':' : ''}</span>
                            {formatText(block.text || block.body || '')}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-bullet-list' || bType === 'bullet-list') {
            const charMap = { 'arrow': '➢', 'arrow-alt': '➢', 'check': '✓', 'dot': '•', 'red-dot': '●', 'dash': '-', 'default': '•' };
            const bChar = charMap[block.bullet] || charMap['default'];
            const bulletStyle = block.bulletColor ? { color: block.bulletColor } : (block.bullet === 'red-dot' ? { color: '#d93025' } : undefined);
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((item, bIdx) => {
                        const isObj = typeof item === 'object' && item !== null;
                        const text = isObj ? item.text : item;
                        const itemStyle = isObj && item.gapBefore ? { marginTop: '14px' } : undefined;
                        return (
                            <div key={bIdx} className="flen-bullet-item" style={itemStyle}>
                                <div className="flen-bullet-char" style={bulletStyle}>{bChar}</div>
                                <div>{formatText(text)}</div>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx}>{formatText(typeof li === 'object' && li !== null ? li.text : li)}</li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-checkbox-list' || bType === 'checkbox-list') {
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((text, cIdx) => (
                        <div key={cIdx} className="flen-checkbox-item">
                            <div className="flen-checkbox-box">□</div>
                            <div>{formatText(typeof text === 'object' && text !== null ? text.text : text)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-word-grid' || bType === 'word-grid') {
            const cols = block.columns || block.cols || 5;
            return (
                <div key={idx} className={`flen-word-grid ${customClass}`} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, ...style }}>
                    {(block.words || block.items || []).map((w, wIdx) => (
                        <div key={wIdx}>{formatText(typeof w === 'object' && w !== null ? w.text : w)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-gap-tag' || bType === 'gap-tag') {
            return (
                <div key={idx} className={`flen-gap-tag ${customClass}`} style={style}>
                    {formatText(block.label || block.number || block.body || '')}
                </div>
            );
        }

        if (bType === 'flen-blank-lines' || bType === 'blank-lines') {
            const linesCount = block.count || block.lines || 3;
            return (
                <div key={idx} className={customClass} style={style}>
                    {Array.from({ length: linesCount }).map((_, lIdx) => <span key={lIdx} className="flen-blank-line" />)}
                </div>
            );
        }

        if (bType === 'flen-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`flen-table ${block.shaded ? 'shaded' : ''} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((c, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const content = typeof c === 'object' && c !== null ? c.text : c;
                                        const cellStyle = typeof c === 'object' && c !== null ? {
                                            backgroundColor: c.bg || undefined,
                                            color: c.color || undefined,
                                            textAlign: c.align || undefined,
                                            fontWeight: c.bold ? 'bold' : undefined,
                                            fontStyle: c.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={c?.colSpan} rowSpan={c?.rowSpan} style={cellStyle}>
                                                {formatText(content)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-figure' || bType === 'figure' || bType === 'graphic' || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`flen-figure ${customClass}`} style={figStyle}>
                    <DynamicImage
                        src={imgUrl}
                        svgCode={block.svgCode}
                        alt={captionText}
                        bookTitle={effectiveBookTitle}
                        fallbackText={`[Figure unavailable${captionText ? `: ${captionText}` : ''}]`}
                    />
                    {captionText && (
                        <div className={block.darkCaption ? 'flen-figure-caption dark-bar' : 'flen-figure-caption'}>
                            {formatText(captionText)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-toc' || bType === 'toc') {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div className="flen-toc-title">{formatText(block.title)}</div>}
                    <div className="flen-toc-container">
                        {(block.showHeader !== false && (block.showHeader || block.leftHeader || block.rightHeader)) && (
                            <div className="flen-toc-header-row">
                                <span>{formatText(block.leftHeader || 'Contents')}</span>
                                <span>{formatText(block.rightHeader || 'Page')}</span>
                            </div>
                        )}
                        {entries.map((entry, eIdx) => {
                            const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                            const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                            const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                            return (
                                <div key={eIdx} className={`flen-toc-item flen-toc-level-${lvl}`}>
                                    <span className="flen-toc-text">{formatText(text)}</span>
                                    <span className="flen-toc-page">{pg}</span>
                                </div>
                            );
                        })}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-reference' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`flen-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'flen-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer flen-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(String(block.val || block.page || ''))}</span>
                </div>
            );
        }

        if (bType === 'flen-cover' || bType === 'cover') {
            return (
                <div key={idx} className={`flen-cover-container ${customClass}`} style={style}>
                    <div className="flen-cover-top">
                        <div>{formatText(block.country || 'Federal Democratic Republic of Ethiopia')}</div>
                        <div>{formatText(block.institution || 'Ministry of Science and Higher Education')}</div>
                    </div>
                    <div className="flen-cover-title">
                        {formatText(block.title || 'Module for <i>Communicative English Language Skills I (FLEn 1011)</i>')}
                    </div>
                    {Array.isArray(block.authors) && (
                        <div className="flen-cover-authors">
                            <b>{formatText(block.authorsTitle || 'Members of the Module Writing Team')}</b>
                            <ol style={{ paddingLeft: '36px', margin: '8px 0' }}>
                                {block.authors.map((a, aIdx) => <li key={aIdx}>{formatText(a)}</li>)}
                            </ol>
                        </div>
                    )}
                    <div className="flen-cover-date">{formatText(block.date || 'September 2019')}</div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }

    
// 0. Universal Unit & Chapter Headers for All Subjects
    const isUnitOrChapter = 
        (bType.includes('unit') && !bType.includes('outcomes') && !bType.includes('summary')) || 
        (bType.includes('chapter') && !bType.includes('outcomes') && !bType.includes('summary')) || 
        bType === 'title-page' ||
        (block.number && (block.title || bType === 'header' || bType.includes('head'))) ||
        (bType !== 'paragraph' && typeof block.body === 'string' && /^(chapter|unit)\s+([0-9]+|[a-z]+)\b/i.test(block.body.trim()));

    if (isUnitOrChapter) {
        const rawNum = String(block.number || block.label || '').trim();
        const isSubSection = /^\d+(\.\d+)+$/.test(rawNum);
        
        let formattedLabel = rawNum;
        if (!isSubSection && rawNum) {
            const hasPrefix = /^(unit|chapter|part|module)\b/i.test(rawNum);
            if (!hasPrefix) {
                // Deduce whether this subject is divided into Units or Chapters
                const usesUnit = ['anthro', 'history', 'snie', 'mced'].includes(prefix) || bType.includes('unit');
                const term = usesUnit ? 'Unit' : 'Chapter';
                formattedLabel = `${term} ${rawNum}`;
            }
        }

        const mainTitle = block.title || (isSubSection ? '' : block.body) || block.main || '';
        const isChapter = bType.includes('chapter');

        return (
            <div 
                key={idx} 
                className={`book-block type-unit-header type-chapter-header chapter-header ${prefix ? (isChapter ? `${prefix}-chapter-header` : `${prefix}-unit-header`) : ''} ${customClass}`} 
                style={style}
            >
                {formattedLabel && (
                    <div className={`book-block-label chapter-number ${prefix ? `${prefix}-unit-label ${prefix}-chapter-num` : ''}`}>
                        {formatText(formattedLabel)}
                    </div>
                )}
                {mainTitle && (
                    <h1 className={`book-block-title chapter-title ${prefix ? `${prefix}-unit-title ${prefix}-chapter-title` : ''}`}>
                        {formatText(mainTitle)}
                    </h1>
                )}
                {block.hours && (
                    <div className={`book-block-hours ${prefix ? `${prefix}-unit-hours` : ''}`}>
                        {formatText(block.hours)}
                    </div>
                )}
                {block.sub && (
                    <div className={`book-block-sub ${prefix ? `${prefix}-unit-sub ${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>
                        {formatText(block.sub)}
                    </div>
                )}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 0b. Cover Pages & Sophisticated Title Layouts
    if (bType === 'cover' || bType.includes('-cover')) {
        let coverInner;

        if (prefix === 'math') {
            return (
                <div key={idx} className={`book-cover-container ${prefix}-cover-container ${block.socialTheme ? 'social-theme' : ''} ${customClass}`} style={style}>
                    {block.topTitle && <div className={`${prefix}-cover-top`}>{formatText(block.topTitle)}</div>}
                    <div className={`${prefix}-cover-main`}>
                        {block.title && <h1 className={`${prefix}-cover-title`}>{formatText(block.title)}</h1>}
                        {block.prepared && <div className={`${prefix}-cover-prepared`}>{formatText(block.prepared)}</div>}
                        {block.authors && <div className={`${prefix}-cover-authors`}>{formatText(block.authors)}</div>}
                        {block.moshe && <div className={`${prefix}-cover-moshe`}>{formatText(block.moshe)}</div>}
                    </div>
                    <div className={`${prefix}-cover-grid`}>
                        <div className={`${prefix}-cover-maroon`}></div>
                        <div className={`${prefix}-cover-teal`}></div>
                    </div>
                    {block.bottomTitle && <div className={`${prefix}-cover-bottom`}>{formatText(block.bottomTitle)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        coverInner = (
            <>
                {block.topTitle && <div className={`${prefix}-cover-top`}>{formatText(block.topTitle)}</div>}
                {block.logos && (
                    <div className={`${prefix}-cover-logos`}>
                        {block.logos.map((l, i) => <DynamicImage key={i} src={l.src} alt="Logo" bookTitle={bookTitle} />)}
                    </div>
                )}
                {block.title && <h1 className={`${prefix}-cover-title`}>{formatText(block.title)}</h1>}
                {block.subtitle && <h2 className={`${prefix}-cover-subtitle`}>{formatText(block.subtitle)}</h2>}
                {block.code && <div className={`${prefix}-cover-code`}>{formatText(block.code)}</div>}
                {block.institution && <div className={`${prefix}-cover-institution`}>{formatText(block.institution)}</div>}

                {prefix === 'mced' && block.authorGrid ? (
                    <table className={`${prefix}-cover-author-grid`}>
                        <tbody>
                            {block.authorGrid.map((r, rI) => (
                                <tr key={rI}>
                                    <td className="author-name">{formatText(r.name)}</td>
                                    <td className="author-title">{formatText(r.title)}</td>
                                    <td className="author-inst">{formatText(r.inst)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : prefix === 'psych' && block.contributorsList ? (
                    <div className={`${prefix}-cover-contributors`}>
                        {block.contributorsList.map((c, cI) => (
                            <div key={cI} className="contributor-item">
                                <span className="contributor-name">{formatText(c.name)}</span>
                                <span className="contributor-detail">{formatText(c.detail)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    block.authors && <div className={`${prefix}-cover-authors ${prefix}-cover-authors-box`}>
                        {block.authorsTitle && <span className={`${prefix}-cover-authors-title`}>{formatText(block.authorsTitle)}</span>}
                        {Array.isArray(block.authors) ? (
                            <ul className={`${prefix}-cover-authors-list`}>
                                {block.authors.map((a, i) => <li key={i}>{formatText(a)}</li>)}
                            </ul>
                        ) : (
                            formatText(block.authors)
                        )}
                    </div>
                )}

                {block.overview && <div className={`${prefix}-cover-overview`}>{formatText(block.overview)}</div>}
                {block.credits && <div className={`${prefix}-cover-credits`} dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(block.credits)}} />}
                {block.location && <div className={`${prefix}-cover-location`}>{formatText(block.location)}</div>}
                {block.date && <div className={`${prefix}-cover-date`}>{formatText(block.date)}</div>}
                {renderAIExtension(block, actions)}
            </>
        );

        return (
            <div key={idx} className={`book-cover-container ${prefix}-cover-container ${customClass}`} style={style}>
                {prefix === 'history' ? (
                    <div className={`${prefix}-cover-frame`}>
                        <div className={`${prefix}-bolt`} style={{top: -10, left: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{top: -10, right: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{bottom: -10, left: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{bottom: -10, right: -10}}></div>
                        {coverInner}
                    </div>
                ) : coverInner}
            </div>
        );
    }

    // 0c. Bespoke STEM & Analytical Blocks
    if (bType === 'equation-row' || block.equationRow) {
        return (
            <div key={idx} className={`book-equation-row ${prefix ? `${prefix}-equation-row` : ''} ${customClass}`} style={style}>
                <div className={`book-eq-body ${prefix ? `${prefix}-eq-body` : ''}`}>{formatText(block.body || block.text)}</div>
                {block.num && <div className={`book-eq-num ${prefix ? `${prefix}-eq-num` : ''}`}>({block.num})</div>}
            </div>
        );
    }

    if (bType === 'factor-chain' && prefix === 'chem') {
        return (
            <div key={idx} className="chem-factor-chain">
                {block.chain.map((item, i) => (
                    <span key={i} className={item.op ? 'chem-factor-op' : 'chem-factor-term'}>{formatText(item.text || item)}</span>
                ))}
            </div>
        );
    }

    if (bType === 'orbital-diagram' && prefix === 'chem') {
        return (
            <div key={idx} className="chem-orbital-diagram">
                {block.symbol && <div className="chem-orbital-symbol">{formatText(block.symbol)}</div>}
                {block.groups?.map((g, i) => (
                    <div key={i} className="chem-orbital-group">
                        <div className="chem-orbital-boxes">
                            {g.boxes?.map((b, bi) => <div key={bi} className="chem-orbital-box">{formatText(b)}</div>)}
                        </div>
                        {g.label && <div className="chem-orbital-label">{formatText(g.label)}</div>}
                    </div>
                ))}
            </div>
        );
    }

    if (bType === 'ansoff-matrix' && prefix === 'entre') {
        return (
            <div key={idx} className="entre-ansoff-matrix">
                {block.quadrants?.map((q, i) => (
                    <div key={i} className="entre-ansoff-quadrant">
                        <div className="entre-label-axis">{formatText(q.label)}</div>
                        <div>{formatText(q.text)}</div>
                    </div>
                ))}
            </div>
        );
    }

    if (bType === 'form-row' && prefix === 'entre') {
        return (
            <div key={idx} className="entre-form-row">
                <span className="entre-form-label">{formatText(block.label)}</span>
                <span className="entre-form-line"></span>
            </div>
        );
    }

    if (bType === 'trio-portraits' && prefix === 'glaf') {
        return (
            <div key={idx} className="glaf-trio-portraits">
                {block.images?.map((img, i) => (
                    <div key={i} className="glaf-trio-item">
                        <DynamicImage src={img.src} alt={img.caption} bookTitle={bookTitle} />
                        {img.caption && <div>{formatText(img.caption)}</div>}
                    </div>
                ))}
            </div>
        );
    }

    // 1. Spacers & Dividers
    if (bType === 'spacer') {
        return <div key={idx} className={blockClass} style={{ height: block.height || '20px', flexGrow: block.flex || 0, ...style }} />;
    }

    if (bType === 'divider' || bType.includes('line') || bType === 'hr') {
        return <hr key={idx} className={`book-divider type-${bType} ${customClass}`} style={style} />;
    }

    // 2. Media, Figures & Graphics (Zero phantom fetches - only runs on real URLs or SVGs)
    if (block.url || block.src || block.imageUrl || block.img || block.svgCode || bType === 'graphic' || bType === 'figure' || bType.includes('image')) {
        const imgUrl = block.url || block.src || block.imageUrl || block.img;
        const captionText = block.caption || block.title || '';
        const containerStyle = { ...style };
        delete containerStyle.height;

        return (
            <div key={idx} className={`book-graphic-container univ-graphic-container type-${bType} ${prefix ? `${prefix}-figure ${prefix}-${bType}` : ''} ${customClass}`} style={containerStyle}>
                <DynamicImage 
                    src={imgUrl} 
                    svgCode={block.svgCode} 
                    alt={captionText || ""} 
                    className="book-graphic-img" 
                    bookTitle={effectiveBookTitle} 
                />
                {captionText && (
                    <div className={`book-graphic-caption univ-graphic-caption ${prefix ? `${prefix}-figure-caption` : ''}`}>
                        {formatText(captionText)}
                    </div>
                )}
                {block.source && (
                    <div className={`book-graphic-source ${prefix ? `${prefix}-source-line` : ''}`}>
                        {formatText(block.source)}
                    </div>
                )}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 3. Tables Matrix
    if (block.rows && Array.isArray(block.rows)) {
        return (
            <div key={idx} className={`book-table-wrapper type-${bType} ${customClass}`} style={style}>
                {block.title && (
                    <div className={`book-table-title ${prefix ? `${prefix}-table-caption` : ''}`}>
                        {formatText(block.title)}
                    </div>
                )}
                <table className={`book-table univ-table ${prefix ? `${prefix}-table ${prefix}-${bType}` : ''} ${customClass}`}>
                    <tbody>
                        {block.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                                {Array.isArray(row) && row.map((cell, cIdx) => {
                                    const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                    const Tag = isHeader ? 'th' : 'td';
                                    const cellContent = typeof cell === 'object' && cell !== null ? cell.text : cell;
                                    const cellStyle = typeof cell === 'object' && cell !== null ? {
                                        backgroundColor: cell.bg || undefined,
                                        color: cell.color || undefined,
                                        textAlign: cell.align || undefined,
                                        fontWeight: cell.bold ? 'bold' : undefined,
                                        fontStyle: cell.italic ? 'italic' : undefined
                                    } : {};
                                    return (
                                        <Tag key={cIdx} colSpan={cell?.colSpan} rowSpan={cell?.rowSpan} style={cellStyle}>
                                            {formatText(cellContent)}
                                        </Tag>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 4. Lists & Iterables (Strict text/Unicode bullets, Callout/Reflection/Outcomes boxes)
    if (block.items && Array.isArray(block.items)) {
        const bChar = bulletCharMap[block.bullet] || bulletCharMap['default'];
        const explicitBulletImg = block.bulletImg || block.bulletUrl || null;
        const explicitIcon = block.iconUrl || block.icon || null;
        
        const anthroBulletMap = {
            'arrow': 'bullet-swirl.png',
            'diamond': 'bullet-spark.png',
            'check': 'bullet-check.png'
        };
        const bulletKey = block.bullet || (prefix === 'anthro' && bType === 'unit-outcomes' ? 'arrow' : null);
        const resolvedBulletImg = explicitBulletImg || (prefix === 'anthro' && bulletKey ? anthroBulletMap[bulletKey] : null);

        const isBox = bType.includes('box') || bType.includes('outcomes') || bType.includes('objective') || bType.includes('review') || bType.includes('callout') || bType.includes('prompt') || bType.includes('summary') || bType.includes('reflection') || bType.includes('activity');
        const baseBType = bType.replace(/-box$/, '');
        const coreBType = baseBType.replace(/^unit-/, '').replace(/^chapter-/, '');
        const boxClass = isBox ? (prefix ? `${prefix}-${bType} ${prefix}-${baseBType}-box ${prefix}-${coreBType}-box book-box-container` : 'book-box-container') : '';
        const titleClass = isBox ? (prefix ? `${prefix}-${bType}-title ${prefix}-${baseBType}-title ${prefix}-${coreBType}-title ${prefix}-${baseBType}-tag ${prefix}-${baseBType}-header ${prefix}-sub-header book-box-title` : 'book-box-title') : 'book-list-title';

        if (prefix === 'spsc' || bType.startsWith('spsc-')) {
            if (bType === 'spsc-objectives') {
                return (
                    <div key={idx} className={`spsc-objectives-box ${customClass}`} style={style}>
                        {block.title && <div className="spsc-objectives-title">{formatText(block.title)}</div>}
                        {block.body && <div className="spsc-objectives-intro">{formatText(block.body)}</div>}
                        <ul className="spsc-objectives-list">
                            {block.items.map((item, bIdx) => (
                                <li key={bIdx}>{formatText(typeof item === 'object' && item !== null ? item.text : item)}</li>
                            ))}
                        </ul>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            if (bType === 'spsc-activity') {
                const heading = block.label || block.title;
                const isSelfTest = /self-test/i.test(heading || '');
                const variantClass = block.variant ? `spsc-activity-${block.variant}` : '';
                const activityItems = Array.isArray(block.items) ? block.items : [];
                return (
                    <div key={idx} className={`${isSelfTest ? 'spsc-selftest-box' : 'spsc-activity-box'} ${variantClass} ${customClass}`} style={style}>
                        {heading && (
                            <div className={isSelfTest ? 'spsc-selftest-title' : 'spsc-activity-header'}>
                                {formatText(heading)}
                            </div>
                        )}
                        <div className={isSelfTest ? 'spsc-selftest-body' : 'spsc-activity-body'}>
                            {block.prompt && <div className="spsc-activity-prompt">{formatText(block.prompt)}</div>}
                            {block.body && <div className="spsc-activity-text">{formatText(block.body)}</div>}
                            {block.table && Array.isArray(block.table.rows) && (
                                <table className="spsc-activity-table">
                                    <tbody>
                                        {block.table.rows.map((row, rIdx) => (
                                            <tr key={rIdx}>
                                                {row.map((cell, cIdx) => {
                                                    const Tag = rIdx === 0 && block.table.header !== false ? 'th' : 'td';
                                                    return <Tag key={cIdx}>{formatText(cell)}</Tag>;
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                            {activityItems.length > 0 && (
                                <div className="spsc-activity-items">
                                    {activityItems.map((item, bIdx) => {
                                        const itemObj = typeof item === 'object' && item !== null ? item : null;
                                        const itemContent = itemObj ? itemObj.text : item;
                                        return (
                                            <div key={bIdx} className="spsc-activity-item">
                                                {formatText(itemContent)}
                                                {itemObj?.subquestions && Array.isArray(itemObj.subquestions) && (
                                                    <ol className="spsc-sub-questions" type="a">
                                                        {itemObj.subquestions.map((sq, sqIdx) => (
                                                            <li key={sqIdx}>{formatText(typeof sq === 'object' && sq !== null ? sq.text : sq)}</li>
                                                        ))}
                                                    </ol>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            if (bType === 'spsc-ordered-list' || block.ordered) {
                return (
                    <div key={idx} className={`spsc-ordered-wrap ${customClass}`} style={style}>
                        <ol className="spsc-ordered-list" start={block.start || 1}>
                            {block.items.map((item, bIdx) => (
                                <li key={bIdx}>{formatText(typeof item === 'object' && item !== null ? item.text : item)}</li>
                            ))}
                        </ol>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            const spscBullet = bulletCharMap[block.bullet] || (block.bullet && block.bullet.length <= 2 ? block.bullet : bulletCharMap.dot);
            return (
                <div key={idx} className={`spsc-bullet-list ${customClass}`} style={style}>
                    {block.title && <div className="spsc-sub-header">{formatText(block.title)}</div>}
                    {block.items.map((item, bIdx) => (
                        <div key={bIdx} className="spsc-bullet-item">
                            <span className="spsc-bullet-char">{spscBullet}</span>
                            <div className="spsc-bullet-text">{formatText(typeof item === 'object' && item !== null ? item.text : item)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        return (
            <div key={idx} className={`book-list-container univ-list-block type-${bType} ${boxClass} ${customClass}`} style={style}>
                {explicitIcon && (
                    <div className={`book-block-icon ${prefix ? `${prefix}-callout-icon` : ''}`}>
                        <DynamicImage src={explicitIcon} alt="" bookTitle={effectiveBookTitle} />
                    </div>
                )}
                <div className={`book-block-content ${explicitIcon || isBox ? (prefix ? `${prefix}-${baseBType}-content ${prefix}-${coreBType}-content ${prefix}-callout-content` : 'book-block-content') : ''}`}>
                    {block.title && <div className={titleClass}>{formatText(block.title)}</div>}
                    {block.subtitle && <div className={`book-list-subtitle ${prefix ? `${prefix}-${baseBType}-subtitle ${prefix}-sub-header` : ''}`}>{formatText(block.subtitle)}</div>}
                    {block.items.map((item, bIdx) => {
                        const itemContent = typeof item === 'object' && item !== null ? item.text : item;
                        return (
                            <div key={bIdx} className={`book-list-item ${prefix ? `${prefix}-list-item ${prefix}-bullet-item ${prefix}-arrow-list` : ''}`}>
                                {resolvedBulletImg ? (
                                    <DynamicImage src={resolvedBulletImg} alt="•" className={`book-bullet-img ${prefix ? `${prefix}-bullet-img` : ''}`} bookTitle={effectiveBookTitle} />
                                ) : isBox && !block.bullet ? null : (
                                    <div className={`book-bullet-char ${prefix ? `${prefix}-bullet-char` : ''}`}>{bChar}</div>
                                )}
                                <div className="book-list-text">
                                    {formatText(itemContent)}
                                    {item.subquestions && Array.isArray(item.subquestions) && (
                                        <ol className={`${prefix ? `${prefix}-review-subquestions` : 'review-subquestions'}`}>
                                            {item.subquestions.map((sq, sqIdx) => (
                                                <li key={sqIdx}>{formatText(typeof sq === 'object' && sq !== null ? sq.text : sq)}</li>
                                            ))}
                                        </ol>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 5. Key-Value Rows & TOC Dictionaries
    if (bType === 'kv-list' || bType.includes('toc') || (block.entries && Array.isArray(block.entries))) {
        const listItems = block.entries || block.items || [];
        const isToc = bType.includes('toc');
        const containerClass = isToc 
            ? `book-toc-container ${prefix ? `${prefix}-toc-container toc-container` : 'toc-container'}`
            : `book-kv-container ${prefix ? `${prefix}-kv-container` : ''}`;

        return (
            <div key={idx} className={`${containerClass} type-${bType} ${customClass}`} style={style}>
                {listItems.map((row, rIdx) => {
                    if (isToc || row.page !== undefined) {
                        const level = row.level || 0;
                        const levelClass = prefix ? `${prefix}-toc-level-${level} level-${level}` : `level-${level}`;
                        return (
                            <div key={rIdx} className={`book-toc-item ${prefix ? `${prefix}-toc-item toc-entry` : 'toc-entry'} ${levelClass}`}>
                                <span className={`book-toc-text ${prefix ? `${prefix}-toc-text toc-text` : 'toc-text'}`}>{formatText(row.text || row.label || row.title)}</span>
                                <span className={`book-toc-dots ${prefix ? `${prefix}-toc-dots toc-dots` : 'toc-dots'}`}></span>
                                <span className={`book-toc-page ${prefix ? `${prefix}-toc-page toc-page` : 'toc-page'}`}>{row.page}</span>
                            </div>
                        );
                    }
                    return (
                        <div key={rIdx} className={`book-kv-row ${prefix ? `${prefix}-kv-row` : ''}`}>
                            {row.label && <div className={`book-kv-label ${prefix ? `${prefix}-kv-label` : ''}`}>{formatText(row.label)}</div>}
                            {row.label && row.value && <div className={`book-kv-separator ${prefix ? `${prefix}-kv-separator` : ''}`}>:</div>}
                            {row.value && <div className={`book-kv-value ${prefix ? `${prefix}-kv-value` : ''}`}>{formatText(row.value)}</div>}
                            {row.text && <div className="book-kv-text">{formatText(row.text)}</div>}
                        </div>
                    );
                })}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 6. Logic & Proof Arguments (Premises + Line + Conclusion)
    if (block.premises && Array.isArray(block.premises)) {
        return (
            <div key={idx} className={`book-argument-block type-${bType} ${customClass}`} style={style}>
                {block.premises.map((p, pIdx) => (
                    <div key={pIdx} className="book-argument-premise">{formatText(p)}</div>
                ))}
                <hr className="book-argument-line" />
                {block.conclusion && <div className="book-argument-conclusion">{formatText(block.conclusion)}</div>}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 6b. Dedicated SPSC 1011 (Physical Fitness) Renderer
    if (prefix === 'spsc' || bType.startsWith('spsc-')) {
        if (bType === 'spsc-chapter-header') {
            return (
                <div key={idx} className={`spsc-chapter-title ${customClass}`} style={style}>
                    {formatText(block.title || block.body || '')}
                </div>
            );
        }
        if (bType === 'spsc-sub-header') {
            const lvl = block.level || 2;
            return (
                <div key={idx} className={`spsc-sub-header level-${lvl} ${customClass}`} style={style}>
                    {formatText(block.body || block.title || '')}
                </div>
            );
        }
        if (bType === 'spsc-prescription') {
            const details = block.details && typeof block.details === 'object' ? Object.entries(block.details) : [];
            return (
                <div key={idx} className={`spsc-prescription-box ${customClass}`} style={style}>
                    {block.title && <div className="spsc-prescription-title">{formatText(block.title)}</div>}
                    {details.map(([k, v], dIdx) => (
                        <div key={dIdx} className="spsc-prescription-row">
                            <strong>{formatText(k)}:</strong> {formatText(v)}
                        </div>
                    ))}
                    {block.body && <div className="spsc-prescription-note">{formatText(block.body)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
        if (bType === 'spsc-activity') {
            const heading = block.label || block.title;
            const isSelfTest = /self-test/i.test(heading || '');
            const variantClass = block.variant ? `spsc-activity-${block.variant}` : '';
            return (
                <div key={idx} className={`${isSelfTest ? 'spsc-selftest-box' : 'spsc-activity-box'} ${variantClass} ${customClass}`} style={style}>
                    {heading && (
                        <div className={isSelfTest ? 'spsc-selftest-title' : 'spsc-activity-header'}>
                            {formatText(heading)}
                        </div>
                    )}
                    <div className={isSelfTest ? 'spsc-selftest-body' : 'spsc-activity-body'}>
                        {block.prompt && <div className="spsc-activity-prompt">{formatText(block.prompt)}</div>}
                        {block.body && <div className="spsc-activity-text">{formatText(block.body)}</div>}
                        {block.table && Array.isArray(block.table.rows) && (
                            <table className="spsc-activity-table">
                                <tbody>
                                    {block.table.rows.map((row, rIdx) => (
                                        <tr key={rIdx}>
                                            {row.map((cell, cIdx) => {
                                                const Tag = rIdx === 0 && block.table.header !== false ? 'th' : 'td';
                                                return <Tag key={cIdx}>{formatText(cell)}</Tag>;
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
        if (bType === 'spsc-formula-box' || bType === 'spsc-callout-box') {
            const baseClass = bType === 'spsc-formula-box' ? 'spsc-formula-box' : 'spsc-callout-box';
            const vClass = block.variant ? `variant-${block.variant}` : '';
            return (
                <div key={idx} className={`${baseClass} ${vClass} ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
        if (bType === 'spsc-mcq') {
            const opts = Array.isArray(block.options) ? block.options : [];
            const colsClass = block.cols === 1 ? 'cols-1' : '';
            return (
                <div key={idx} className={`spsc-mcq-block ${customClass}`} style={style}>
                    {block.question && <div className="spsc-mcq-question">{formatText(block.question)}</div>}
                    {opts.length > 0 && (
                        <div className={`spsc-mcq-grid ${colsClass}`}>
                            {opts.map((opt, oIdx) => (
                                <div key={oIdx} className="spsc-mcq-opt">{formatText(opt)}</div>
                            ))}
                        </div>
                    )}
                </div>
            );
        }
        if (bType === 'spsc-complex-table') {
            const themeClass = block.theme ? `theme-${block.theme}` : '';
            const renderCell = (cell, cIdx, defaultTag) => {
                const isObj = typeof cell === 'object' && cell !== null;
                const Tag = (isObj && cell.isHeader) ? 'th' : defaultTag;
                const cellClass = isObj && cell.isBanner ? 'spsc-banner-cell' : '';
                const cellStyle = isObj ? { textAlign: cell.align || undefined, fontWeight: cell.bold ? 'bold' : undefined } : undefined;
                return (
                    <Tag key={cIdx} colSpan={isObj ? cell.colSpan : undefined} rowSpan={isObj ? cell.rowSpan : undefined} className={cellClass} style={cellStyle}>
                        {formatText(isObj ? (cell.text ?? '') : cell)}
                    </Tag>
                );
            };
            return (
                <div key={idx} className={`spsc-complex-table-wrap ${customClass}`} style={style}>
                    {block.title && <div className="spsc-table-caption">{formatText(block.title)}</div>}
                    <table className={`spsc-complex-table ${themeClass}`}>
                        {Array.isArray(block.headerRows) && block.headerRows.length > 0 && (
                            <thead>
                                {block.headerRows.map((hRow, rIdx) => (
                                    <tr key={rIdx}>{hRow.map((c, cIdx) => renderCell(c, cIdx, 'th'))}</tr>
                                ))}
                            </thead>
                        )}
                        <tbody>
                            {(block.bodyRows || []).map((bRow, rIdx) => (
                                <tr key={rIdx}>{bRow.map((c, cIdx) => renderCell(c, cIdx, 'td'))}</tr>
                            ))}
                        </tbody>
                    </table>
                    {block.note && <div className="spsc-prescription-note">{formatText(block.note)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
        if (bType === 'spsc-cover') {
            return (
                <div key={idx} className={`spsc-cover-page ${customClass}`} style={style}>
                    <div className="spsc-cover-top">
                        {block.agency && <div className="spsc-cover-header">{formatText(block.agency)}</div>}
                        {block.title && <div className="spsc-cover-module-title">{formatText(block.title)}</div>}
                        {block.code && <div className="spsc-cover-code">{formatText(block.code)}</div>}
                    </div>
                    {block.imageUrl && (
                        <div className="spsc-cover-graphic">
                            <DynamicImage src={block.imageUrl} alt={block.title || 'Course Cover'} bookTitle={effectiveBookTitle} style={{ maxWidth: '460px', margin: '10px auto' }} />
                        </div>
                    )}
                    <div className="spsc-cover-meta">
                        <div className="spsc-cover-authors">{formatText(block.authors || '')}</div>
                        <div className="spsc-cover-date">{formatText(block.date || '')}</div>
                    </div>
                </div>
            );
        }
        if (bType === 'spsc-footer') {
            const pageNum = block.val || block.page || '';
            const pageText = pageNum ? `Page ${pageNum}` : '';
            return (
                <div key={idx} className={`spsc-footer ${customClass}`} style={style}>
                    <span className="spsc-footer-label">{formatText(block.label || '')}</span>
                    <span className="spsc-footer-page">{formatText(pageText)}</span>
                </div>
            );
        }
    }


    // 7. Footers
    if (bType.includes('footer')) {
        return (
            <div key={idx} className={`book-footer univ-footer type-${bType} ${prefix ? `${prefix}-footer` : ''} ${customClass}`} style={style}>
                {block.authors && <span className="footer-authors">{formatText(block.authors)}</span>}
                {block.title && <span className="footer-title">{formatText(block.title)}</span>}
                <span className="footer-page">{formatText(block.val || block.page || '')}</span>
            </div>
        );
    }

    // 8. Universal Polymorphic Element (Handles headings, paragraphs, callouts, notes, quotes)
    const mainText = block.body || block.text || block.main || block.question || null;
    const explicitIcon = block.iconUrl || block.icon || null;
    const isHeading = bType === 'header' || bType === 'sub-header' || bType === 'term-header' || bType.includes('head');
    const isRefOrBib = bType === 'reference' || bType.includes('bib');
    const isFootnote = bType === 'footnote';
    const isTerm = bType.includes('term');
    const isCalloutBox = bType.includes('callout') || bType.includes('box') || bType.includes('reflection') || bType.includes('reading') || bType.includes('review') || bType.includes('outcomes') || bType.includes('objective') || bType.includes('activity');
    const isEquation = bType.includes('equation') || bType === 'formula';
    const baseBType = bType.replace(/-box$/, '');

    const enhancedClass = [
        blockClass,
        isRefOrBib ? (prefix ? `${prefix}-reference ${prefix}-bib-item reference-block` : 'reference-block') : '',
        isFootnote ? (prefix ? `${prefix}-footnote` : '') : '',
        isTerm ? (prefix ? `${prefix}-term` : '') : '',
        isEquation ? (prefix ? `${prefix}-equation-box ${prefix}-formula-box` : '') : '',
        isCalloutBox ? (prefix ? `${prefix}-${baseBType}-box` : '') : '',
        bType.includes('brainstorm') ? (prefix ? `${prefix}-brainstorm-box` : '') : '',
        bType.includes('selftest') ? (prefix ? `${prefix}-selftest-box` : '') : '',
        bType.includes('prompt') ? (prefix ? `${prefix}-prompt-bar ${prefix}-prompt-box` : '') : '',
        bType.includes('summary') ? (prefix ? `${prefix}-summary-box summary-block` : 'summary-block') : ''
    ].filter(Boolean).join(' ');

    const titleClass = [
        'book-block-title',
        isHeading ? (prefix ? `${prefix}-sub-header ${prefix}-unit-title` : '') : '',
        isCalloutBox ? (prefix ? `${prefix}-${bType}-title ${prefix}-${baseBType}-title ${prefix}-${baseBType}-header ${prefix}-callout-title ${prefix}-reflection-title ${prefix}-reading-title` : '') : '',
        bType.includes('activity') ? (prefix ? `${prefix}-activity-tag` : '') : '',
        bType.includes('brainstorm') ? (prefix ? `${prefix}-brainstorm-title` : '') : '',
        bType.includes('selftest') ? (prefix ? `${prefix}-selftest-title` : '') : '',
        bType.includes('summary') ? (prefix ? `${prefix}-summary-title ${prefix}-summary-header summary-label` : 'summary-label') : ''
    ].filter(Boolean).join(' ');

    return (
        <div key={idx} className={enhancedClass} style={style}>
            {explicitIcon && (
                <div className={`book-block-icon ${prefix ? `${prefix}-callout-icon` : ''}`}>
                    <DynamicImage src={explicitIcon} alt="" bookTitle={effectiveBookTitle} />
                </div>
            )}
            <div className={`book-block-content ${explicitIcon || isCalloutBox ? (prefix ? `${prefix}-${bType}-content ${prefix}-callout-content` : 'book-block-content') : ''}`}>
                {(block.number || block.label) && (
                    <span className={`book-block-number ${prefix ? `${prefix}-chapter-num ${prefix}-sub-header-num ${prefix}-unit-label` : ''}`}>
                        {formatText(block.number || block.label)}
                    </span>
                )}
                {block.title && (
                    <h3 className={titleClass}>
                        {formatText(block.title)}
                    </h3>
                )}
                {block.sub && <div className={`book-block-sub ${prefix ? `${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>{formatText(block.sub)}</div>}
                {block.subtitle && <div className={`book-block-subtitle ${prefix ? `${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>{formatText(block.subtitle)}</div>}
                {mainText && (
                    <div className={`book-block-body ${isHeading ? (prefix ? `${prefix}-sub-header` : 'book-block-title') : 'univ-p-block'}`}>
                        {formatText(mainText)}
                    </div>
                )}
                {block.contributors && <div className="book-block-contributors">{formatText(block.contributors)}</div>}
                {renderAIExtension(block, actions)}
            </div>
        </div>
    );
};