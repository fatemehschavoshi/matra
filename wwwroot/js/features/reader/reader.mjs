/** Reader entry point: initialize once and bind lifecycle. */
import { readerState } from './state.mjs?v=1.4.2';
import { boot, fail, setControls } from './document-loader.mjs?v=1.4.2';
import { bindSelectionTools } from './selection.mjs?v=1.4.2';

if (!window.__pdfReaderBooted) {
    window.__pdfReaderBooted = true;
    document.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !e.target?.closest?.('input,textarea,select,[contenteditable],dialog') && !readerState.readyForActions)
                e.preventDefault();
        }, true);

    setControls(false);

    if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { boot().catch(e => { fail("boot", e); }); bindSelectionTools(); });
        }
        else {
            boot().catch(e => { fail("boot", e); });
            bindSelectionTools();
        }
}
