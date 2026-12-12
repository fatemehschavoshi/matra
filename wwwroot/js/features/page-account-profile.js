// FR-03 — wire the form to MockDataService.updateProfile()
        document.addEventListener('DOMContentLoaded', async () => {
            if (!window.db) return;
            await window.db.init();
            var user = window.db.getCurrentUser();
            if (!user) {
                if (window.sasToast) window.sasToast({ type: 'warning', message: (window.i18n ? window.i18n.t('auth.login_failed') : 'Not logged in') });
                return;
            }

            // Populate read-only summary card
            var nameEl   = document.getElementById('profileName');
            var emailEl  = document.getElementById('profileEmail');
            var avatarEl = document.getElementById('profileAvatar');
            var createdEl = document.getElementById('profileCreated');
            var rolesEl  = document.getElementById('profileRoles');

            var t = window.i18n ? window.i18n.t.bind(window.i18n) : function (k, fb) { return fb || k; };
            if (nameEl)    nameEl.textContent   = user.displayName || user.email || t('role.Student');
            if (emailEl)   emailEl.textContent  = user.email || '—';
            if (createdEl) createdEl.textContent = user.createdAt ? ((window.i18n && window.i18n.formatDate) ? window.i18n.formatDate(user.createdAt) : new Date(user.createdAt).toLocaleDateString()) : '—';
            if (rolesEl) {
                rolesEl.innerHTML = '';
                (user.roles || []).forEach(function (r) {
                    var span = document.createElement('span');
                    span.className = 'badge status-badge-primary';
                    span.textContent = t('role.' + r, r);
                    rolesEl.appendChild(span);
                });
            }

            // Populate form
            var dnInput = document.getElementById('displayNameInput');
            var emailInput = document.getElementById('emailInput');
            if (dnInput) dnInput.value = user.displayName || '';
            if (emailInput) emailInput.value = user.email || '';

            // FR-03: persist display name through the existing mock Razor handler.
            // This avoids reverting it from an old Session value after navigation.
            // Password form posts to the real handler (asp-page-handler=
            // "Password"); after the postback the page re-renders with the
            // server result in Model.ErrorMessage / Model.SuccessMessage.
            var pwForm = document.getElementById('passwordForm');
            if (pwForm) {
                pwForm.addEventListener('submit', function () {
                    // native submit — keep inputs so failed posts repopulate
                });
            }
        });
