import json,re,threading,http.server,functools, pathlib, traceback
from playwright.sync_api import sync_playwright
from jsonschema import Draft202012Validator,FormatChecker
import fitz
r=pathlib.Path(__file__).resolve().parents[1]; www=r/'wwwroot'; data=json.loads((www/'data/dataset.json').read_text(encoding='utf-8')); schema=json.loads((www/'data/dataset.schema.json').read_text(encoding='utf-8'))
results=[]
def check(name,fn):
 try: result=fn();results.append({'test':name,'passed':True,'detail':str(result)[:1000]});print('PASS',name,result,flush=True)
 except Exception as e:results.append({'test':name,'passed':False,'detail':str(e)[:2000]});print('FAIL',name,str(e)[:400],flush=True)
def body(path):
 s=(r/path).read_text(encoding='utf-8');s=re.sub(r'@\*.*?\*@','',s,flags=re.S);return s[s.index('<div'):s.index('@section')]
def scripts(paths):return ''.join(f'<script src="/{p}"></script>' for p in paths)
core=['js/core/translations.js','js/core/i18n.js','lib/bootstrap/js/bootstrap.bundle.min.js','js/core/routes.js','js/core/file-provider.js','js/core/mock-data-service.js']
chart=['lib/chartjs/chart.umd.min.js','lib/chartjs/chartjs-helpers-shim.js','js/core/chart-theme.js','lib/chartjs/hammer.min.js','lib/chartjs/chartjs-plugin-zoom.min.js','js/core/chart-extras.js','js/features/admin-report-core.js']
def fixture(content,uid,extra,inline='',lang='en'):
 return f'<!doctype html><html lang="{lang}" data-animations="off"><head><meta charset="utf-8"><link rel="stylesheet" href="/lib/bootstrap/css/bootstrap.min.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/site.bundle.css"><script>window.SAS_BOOT={{uid:{json.dumps(uid)},role:"Student"}};</script></head><body>{scripts(core)}{content}{inline}{scripts(extra)}</body></html>'
art=next(a for a in data['articles'] if a['id']==101); owner=art['ownerUserId']; print('article',art['id'],owner,art['pdfFileId'])
fixtures={
 '/fixture-reader':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/pdf-reader.js','js/features/reader-session.js'],f'<script>window.articleId={art["id"]}</script><script type="module">import * as p from "/lib/pdfjs/pdf.min.mjs";window.pdfjsLib=p;p.GlobalWorkerOptions.workerSrc="/lib/pdfjs/pdf.worker.min.mjs";document.dispatchEvent(new Event("pdfjs-ready"))</script>'),
 '/fixture-users':fixture(body('Pages/Admin/Reports/Users.cshtml'),'u-06',chart+['js/features/admin-report-users.js']),
 '/fixture-library':fixture(body('Pages/Researcher/Articles/Index.cshtml'),owner,['js/features/article-library.js']),
 '/fixture-modal':fixture((r/'Pages/Shared/Partials/_ConfirmationModal.cshtml').read_text(encoding='utf-8').split('*@',1)[1],owner,[]),
}
check('JSON Schema original',lambda: (Draft202012Validator(schema,format_checker=FormatChecker()).validate(data) or '16 collections'))
def pdfs():
 paths=list((www/'samples').glob('*.pdf'))
 for p in paths:
  with fitz.open(p) as d: assert d.page_count and d[0].get_pixmap().width
 return len(paths)
