/** Shared inline editor for text, comments and zoom. */
import { makeButton } from './ui.mjs?v=1.4.2';
import { bi } from './state.mjs?v=1.4.2';

export function localEditor({ title, quote = '', value = '', x, y, inline = false, style, save }) {
        document.querySelector('.rc102-editor')?.remove();
        const prior = document.activeElement;
        const d = document.createElement('form');
        d.className = 'rc102-editor' + (inline ? ' rc102-inline' : '');
        d.setAttribute('role', 'dialog');
        d.setAttribute('aria-label', title);
        const h = document.createElement('strong');
        h.textContent = title;
        d.append(h);
        if (quote) {
            const q = document.createElement('blockquote');
            q.textContent = quote.slice(0, 240);
            d.append(q);
        }
        const input = document.createElement('textarea');
        input.className = 'form-control';
        input.rows = inline ? 1 : 3;
        input.maxLength = 1000;
        input.value = value;
        input.dir = 'auto';
        input.setAttribute('aria-label', title);
        if (style) {
            input.style.color = style.color;
            // Keep the editor legible; the saved text uses the actual PDF point size.
            input.style.fontSize = '16px';
        }
        d.append(input);
        const actions = document.createElement('div');
        actions.className = 'rc102-editor-actions';
        const cancel = makeButton(bi('انصراف', 'Cancel'), 'x', () => close());
        const ok = document.createElement('button');
        ok.type = 'submit';
        ok.className = 'btn btn-primary btn-sm';
        ok.textContent = bi('ثبت', 'Save');
        actions.append(cancel, ok);
        d.append(actions);
        if (inline) {
            d.prepend(input);
            h.classList.add('visually-hidden');
            input.style.textAlign = 'left';
        }
        const close = () => { d.remove(); prior?.focus?.({ preventScroll: true }); };
        d.addEventListener('submit', e => { e.preventDefault(); if (input.value.trim() && save(input.value.trim()) !== false)
            close(); });
        d.addEventListener('keydown', e => { if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
        } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            d.requestSubmit();
        } });
        input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(180, input.scrollHeight + 4) + 'px'; });
        document.body.append(d);
        const place = () => { d.style.left = Math.max(8, Math.min(x ?? innerWidth / 2 - d.offsetWidth / 2, innerWidth - d.offsetWidth - 8)) + 'px'; d.style.top = Math.max(8, Math.min(y ?? innerHeight / 2 - d.offsetHeight / 2, innerHeight - d.offsetHeight - 8)) + 'px'; };
        place();
        input.focus({ preventScroll: true });
        return d;
    }
