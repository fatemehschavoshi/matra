// FR-01 — interactive validation mirroring the server rules (spec §5.5)
        (function () {
            var form = document.querySelector('.auth-form-side form');
            if (!form) return;
            var err = document.getElementById('regClientError');
            var submitBtn = document.getElementById('regSubmitBtn');
            const en=window.i18n?.getLang()==='en';document.getElementById('regEnglishLabel').textContent=en?'Full name (English)':'نام و نام خانوادگی انگلیسی';document.getElementById('regPersianLabel').textContent=en?'Persian name (optional, this browser)':'نام فارسی (اختیاری، همین مرورگر)';
            var submitting = false; // prevent duplicate submissions (spec §5.4)

            form.addEventListener('submit', function (e) {
                err.style.display = 'none';
                var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };
                var name = document.getElementById('regName').value.trim();
                var email = document.getElementById('regEmail').value.trim();
                var pass = document.getElementById('regPassword').value;
                var conf = document.getElementById('regConfirm').value;

                function fail(msg) { e.preventDefault(); err.textContent = msg; err.style.display = ''; }

                if (!name || !email || !pass) return fail(t('auth.err_required', 'همه فیلدها الزامی هستند.'));
                if (!/^[A-Za-z][A-Za-z .'-]{0,99}$/.test(name)) return fail(en?'Enter your name using English letters.':'نام انگلیسی را با حروف لاتین وارد کنید.');
                if (pass.length < 8) return fail(t('auth.err_password', 'گذرواژه باید حداقل ۸ کاراکتر باشد.'));
                if (pass !== conf) return fail(t('auth.err_confirm', 'تکرار گذرواژه با گذرواژه یکسان نیست.'));
                if (submitting) return fail(t('auth.err_submitting', 'در حال ارسال؛ لطفاً صبر کنید.'));
                const alias=document.getElementById('regPersianName').value.trim();try{sessionStorage.setItem('matra_pending_name',JSON.stringify({email:email.toLowerCase(),alias}));}catch{}
                submitting = true;
                submitBtn.disabled = true;
            });
        })();
