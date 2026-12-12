/** Shared reader localization, safe text and accessible controls. */


export function makeButton(label, icon, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm btn-outline-secondary'; b.title = label; b.setAttribute('aria-label', label); const i = document.createElement('i'); i.className = 'bi bi-' + icon; i.setAttribute('aria-hidden', 'true'); b.append(i); const t = document.createElement('span'); t.textContent = label; b.append(t); b.onclick = fn; return b; }

export function makeGroup(cls, ...items) { const g = document.createElement('div'); g.className = 'rc5-tool-group' + (cls ? ' ' + cls : ''); for (const item of items) {
        if (item)
            g.append(item);
    } return g; }

export function swatch(c, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'rc4-swatch'; b.style.background = c; b.title = c; b.setAttribute('aria-label', c); b.onclick = fn; return b; }

export function tr(k, fb) { return window.i18n ? window.i18n.t(k, fb) : (fb || k); }

export function fn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }

export function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

export function toast(type, msg) { if (window.sasToast)
        window.sasToast({ type: type, message: msg }); }
