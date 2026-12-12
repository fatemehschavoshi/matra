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
    if (!tbody) return;
    tbody.innerHTML = '';
    const existing = new Set(data.articles.filter(a => !a.isDeleted).map(a=>a.id));

    // search filter (spec 6: جستجو در دسته‌ها)
    const searchEl = document.getElementById('categorySearch');
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const cats = q ? data.categories.filter(c => window.sasCategorySearch(c).toLowerCase().includes(q)) : data.categories;

    if (cats.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-secondary">' + esc(catTr('empty.categories', 'دسته‌ای ثبت نشده است.')) + '</td></tr>';
        return;
    }

    cats.forEach(cat => {
        const articleCount = (data.articleCategories || []).filter(ac => ac.categoryId === cat.id && existing.has(ac.articleId)).length;
        const badge = cat.isActive
            ? '<span class="badge status-badge-success">' + esc(catTr('filter.active', 'فعال')) + '</span>'
            : '<span class="badge status-badge-neutral">' + esc(catTr('filter.inactive', 'غیرفعال')) + '</span>';
        tbody.innerHTML += `
            <tr>
                <td>${esc(window.sasCategoryLabel(cat))}</td>
                <td>${catNum(articleCount)}</td>
                <td>${badge}</td>
                <td><div class="category-actions d-flex flex-wrap gap-2">
                    <button class="btn btn-sm btn-outline-primary" onclick="openCategoryModal(${cat.id})">${esc(catTr('common.edit', 'ویرایش'))}</button>
                    <button class="btn btn-sm btn-outline-${cat.isActive ? 'warning' : 'success'}" onclick="toggleCategory(${cat.id})">${cat.isActive ? esc(catTr('admin.deactivate', 'غیرفعال‌سازی')) : esc(catTr('admin.activate', 'فعال‌سازی'))}</button>
                </div></td>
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
        if (!cat) return;
        document.getElementById('categoryName').value = cat.name;
    }
    const modal = document.getElementById('categoryModal');
    bootstrap.Modal.getOrCreateInstance(modal).show();
}

function saveCategory() {
    const name = document.getElementById('categoryName').value.trim();
    const id = document.getElementById('categoryId').value;

    if (!name) {
        if (window.sasToast) window.sasToast({ type: 'warning', message: catTr('admin.category_name_required', 'نام دسته‌بندی الزامی است.') });
        return;
    }

    const result = () => id ? window.db.updateCategory(id, name) : window.db.createCategory(name);
    if (!categoryMutation(result)) return;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('categoryModal')).hide();

    renderCategories();
}

function toggleCategory(categoryId) {
    window.sasConfirm({
        title: catTr('common.confirm', 'تأیید'),
        message: catTr('admin.confirm_toggle_category', 'وضعیت دسته تغییر کند؟'),
        confirmText: catTr('common.confirm', 'تأیید')
    }, function (ok) {
        if (!ok) return;
        if (categoryMutation(() => window.db.toggleCategoryStatus(categoryId))) renderCategories();
    });
}

function categoryMutation(operation) {
    const message = (fa,en) => window.i18n?.getLang() === 'en' ? en : fa;
    try {
        if (!operation()) {
            window.sasToast?.({type:'warning',message:message('نام نامعتبر یا تکراری است، یا دسترسی ندارید.','Invalid or duplicate name, or permission denied.')});
            return false;
        }
        window.sasToast?.({type:'success',message:catTr('toast.saved','ذخیره شد')});
        return true;
    } catch (error) {
        window.sasToast?.({type:'danger',message:message('ذخیره نشد. اطلاعات را دوباره بارگذاری کنید.','Not saved. Reload the data and try again.')});
        renderCategories();
        return false;
    }
}
if (window.i18n) window.i18n.onLangChange(() => { if(window.db?.data) renderCategories(); });

// search box wiring (debounced)
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('categoryName')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveCategory();}});
    let catDebounce = null;
    document.getElementById('categorySearch')?.addEventListener('input', () => {
        clearTimeout(catDebounce);
        catDebounce = setTimeout(renderCategories, 150);
    });
});
