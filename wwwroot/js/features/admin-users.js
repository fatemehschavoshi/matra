/**
 * Requirement: FR-04, FR-05
 * Business Rules: BR-40, BR-41
 * Interactions use the shared toast/confirm-modal system (no browser
 * alert/confirm) and are fully bilingual.
 */
document.addEventListener('DOMContentLoaded', async () => {
    await window.db.init();
    renderUsers();
});

const AU_PAGE_SIZE = 10;
const auState = { page: 1 };

function auTr(key, fallback) {
    return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
}
function auFn(n) { return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n); }
function auFd(d) { return window.i18n && window.i18n.formatDate ? window.i18n.formatDate(d) : new Date(d).toLocaleDateString(); }
function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function renderUsers() {
    const data = window.db.data;
    const search = (document.getElementById('searchUser').value || '').toLowerCase();
    const roleFilter = document.getElementById('roleFilter').value;
    const statusFilter = document.getElementById('statusFilter').value;

    let users = data.users.filter(u => {
        const matchSearch = (u.displayName || '').toLowerCase().includes(search) || (u.email || '').toLowerCase().includes(search);
        const matchRole = roleFilter === 'all' || (u.roles || []).includes(roleFilter);
        const matchStatus = statusFilter === 'all' ||
            (statusFilter === 'active' && u.isActive) ||
            (statusFilter === 'inactive' && !u.isActive);
        return matchSearch && matchRole && matchStatus;
    });

    // newest first (registration date column per spec 5.2)
    users.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    // pagination (10 per page)
    const totalPages = Math.max(1, Math.ceil(users.length / AU_PAGE_SIZE));
    if (auState.page > totalPages) auState.page = totalPages;
    const pageUsers = users.slice((auState.page - 1) * AU_PAGE_SIZE, auState.page * AU_PAGE_SIZE);

    const tbody = document.getElementById('usersTableBody');
    tbody.innerHTML = '';

    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-secondary">' + esc(auTr('empty.users', 'کاربری یافت نشد.')) + '</td></tr>';
        auRenderPagination(1);
        return;
    }

    const activeAdmins = data.users.filter(u => (u.roles || []).includes('Administrator') && u.isActive).length;

    pageUsers.forEach(user => {
        const roleNames = (user.roles || []).map(function (r) { return auTr('role.' + r, r); }).join(' + ');
        const statusBadge = user.isActive ?
            '<span class="badge status-badge-success">' + esc(auTr('filter.active', 'فعال')) + '</span>' :
            '<span class="badge status-badge-neutral">' + esc(auTr('filter.inactive', 'غیرفعال')) + '</span>';

        const isAdmin = (user.roles || []).includes('Administrator');
        const canDeactivate = !(isAdmin && user.isActive && activeAdmins <= 1);

        const toggleBtn = canDeactivate ?
            `<button class="btn btn-sm btn-outline-${user.isActive ? 'warning' : 'success'}" onclick="toggleUserStatus('${user.id}')">${user.isActive ? esc(auTr('admin.deactivate', 'غیرفعال‌سازی')) : esc(auTr('admin.activate', 'فعال‌سازی'))}</button>` :
            '<small class="text-muted">' + esc(auTr('admin.last_admin', 'آخرین مدیر')) + '</small>';

        const supervisorBtn = (user.roles || []).includes('Student') && !(user.roles || []).includes('Administrator') ?
            `<button class="btn btn-sm btn-outline-primary ms-1" onclick="toggleSupervisor('${user.id}')">${(user.roles || []).includes('Supervisor') ? esc(auTr('admin.revoke_supervisor', 'لغو نقش استاد')) : esc(auTr('admin.grant_supervisor', 'اختصاص نقش استاد'))}</button>` :
            '';

        tbody.innerHTML += `
            <tr>
                <td>${window.sasAvatarMarkup?.(user.id)||''}${esc(user.displayName)}</td>
                <td dir="ltr">${esc(user.email)}</td>
                <td>${esc(roleNames)}</td>
                <td>${statusBadge}</td>
                <td class="small text-secondary">${user.createdAt ? auFd(user.createdAt) : '—'}</td>
                <td>${toggleBtn} ${supervisorBtn}</td>
            </tr>
        `;
    });

    auRenderPagination(totalPages);
}

