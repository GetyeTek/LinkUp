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

    // 5. Sanitize HTML
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true, svg: true },
        ADD_ATTR: ['style', 'class', 'aria-hidden']
    });
};