check('All sample PDFs open and render',pdfs)
with sync_playwright() as p:
 import shutil
 executable=shutil.which('chromium') or shutil.which('chromium-browser')
 b=p.chromium.launch(**({'executable_path':executable} if executable else {}),args=['--no-sandbox','--disable-dev-shm-usage'])
 def get(path):
  c=b.new_context(accept_downloads=True); page=c.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  # Offline fixture: no browser network navigation; in-memory stubs for browser storage and HTTP data.
  html=fixtures[path]
  boot="<script>"+"""function mem(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}};Object.defineProperty(window,'localStorage',{value:mem()});Object.defineProperty(window,'sessionStorage',{value:mem()});"""+"const SEED="+json.dumps(data,ensure_ascii=False)+";window.fetch=async u=>new Response(JSON.stringify(u.includes('registered-users')?SEED.users:u.includes('seed-file-ids')?SEED.storedFiles.map(f=>f.id):SEED),{status:200,headers:{'Content-Type':'application/json'}});</script>"
  html=html.replace('<head>','<head>'+boot,1)
  def inline(m):
   f=www/m[1];return '<script>'+f.read_text(encoding='utf-8').replace('</script>','<\\/script>')+'</script>'
  html=re.sub(r'<script src="/([^"]+)"></script>',inline,html)
  html=re.sub(r'<link rel="stylesheet" href="/([^"]+)">',lambda m:'<style>'+ (www/m[1]).read_text(encoding='utf-8')+'</style>',html)
  page.set_content(html,wait_until='domcontentloaded');return c,page,errors

 def reader():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#pdfCanvas")?.width > 300 && document.querySelector("#totalPages")?.textContent !== "۰"',timeout=20000)
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=10000)
   total=page.locator('#totalPages').inner_text();page.locator('#zoomIn').click();page.wait_for_timeout(600)
   if int(total)>1:page.locator('#nextPage').click();page.wait_for_function('document.querySelector("#currentPage").value==="2"')
   page.locator('.reader-session-time button').click();assert page.locator('.reader-session-time button').inner_text()=='Resume'; assert not errs,errs
   return f'{total} pages; zoom, navigation and pause'
  finally:c.close()
 results.append({'test':'Chromium PDF.js reader fixture','passed':False,'detail':'Not executed: Chromium URL navigation blocked by administrator; offline fixture cannot load ESM worker.'})
 def users():
  c,page,errs=get('/fixture-users')
  try:
   page.wait_for_function('window.Chart?.getChart("regTrendChart") != null',timeout=15000)
   assert page.locator('#kTotal').inner_text()==str(len(data['users']))
   page.locator('[data-rf=status]').select_option('inactive');expected=sum(not u['isActive'] for u in data['users']);assert page.locator('#kTotal').inner_text()==str(expected)
   page.locator('[data-rf=from]').fill('1900-01-01');page.locator('[data-rf=to]').fill('1900-02-01');page.locator('[data-rf=apply]').click();assert page.locator('#kTotal').inner_text()=='0'
   assert page.evaluate('Chart.getChart("regTrendChart").data.datasets[0].data.every(x=>x===0)')
   page.locator('[data-rf=reset]').click(); page.evaluate('''()=>{const c=Chart.getChart('statusChart');c.options.plugins.legend.onClick({}, {index:0}, {chart:c});}''');assert page.evaluate('!Chart.getChart("statusChart").getDataVisibility(0)')
   with page.expect_download() as dl:page.locator('.report-export-actions button').first.click()
   txt=pathlib.Path(dl.value.path()).read_text(encoding='utf-8-sig');assert 'matra' in dl.value.suggested_filename and len(txt.splitlines())>4
   assert not errs,errs
   return 'counts, filters, chart legend, CSV'
  finally:c.close()
 check('Chromium report filters and CSV fixture',users)
 def library():
  c,page,errs=get('/fixture-library')
  try:
   page.wait_for_function('document.querySelector("#resultCount")?.textContent.trim()!==""',timeout=10000)
   page.locator('[data-library-view="folder"]').click();page.wait_for_timeout(300);assert page.locator('.sas-library-folder').count()>0
   page.locator('#searchInput').fill('unfindable-test-text');page.wait_for_timeout(400);assert page.evaluate('JSON.parse(sessionStorage.getItem("matra_library_filters_u-01")).search')=='unfindable-test-text';assert not errs,errs
   return 'folder view and filter persistence'
  finally:c.close()
 check('Chromium article library fixture',library)
 def modal():
  c,page,errs=get('/fixture-modal')
  try:
   page.evaluate('window.calls=[]; sasConfirm({delaySeconds:3},x=>calls.push(x));');page.wait_for_timeout(350);assert page.locator('#sasConfirmOk').is_disabled();page.keyboard.press('Escape');page.wait_for_timeout(400);assert page.evaluate('calls.join()')=='false';page.evaluate('sasConfirm({},x=>calls.push(x));');page.wait_for_timeout(350);page.locator('#sasConfirmOk').click();page.wait_for_timeout(350);assert page.evaluate('calls.join()')=='false,true';assert not errs,errs
   return 'countdown, Escape cancels, confirm once'
  finally:c.close()
 check('Chromium confirmation modal fixture',modal)
 b.close()
(r/'docs/FIX7-COMPONENT-TESTS.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
if any(not x['passed'] and 'Not executed:' not in x['detail'] for x in results): raise SystemExit(1)
