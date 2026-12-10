import React from 'react';

const BADGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#1b2a6b"/><g fill="none" stroke="#eef2f7" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"><path d="M 45,25 Q 48,31 51,37 L 55,42 Q 56.5,44.5 52.5,45.5 L 50,46.5 Q 52.5,48.5 50.5,51 L 48.5,52.5 Q 51.5,54.5 49,57 Q 48,63 40,63.5 L 28,63.5"/><path d="M 60,40 A 13,13 0 0 1 60,56"/><path d="M 67.5,33 A 22,22 0 0 1 67.5,63"/></g></svg>`;
const BADGE_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(BADGE_SVG)}`;

const MironVoiceIcon = ({
    size,
    variant = 'badge',
    className = '',
    style = {},
    title = 'Miron Audio'
}) => {
    const isGlyph = variant === 'glyph';
    const dim = size || '100%';
    const sizingStyle = size
        ? { width: size, height: size, minWidth: size, minHeight: size, display: 'block', flexShrink: 0, ...style }
        : { width: '100%', height: '100%', display: 'block', flexShrink: 0, ...style };

    if (!isGlyph) {
        return (
            <img
                src={BADGE_DATA_URI}
                alt={title}
                draggable={false}
                className={className}
                style={{ borderRadius: '50%', objectFit: 'contain', ...sizingStyle }}
            />
        );
    }

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={dim}
            height={dim}
            viewBox="0 0 100 100"
            className={className}
            style={sizingStyle}
            aria-label={title}
            role="img"
        >
            <g
                fill="none"
                stroke="currentColor"
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M 45,25 Q 48,31 51,37 L 55,42 Q 56.5,44.5 52.5,45.5 L 50,46.5 Q 52.5,48.5 50.5,51 L 48.5,52.5 Q 51.5,54.5 49,57 Q 48,63 40,63.5 L 28,63.5" />
                <path d="M 60,40 A 13,13 0 0 1 60,56" />
                <path d="M 67.5,33 A 22,22 0 0 1 67.5,63" />
            </g>
        </svg>
    );
};

export default MironVoiceIcon;