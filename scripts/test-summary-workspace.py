"""Chromium component test using actual Razor markup and client scripts (not Razor HTTP)."""
import json,re,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]; www=root/'wwwroot'
src=(root/'Pages/Researcher/Studies/Details.cshtml').read_text()
confirm=re.sub(r'@\*.*?\*@','',(root/'Pages/Shared/Partials/_ConfirmationModal.cshtml').read_text(),flags=re.S)
assets=['lib/bootstrap/js/bootstrap.bundle.min.js','js/core/translations.js','js/core/i18n.js','js/core/routes.js','js/core/mock-data-service.js','js/core/url-tabs.js']
seed=(www/'data/dataset.json').read_text()
def fixture(id, snapshot=None, draft=None, review=False):
    source=(root/'Pages/Supervisor/Reviews/Details.cshtml').read_text() if review else src
    body=source[source.index('<div class="container-fluid'):source.index('@section Styles')]
    style=re.search(r'<style>(.*?)</style>',source,re.S).group(1)
    html = '<!doctype html><html lang="en" data-theme="classic" data-bs-theme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="/lib/bootstrap/css/bootstrap.min.css"><link rel="stylesheet" href="/css/site.bundle.css"><style>'+style+'</style></head><body>'+body+''.join(f'<script src="/{a}"></script>' for a in assets)+f'<script>sessionStorage.setItem("sas_current_user","u-02");window.currentStudyId={id};window.sasToast=(x)=>{{window.lastToast=x}};window.sasLanguageState={{sensitivePending:()=>true}};</script>'+confirm+'<script src="/js/features/study-workspace.js"></script></body></html>'
    if review:
        inline=re.search(r'@section Scripts\s*\{\s*<script>(.*?)</script>',source,re.S).group(1).replace('@Model.GrantId',str(id))
        html=html.replace('setItem("sas_current_user","u-02")','setItem("sas_current_user","u-04")').replace('<script src="/js/features/study-workspace.js"></script>','<script>'+inline+'</script>')
    boot="<script>function mem(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};Object.defineProperty(window,'localStorage',{value:mem()});Object.defineProperty(window,'sessionStorage',{value:mem()});history.replaceState=()=>{};const SEED="+seed+";window.fetch=async u=>new Response(JSON.stringify(String(u).includes('registered-users')?[]:String(u).includes('seed-file-ids')?SEED.storedFiles.map(f=>f.id):SEED),{status:200});"+("localStorage.setItem('sas_mock_data_v5',"+json.dumps(snapshot)+");" if snapshot else '')+("sessionStorage.setItem('matra_summary_draft_u-02_"+str(id)+"',"+json.dumps(draft)+");" if draft else '')+"</script>"
    html=html.replace('<head>','<head>'+boot,1)
    html=re.sub(r'<script src="/([^"]+)"></script>',lambda m:'<script>'+(www/m[1]).read_text().replace('</script>','<\\/script>')+'</script>',html)
    html=re.sub(r'<link rel="stylesheet" href="/([^"]+)">',lambda m:'<style>'+(www/m[1]).read_text()+'</style>',html)
    return html
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1280,'height':900});errors=[]
    def open_page(id=202,snapshot=None,draft=None):
        p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(fixture(id,snapshot,draft),wait_until='domcontentloaded');p.wait_for_function('window.db?._ready && document.getElementById("saveSummaryBtn").disabled',timeout=5000);return p
    def snapshot(p): return p.evaluate('localStorage.getItem(db.storageKey)')
    def sync(a,b): b.evaluate('(v)=>localStorage.setItem(db.storageKey,v)',snapshot(a))
    a=open_page();b=open_page();assert not a.locator('#conflictNotice').is_visible();assert not a.locator('#unsavedWarning').is_visible();original=a.locator('#summaryContent').input_value();version=int(a.locator('#currentVersion').inner_text())
    a.locator('#summaryContent').fill(original+'\nAdditional findings.');assert a.locator('#unsavedWarning').is_visible();a.locator('#saveSummaryBtn').click();assert int(a.locator('#currentVersion').inner_text())==version+1;assert not a.locator('#conflictNotice').is_visible();assert a.locator('#saveSummaryBtn').is_disabled();print('PASS normal save and version increment',flush=True)
    sync(a,b);b.locator('#summaryContent').fill('Stale draft must not overwrite');b.locator('#saveSummaryBtn').click();assert b.locator('#conflictNotice').is_visible();assert b.locator('#summaryContent').input_value()=='Stale draft must not overwrite';b.locator('#conflictReloadBtn').click();b.locator('#sasConfirmCancel').click();assert b.locator('#conflictNotice').is_visible();b.locator('#conflictReloadBtn').click();b.locator('#sasConfirmOk').click();assert not b.locator('#conflictNotice').is_visible();assert b.locator('#summaryContent').input_value()==original+'\nAdditional findings.';print('PASS two-tab conflict and safe reload',flush=True)
    b.locator('#summaryContent').fill('Unsaved text');b.locator('#cancelSummaryBtn').click();b.locator('#sasConfirmOk').click();assert b.locator('#summaryContent').input_value()==original+'\nAdditional findings.';assert b.locator('#saveSummaryBtn').is_disabled();print('PASS discard restores saved text',flush=True)
    c=open_page(203);d=open_page(203);c.locator('#summaryContent').fill('First saved summary');c.locator('#saveSummaryBtn').click();assert c.locator('#currentVersion').inner_text()=='1';sync(c,d);d.locator('#summaryContent').fill('Second tab first version');d.locator('#saveSummaryBtn').click();assert d.locator('#conflictNotice').is_visible();print('PASS concurrent first version',flush=True)
    draft=d.evaluate("sessionStorage.getItem('matra_summary_draft_u-02_203')");reopened=open_page(203,snapshot(c),draft);assert reopened.locator('#conflictNotice').is_visible();assert reopened.locator('#summaryContent').input_value()=='Second tab first version';print('PASS stale draft recovered',flush=True)
    for lang in ['fa','en']:
        a.evaluate('(l)=>i18n.setLang(l)',lang);assert a.locator('#saveSummaryBtn').inner_text().strip()==('Save Changes' if lang=='en' else 'ذخیره تغییرات');assert not a.locator('#conflictNotice').is_visible()
    a.locator('[data-tab="feedback"]').click();a.locator('#feedbackList button').first.click();a.wait_for_function('document.activeElement.id.startsWith("revision-")',timeout=5000);assert a.locator('#tab-revisions').is_visible();print('PASS localization and feedback revision navigation',flush=True)
    a.locator('[data-tab="summary"]').click()
    for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
        a.evaluate('(t)=>{document.documentElement.dataset.theme=t;document.documentElement.dataset.bsTheme=["classic","lavender","ivory"].includes(t)?"light":"dark"}',theme)
        for w in [390,768,1280]:
            a.set_viewport_size({'width':w,'height':900});assert not a.locator('#conflictNotice').is_visible();assert a.locator('#studyTabs').evaluate('(n)=>n.scrollWidth<=n.clientWidth+2')
    print('PASS 8 themes x 3 widths',flush=True)
    a.evaluate('()=>{db.refreshSummarySnapshot();db.data.articles.find(x=>x.id===101).isDeleted=true;db.save()}');h=open_page(snapshot=snapshot(a));assert h.locator('#summaryContent').evaluate('n=>n.readOnly');assert not h.locator('#saveSummaryBtn').is_visible();assert not h.locator('#articleDetailsLink').is_visible();h.locator('[data-tab="review-grants"]').click();assert not h.locator('#issueGrantBtn').is_visible();print('PASS historical study read-only',flush=True)
    r=ctx.new_page();r.on('pageerror',lambda e:errors.append(str(e)));r.set_content(fixture(701,review=True),wait_until='domcontentloaded');r.wait_for_function('document.getElementById("revisionSelect").options.length>=2',timeout=5000);r.locator('#revisionSelect').select_option(index=1);assert r.locator('#revisionSelect').input_value()==r.locator('#feedbackRevisionSelect').input_value();r.locator('#feedbackRevisionSelect').select_option(index=0);assert r.locator('#revisionSelect').input_value()==r.locator('#feedbackRevisionSelect').input_value();r.locator('#feedbackText').fill('Test feedback');r.locator('#feedbackScore').fill('6');r.locator('#submitFeedbackBtn').click();assert '1 to 5' in r.evaluate('lastToast.message');print('PASS supervisor revision synchronization and score validation',flush=True)
    assert not errors,errors
    browser.close()
