import React from 'react';

const MironVoiceIcon = ({
    size,
    variant = 'badge',
    className = '',
    style = {},
    title = 'Miron Studio'
}) => {
    const isGlyph = variant === 'glyph';
    const dim = size || '100%';
    const sizingStyle = size
        ? { width: size, height: size, minWidth: size, minHeight: size, flexShrink: 0, ...style }
        : { width: '100%', height: '100%', flexShrink: 0, ...style };

    if (!isGlyph) {
        return (
            <span
                className={className}
                aria-label={title}
                role="img"
                style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.16)',
                    overflow: 'hidden',
                    ...sizingStyle
                }}
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="82%"
                    height="82%"
                    viewBox="0 0 100 100"
                    style={{ display: 'block', pointerEvents: 'none' }}
                >
                    <g
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="6.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d="M 43,21 Q 47,29 51,36 L 56,42 Q 58,45 53,46.5 L 50,47.5 Q 53,50 50.5,53 L 48,55 Q 51.5,57.5 49,60.5 Q 47.5,68 38,68.5 L 24,68.5" />
                        <path d="M 62,38 A 15,15 0 0 1 62,58" />
                        <path d="M 71,30 A 25,25 0 0 1 71,66" />
                    </g>
                </svg>
            </span>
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