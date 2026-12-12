/** Reader paper appearance and focus mode preferences. */

        // Apply reading tone and focus mode from local preferences.
        (function () {
            var root = document.documentElement;
            function apply() {
                var tone = localStorage.getItem('sas_reading_theme') || 'paper';
                root.setAttribute('data-reading', tone);
                var rb = document.querySelector('input[name="readingTheme"][value="' + tone + '"]');
                if (rb) rb.checked = true;
                var focus = localStorage.getItem('sas_reader_focus') === 'on';
                root.setAttribute('data-focus', focus ? 'on' : 'off');
            }
            document.addEventListener('DOMContentLoaded', function () {
                apply();
                document.querySelectorAll('input[name="readingTheme"]').forEach(function (r) {
                    r.addEventListener('change', function () {
                        if (r.checked) { localStorage.setItem('sas_reading_theme', r.value); apply(); }
                    });
                });
                var fb = document.getElementById('focusModeBtn');
                var xb = document.getElementById('exitFocusBtn');
                function setFocus(on) {
                    localStorage.setItem('sas_reader_focus', on ? 'on' : 'off');
                    apply();
                }
                if (fb) fb.addEventListener('click', function () { setFocus(true); });
                if (xb) xb.addEventListener('click', function () { setFocus(false); });
                document.addEventListener('keydown', function (e) {
                    if (e.key === 'Escape') setFocus(false);
                });
            });
        })();
