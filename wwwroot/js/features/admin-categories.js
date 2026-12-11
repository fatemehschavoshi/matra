/**
 * Requirement: FR-11 — category management.
 * Business Rule: BR-05.
 * Interactions use the shared toast/confirm-modal system (no browser
 * alert/confirm) and are bilingual.
 */
document.addEventListener('DOMContentLoaded', async () => {
    await window.db.init();
    renderCategories();
});

function catTr(key, fallback) {
    return window.i18n ? window.i18n.t(key, fallback) : (fallback || key);
}
function catNum(n) {
    return window.i18n && window.i18n.formatNumber ? window.i18n.formatNumber(n) : String(n);
}
function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function renderCategories() {
    const data = window.db.data;
    const tbody = document.getElementById('categoriesTableBody');
    tbody.innerHTML = '';

    // search filter (spec 6: جستجو در دسته‌ها)
    const searchEl = document.getElementById('categorySearch');
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const cats = q ? data.categories.filter(c => window.sasCategorySearch(c).toLowerCase().includes(q)) : data.categories;

    if (cats.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-secondary">' + esc(catTr('empty.categories', 'دسته‌ای ثبت نشده است.')) + '</td></tr>';
        return;
    }

    cats.forEach(cat => {
        const articleCount = (data.articleCategories || []).filter(ac => ac.categoryId === cat.id).length;
        const badge = cat.isActive
            ? '<span class="badge status-badge-success">' + esc(catTr('filter.active', 'فعال')) + '</span>'
            : '<span class="badge status-badge-neutral">' + esc(catTr('filter.inactive', 'غیرفعال')) + '</span>';
        tbody.innerHTML += `
            <tr>
                <td>${esc(window.sasCategoryLabel(cat))}</td>
                <td>${catNum(articleCount)}</td>
                <td>${badge}</td>
                <td>
                    <button class="btn btn-sm btn-outline-primary" onclick="openCategoryModal(${cat.id})">${esc(catTr('common.edit', 'ویرایش'))}</button>
                    <button class="btn btn-sm btn-outline-${cat.isActive ? 'warning' : 'success'}" onclick="toggleCategory(${cat.id})">${cat.isActive ? esc(catTr('admin.deactivate', 'غیرفعال‌سازی')) : esc(catTr('admin.activate', 'فعال‌سازی'))}</button>
                </td>
            </tr>
        `;
    });
}

function openCategoryModal(categoryId) {
    document.getElementById('categoryId').value = categoryId || '';
    document.getElementById('categoryName').value = '';
    document.getElementById('categoryModalTitle').textContent = categoryId ? catTr('admin.edit_category', 'ویرایش دسته‌بندی') : catTr('admin.new_category', 'دسته‌بندی جدید');

    if (categoryId) {
        const cat = window.db.data.categories.find(c => c.id === parseInt(categoryId));
        if (cat) document.getElementById('categoryName').value = cat.name;
    }
}

function saveCategory() {
    const name = document.getElementById('categoryName').value.trim();
    const id = document.getElementById('categoryId').value;

    if (!name) {
        if (window.sasToast) window.sasToast({ type: 'warning', message: catTr('admin.category_name_required', 'نام دسته‌بندی الزامی است.') });
        return;
    }

    if (id) {
        window.db.updateCategory(id, name);
    } else {
        window.db.createCategory(name);
    }

    bootstrap.Modal.getInstance(document.getElementById('categoryModal')).hide();
    if (window.sasToast) window.sasToast({ type: 'success', message: catTr('toast.saved', 'ذخیره شد') });
    renderCategories();
}

function toggleCategory(categoryId) {
    window.sasConfirm({
        title: catTr('common.confirm', 'تأیید'),
        message: catTr('admin.confirm_toggle_category', 'وضعیت دسته تغییر کند؟'),
        confirmText: catTr('common.confirm', 'تأیید')
    }, function (ok) {
        if (!ok) return;
        window.db.toggleCategoryStatus(categoryId);
        if (window.sasToast) window.sasToast({ type: 'success', message: catTr('toast.saved', 'ذخیره شد') });
        renderCategories();
    });
}

if (window.i18n) window.i18n.onLangChange(renderCategories);

// search box wiring (debounced)
document.addEventListener('DOMContentLoaded', () => {
    let catDebounce = null;
    document.getElementById('categorySearch')?.addEventListener('input', () => {
        clearTimeout(catDebounce);
        catDebounce = setTimeout(renderCategories, 150);
    });
});
