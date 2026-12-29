import { marked } from 'https://esm.sh/marked';
import katex from 'https://esm.sh/katex@0.16.11';
import DOMPurify from 'dompurify';

export const renderMironMarkdown = (content) => {
    if (!content) return "";
    const mathMap = new Map();
    let counter = 0;

    // 1. Extract and render Display Equations ($$...$$ and \[...\])
    let processed = String(content).replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (match, p1, p2) => {
        const math = p1 || p2;
        const key = `@@@MATH_DISP_${counter++}@@@`;
        try {
            const html = katex.renderToString(math.trim(), { displayMode: true, throwOnError: false, strict: false });
            mathMap.set(key, html);
            return key;
        } catch (e) {
            return match;
        }
    });

    // 2. Extract and render Inline Math ($...$ and \(...\))
    processed = processed.replace(/(?<!\\)\$([^\$\n]+?)(?<!\\)\$|\\\(([\s\S]+?)\\\)/g, (match, p1, p2) => {
        const math = p1 || p2;
        const key = `@@@MATH_INL_${counter++}@@@`;
        try {
            const html = katex.renderToString(math.trim(), { displayMode: false, throwOnError: false, strict: false });
            mathMap.set(key, html);
            return key;
        } catch (e) {
            return match;
        }
    });

    // 3. Convert Markdown to HTML
    let html = marked.parse(processed);

    // 4. Inject rendered KaTeX HTML equations back
    mathMap.forEach((katexHtml, key) => {
        html = html.split(key).join(katexHtml);
    });

    // 4.5 Upgrade pure Markdown patterns into rich UI elements (Callout cards, Tap-to-Reveal, Step badges)
    if (typeof document !== 'undefined') {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = html;

        wrapper.querySelectorAll('blockquote').forEach((bq) => {
            const firstStrong = bq.querySelector('p:first-child > strong:first-child');
            if (!firstStrong) return;
            const rawLabel = (firstStrong.textContent || '').trim();
            const cleanLabel = rawLabel.replace(/[:\-–—]+$/, '').trim();
            const lower = cleanLabel.toLowerCase();

            if (/^(reveal answer|check answer|show answer|answer|tap to reveal|መልስ|መልሱን እይ)/i.test(lower)) {
                const details = document.createElement('details');
                details.className = 'miron-reveal';
                const summary = document.createElement('summary');
                summary.innerHTML = `<i class="fa-solid fa-eye"></i><span>${cleanLabel || 'Tap to reveal answer'}</span>`;
                const body = document.createElement('div');
                body.className = 'miron-reveal-body';
                firstStrong.remove();
                const firstP = bq.querySelector('p:first-child');
                if (firstP) firstP.innerHTML = firstP.innerHTML.replace(/^[\s:–—-]+/, '');
                while (bq.firstChild) body.appendChild(bq.firstChild);
                details.appendChild(summary);
                details.appendChild(body);
                bq.replaceWith(details);
                return;
            }

            let tone = null;
            let icon = 'fa-sparkles';
            if (/^(exam tip|pro tip|tip|study tip|የፈተና ነጥብ|ጠቃሚ ምክር)/i.test(lower)) {
                tone = 'is-gold';
                icon = 'fa-lightbulb';
            } else if (/^(warning|common trap|exam trap|trap|caution|watch out|mistake|ጥንቃቄ|ስህተት)/i.test(lower)) {
                tone = 'is-warn';
                icon = 'fa-triangle-exclamation';
            } else if (/^(key rule|key formula|core law|rule|formula|definition|ዋና ህግ|ቀመር)/i.test(lower)) {
                tone = 'is-teal';
                icon = 'fa-bolt';
            } else if (/^(example|worked example|real-life example|ምሳሌ)/i.test(lower)) {
                tone = 'is-example';
                icon = 'fa-flask';
            }

            if (tone) {
                bq.classList.add('miron-callout', tone);
                const badge = document.createElement('div');
                badge.className = 'miron-callout-header';
                badge.innerHTML = `<i class="fa-solid ${icon}"></i><span>${cleanLabel}</span>`;
                firstStrong.remove();
                const firstP = bq.querySelector('p:first-child');
                if (firstP) {
                    firstP.innerHTML = firstP.innerHTML.replace(/^[\s:–—-]+/, '');
                    if (!firstP.textContent?.trim() && !firstP.querySelector('*')) firstP.remove();
                }
                bq.insertBefore(badge, bq.firstChild);
            }
        });

        wrapper.querySelectorAll('h3, h4').forEach((h) => {
            const txt = (h.textContent || '').trim();
            if (/^(?:step|part|ደረጃ)\s*\d+\b/i.test(txt)) {
                h.classList.add('miron-step-heading');
            }
        });

        wrapper.querySelectorAll('ul').forEach((ul) => {
            if (ul.querySelector('input[type="checkbox"]')) {
                ul.classList.add('miron-checklist');
            }
        });

        html = wrapper.innerHTML;
    }

    // 5. Sanitize HTML
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true, svg: true },
        ADD_TAGS: ['details', 'summary'],
        ADD_ATTR: ['style', 'class', 'aria-hidden', 'open', 'type', 'checked', 'disabled']
    });
};