function auRenderPagination(totalPages) {
    const holder = document.getElementById('usersPagination');
    if (!holder) return;
    if (totalPages <= 1) { holder.innerHTML = ''; holder.style.display = 'none'; return; }
    holder.style.display = '';
    let html = '';
    html += `<li class="page-item ${auState.page <= 1 ? 'disabled' : ''}"><a class="page-link" href="#">&laquo;</a></li>`;
    for (let i = 1; i <= totalPages; i++) {
        html += `<li class="page-item ${i === auState.page ? 'active' : ''}"><a class="page-link" href="#" data-page="${i}">${auFn(i)}</a></li>`;
    }
    html += `<li class="page-item ${auState.page >= totalPages ? 'disabled' : ''}"><a class="page-link" href="#">&raquo;</a></li>`;
    holder.innerHTML = html;
    holder.querySelectorAll('.page-item:not(.disabled) a').forEach((a) => {
        a.addEventListener('click', (e) => {
            e.preventDefault();
            // BUGFIX: the page number link used to be parsed back from the
            // rendered text (parseInt(a.textContent)) — but auFn() renders
            // PERSIAN digits (۲), and parseInt('۲') is NaN, so clicking a page
            // number set page=NaN and the table went blank. The page number
            // now travels in a data-page attribute instead.
            const pageAttr = parseInt(a.getAttribute('data-page'), 10);
            if (!isNaN(pageAttr)) auState.page = pageAttr;
            else if (a.parentElement === holder.firstElementChild) auState.page--;
            else if (a.parentElement === holder.lastElementChild) auState.page++;
            if (auState.page < 1) auState.page = 1;
            if (auState.page > totalPages) auState.page = totalPages;
            renderUsers();
        });
    });
}

let accountBusy=false;
async function updateDemoAccount(userId,operation) {
    if(accountBusy) return false;
    accountBusy=true;
    try {
        const token=document.querySelector('#demoAdminToken input[name="__RequestVerificationToken"]').value;
        const res=await fetch('/admin/users?handler=State',{method:'POST',headers:{'Content-Type':'application/json','RequestVerificationToken':token},body:JSON.stringify({userId,operation})});
        if(!res.ok) return false;
        const updated=await res.json(), user=window.db.data.users.find(u=>u.id===userId);
        if(user.roles.includes('Supervisor') && !updated.roles.includes('Supervisor')) window.db.data.studyReviewGrants.forEach(g=>{if(g.supervisorUserId===userId&&!g.revokedAt) g.revokedAt=new Date().toISOString();});
        Object.assign(user,updated); window.db.save(); return true;
    } catch(e) {console.error(e);return false;} finally {accountBusy=false;}
}
function toggleUserStatus(userId) {
    const user = window.db.data.users.find(u => u.id === userId);
    if (!user) return;

    if (user.roles.includes('Administrator') && user.isActive) {
        const activeAdmins = window.db.data.users.filter(u => u.roles.includes('Administrator') && u.isActive).length;
        if (activeAdmins <= 1) {
            if (window.sasToast) window.sasToast({ type: 'warning', message: auTr('admin.last_admin_protected', 'غیرفعال‌سازی آخرین مدیر فعال مجاز نیست.') });
            return;
        }
    }

    const verb = user.isActive ? auTr('admin.deactivate', 'غیرفعال‌سازی') : auTr('admin.activate', 'فعال‌سازی');
    window.sasConfirm({
        title: auTr('common.confirm', 'تأیید'),
        message: auTr('admin.confirm_toggle', 'آیا از این عملیات مطمئن هستید؟') + ' — ' + verb + ' ' + user.displayName,
        confirmText: auTr('common.confirm', 'تأیید'),
        danger: !user.isActive ? false : true
    }, async function (ok) {
        if (!ok) return;
        const done = await updateDemoAccount(userId,'status');
        if (!done) {
            if (window.sasToast) window.sasToast({ type: 'danger', message: auTr('error.generic', 'خطا') });
            return;
        }
        if (window.sasToast) window.sasToast({ type: 'success', message: auTr('toast.saved', 'ذخیره شد') });
        renderUsers();
    });
}

function toggleSupervisor(userId) {
    const user = window.db.data.users.find(u => u.id === userId);
    if (!user) return;
    window.sasConfirm({
        title: auTr('admin.supervisor_role', 'نقش استاد'),
        message: auTr('admin.confirm_supervisor', 'تغییر نقش استاد برای این کاربر؟') + ' — ' + user.displayName,
        confirmText: auTr('common.confirm', 'تأیید')
    }, async function (ok) {
        if (!ok) return;
        if(!await updateDemoAccount(userId,'supervisor')) {window.sasToast?.({type:'danger',message:auTr('error.generic','خطا')});return;}
        if (window.sasToast) window.sasToast({ type: 'success', message: auTr('toast.saved', 'ذخیره شد') });
        renderUsers();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('searchUser')?.addEventListener('input', () => { auState.page = 1; renderUsers(); });
    document.getElementById('roleFilter')?.addEventListener('change', () => { auState.page = 1; renderUsers(); });
    document.getElementById('statusFilter')?.addEventListener('change', () => { auState.page = 1; renderUsers(); });
});

if (window.i18n) window.i18n.onLangChange(renderUsers);
