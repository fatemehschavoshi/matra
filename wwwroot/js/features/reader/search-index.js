/* FR-35: normalize Persian and Latin text with reversible offsets. */
(function(global){
"use strict";
    function searchIndex(parts) {
        let text = '', map = [];
        const append = (ch, part, start, end) => {
            if (/\s/.test(ch)) {
                if (!text || text.endsWith(' '))
                    return;
                ch = ' ';
            }
            text += ch;
            for (let i = 0; i < ch.length; i++)
                map.push({ part, start, end });
        };
        parts.forEach((value, part) => {
            if (part)
                append(' ', -1, 0, 0);
            let start = 0;
            for (const raw of String(value ?? '')) {
                let ch = raw.replace(/[\u200c\u200f\u200e\u202a-\u202e\ufeff]/g, ' ').replace(/\u064a/g, '\u06cc').replace(/\u0643/g, '\u06a9').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x6f0)).replace(/\u0640/g, '').toLowerCase();
                if (ch)
                    append(ch, part, start, start + raw.length);
                start += raw.length;
            }
        });
        if (text.endsWith(' ')) {
            text = text.slice(0, -1);
            map.pop();
        }
        return { text, map };
    }
    function normalizeText(s) { return searchIndex([s]).text; }

 global.matraSearchIndex=Object.freeze({searchIndex,normalizeText});
})(window);
