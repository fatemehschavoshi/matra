/* FR-36 / BR-31: normalized text geometry, shared by rendering and export. */
(function(global){
"use strict";
    function measureTextMark(text, style, rect, width, height) {
        const font = style.width * width * 2;
        const g = document.createElement('canvas').getContext('2d');
        g.font = font + 'px Arial, sans-serif';
        const limit = Math.max(1, rect.width * width - 1);
        const lines = [];
        const segments = value => typeof Intl.Segmenter === 'function'
            ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), p => p.segment)
            : Array.from(value);
        for (const paragraph of text.split('\n')) {
            let line = '';
            for (const token of paragraph.match(/\S+\s*|\s+/gu) || []) {
                if (line && g.measureText(line + token).width > limit) { lines.push(line.trimEnd()); line = ''; }
                if (g.measureText(token).width <= limit) { line += token; continue; }
                for (const ch of segments(token)) {
                    if (line && g.measureText(line + ch).width > limit) { lines.push(line); line = ''; }
                    line += ch;
                }
            }
            lines.push(line.trimEnd());
        }
        return { font, lines, height: (lines.length * font * 1.35 + 1) / height,
            naturalWidth: (Math.max(...text.split('\n').map(line => g.measureText(line).width), 0) + 2) / width };
    }
    function textGeometry(style, rect, width, height) {
        const r = { ...rect, width: Math.min(1 - rect.x, Math.max(.001, rect.width)) };
        const layout = measureTextMark(style.text, style, r, width, height);
        if (layout.height > 1) return null;
        r.height = Math.max(.001, layout.height);
        r.y = Math.min(r.y, 1 - r.height);
        return r;
    }

    global.matraTextLayout = Object.freeze({measureTextMark,textGeometry});
})(window);
