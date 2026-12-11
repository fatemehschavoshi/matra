import base64,json,re,threading,http.server,functools, pathlib, traceback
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
core=['js/core/translations.js','js/core/language-state.js','js/core/i18n.js','lib/bootstrap/js/bootstrap.bundle.min.js','js/core/routes.js','js/core/file-provider.js','js/core/mock-data-service.js','js/core/activity-ledger.js','js/core/category-labels.js']
chart=['lib/chartjs/chart.umd.min.js','lib/chartjs/chartjs-helpers-shim.js','js/core/chart-theme.js','lib/chartjs/hammer.min.js','lib/chartjs/chartjs-plugin-zoom.min.js','js/core/chart-extras.js','js/features/admin-report-core.js']
def fixture(content,uid,extra,inline='',lang='en'):
 return f'<!doctype html><html lang="{lang}" data-animations="off"><head><meta charset="utf-8"><link rel="stylesheet" href="/lib/bootstrap/css/bootstrap.min.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/site.bundle.css"><script>window.SAS_BOOT={{uid:{json.dumps(uid)},role:"Student"}};</script></head><body>{scripts(core)}{content}{inline}{scripts(extra)}</body></html>'
art=next(a for a in data['articles'] if a['id']==101); owner=art['ownerUserId']; print('article',art['id'],owner,art['pdfFileId'])
pdfLib=www/'lib/pdfjs'
pdfSource={k:(pdfLib/v).read_text() for k,v in {'compat':'compat.mjs','main':'pdf.min.mjs','worker':'pdf.worker.min.mjs','wrap':'reader.mjs'}.items()}
module="""window.matraPdfModule=(async()=>{const s=SOURCE;const url=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));const main=url(s.compat+'\\n'+s.main),worker=url(s.compat+'\\n'+s.worker);await import(worker);const wrap=s.wrap.replace("import './compat.mjs?v=6.5.438-f11';",'').replaceAll("'./pdf.min.mjs?v=6.5.438-f11'",JSON.stringify(main)).replace("new URL('./worker.mjs?v=6.5.438-f11',import.meta.url).href",JSON.stringify(worker)).replace("'./worker.mjs?v=6.5.438-f11'",JSON.stringify(worker));window.pdfjsLib=await import(url(wrap));document.dispatchEvent(new Event('pdfjs-ready'));return window.pdfjsLib;})();""".replace('SOURCE',json.dumps(pdfSource)).replace('</script>','<\\/script>')
fixtures={
 '/fixture-reader-compat':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/pdf-reader.js','js/features/reader-session.js'],f'<script>window.articleId={art["id"]}</script><script>delete Promise.try;delete Promise.withResolvers;delete Uint8Array.prototype.toHex;delete Uint8Array.fromBase64;delete Math.sumPrecise;delete globalThis.Iterator;delete Set.prototype.intersection;delete Map.prototype.getOrInsertComputed;{module}</script>'),
 '/fixture-reader':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/pdf-reader.js','js/features/reader-session.js'],f'<script>window.articleId={art["id"]}</script><script>{module}</script>'),
 **{f'/analytics-{role}':fixture(f'<div id="matraActivityAnalytics" data-role="{role}"></div>',uid,chart+['js/features/activity-dashboard.js']) for role,uid in [('researcher','u-01'),('supervisor','u-04'),('admin',next(u['id'] for u in data['users'] if 'Administrator' in u['roles']))]},
 '/fixture-dashboard':fixture(body('Pages/Researcher/Dashboard/Index.cshtml'),owner,chart+['js/features/researcher-dashboard.js','js/features/activity-dashboard.js']),
 '/fixture-dashboard-time':fixture(body('Pages/Researcher/Dashboard/Index.cshtml'),owner,chart+['js/features/researcher-dashboard.js','js/features/activity-dashboard.js'],"<script>sasActivity.add('u-01',101,120,new Date(),'real-demo');sasActivity.add('u-02',101,600,new Date(),'other-user');</script>"),
 '/fixture-dashboard-fa':fixture(body('Pages/Researcher/Dashboard/Index.cshtml'),owner,chart+['js/features/researcher-dashboard.js','js/features/activity-dashboard.js'],lang='fa'),
 '/fixture-glow':fixture('<div class="feature-card feature-primary" data-home-glow>Home</div><div class="stat-card">Dashboard</div>',owner,['js/core/interactions.js']),
 **{f'/fixture-report-{name}':fixture(body(f'Pages/Admin/Reports/{name.title()}.cshtml'),'u-06',chart+[f'js/features/admin-report-{name}.js']) for name in ['articles','studies','collaboration']},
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
  boot="<script>"+"""function mem(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}};Object.defineProperty(window,'localStorage',{value:mem()});Object.defineProperty(window,'sessionStorage',{value:mem()});"""+"const SEED="+json.dumps(data,ensure_ascii=False)+";const PDFS="+json.dumps({p.name:base64.b64encode(p.read_bytes()).decode() for p in (www/'samples').glob('*.pdf')})+";const SAMPLE_JSON="+json.dumps({p.stem:json.loads(p.read_text()) for p in (www/'data/sample-files').glob('*.json')})+";window.fetch=async u=>{u=String(u);if(u.includes('/data/sample-files/')){const a=SAMPLE_JSON[u.split('/').pop().split('.')[0]];return new Response(JSON.stringify(a),{status:a?200:404,headers:{'Content-Type':'application/json'}});}if(u.includes('/samples/')){return new Response(null,{status:204});}return new Response(JSON.stringify(u.includes('registered-users')?SEED.users:u.includes('seed-file-ids')?SEED.storedFiles.map(f=>f.id):SEED),{status:200,headers:{'Content-Type':'application/json'}});};</script>"
  html=html.replace('<head>','<head>'+boot,1)
  icons=(www/'lib/bootstrap-icons/bootstrap-icons.min.css').read_text();font64=base64.b64encode((www/'lib/bootstrap-icons/fonts/bootstrap-icons.woff2').read_bytes()).decode();icons=re.sub(r'url\(\"fonts/bootstrap-icons\.woff2?[^\"]*\"\)',lambda m:'url(data:font/woff2;base64,'+font64+')',icons);html=html.replace('</head>','<style>'+icons+'</style></head>',1)
  def inline(m):
   f=www/m[1];return '<script>'+f.read_text(encoding='utf-8').replace('</script>','<\\/script>')+'</script>'
  html=re.sub(r'<script src="/([^"]+)"></script>',inline,html)
  html=re.sub(r'<link rel="stylesheet" href="/([^"]+)">',lambda m:'<style>'+ (www/m[1]).read_text(encoding='utf-8')+'</style>',html)
  page.set_content(html,wait_until='domcontentloaded');return c,page,errors

 def reader():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=12000)
   assert page.locator('#currentPage').input_value()=='4'
   assert page.locator('#pdfCanvas').evaluate('c=>c.width>300 && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===0&&x<200)')
   assert page.locator('#pdfTextLayer span').count()>0;assert page.locator('#readerLoading').count()==0;assert page.locator('#pdfContainer').get_attribute('aria-busy')=='false'
   page.locator('#prevPage').click();page.wait_for_function('document.querySelector("#currentPage").value==="3"',timeout=5000)
   old=page.locator('#pdfCanvas').evaluate('e=>e.width');page.locator('#zoomIn').click();page.wait_for_function('(old)=>document.querySelector("#pdfCanvas").width>old',arg=old,timeout=5000)
   page.locator('#rc6PanelBtn').click();page.locator('#searchText').fill('research');page.locator('#searchGo').click();page.wait_for_function('document.querySelectorAll(".search-hit").length>0',timeout=5000)
   page.locator('#bookmarkBtn').click();page.wait_for_timeout(1100);page.locator('.reader-session-time button').first.click();assert page.evaluate('sasActivity.records().some(r=>r.userId==="u-01" && r.articleId===101 && r.seconds>0)');assert page.evaluate('sasActivity.sessions().some(r=>r.userId==="u-01" && r.articleId===101 && r.seconds>0)');assert not errs,errs
   assert page.evaluate("(async()=> (await fetch('/samples/sample-text.pdf')).status===204)()");return 'direct PDF 204, JSON transport, fallback wrapper, resume, navigation, zoom, search, bookmark, reading ledger'
  finally:c.close()
 check('Chromium Reader UI fallback fixture',reader)
 def reader_tools():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=12000)
   page.locator('[data-tool=ink]').click();rect=page.locator('#pdfCanvas').bounding_box();x=rect['x']+80;y=rect['y']+80
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+65,y+40,steps=10);page.mouse.up()
   page.wait_for_function('db.data.pdfAnnotations.some(a=>a.anchorJson?.style?.tool==="ink")',timeout=5000)
   assert page.locator('#hlLayer .rc3-ink-svg').count()==1
   record=page.evaluate('db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.tool==="ink")');Draft202012Validator(schema['$defs']['pdfAnnotations']).validate(record)
   page.get_by_role('button',name='Undo',exact=True).click();assert page.locator('#hlLayer .rc3-ink-svg').count()==0
   page.get_by_role('button',name='Redo',exact=True).click();assert page.locator('#hlLayer .rc3-ink-svg').count()==1
   page.locator('.rc4-more > summary').click();page.get_by_role('button',name='Rotate',exact=True).click();page.locator('.rc4-more > summary').click();page.wait_for_function('document.querySelector("#pdfCanvas").width>document.querySelector("#pdfCanvas").height',timeout=5000)
   page.get_by_text('Export',exact=True).click()
   with page.expect_download() as dl:page.get_by_role('button',name='Annotations JSON').click()
   exported=json.loads(pathlib.Path(dl.value.path()).read_text());assert any(a.get('anchorJson',{}).get('style',{}).get('tool')=='ink' for a in exported['annotations'] if a.get('anchorJson'))
   page.get_by_text('Export',exact=True).click();page.locator('.rc4-more > summary').click();page.get_by_label('Page layout').select_option('continuous');page.wait_for_function('document.querySelectorAll(".rc3-page-slot").length===4');assert page.locator('.rc3-page-slot.is-active #pdfCanvas').count()==1
   page.get_by_label('Page layout').select_option('spread');assert page.locator('.rc3-spread .rc3-page-slot').count()==4
   page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more > summary').click();assert page.locator('.rc3-page-slot').count()==0;assert page.locator('#pdfContainer > #pdfStage').count()==1
   assert not errs,errs;return 'free drawing, schema, undo/redo, rotation, authorized JSON export, continuous/spread and single modes'
  finally:c.close()
 check('RC3 annotation tools',reader_tools)

 def compat():
  c,page,errs=get('/fixture-reader-compat')
  try:
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=15000)
   assert page.locator('#pdfTextLayer span').count()>0
   report=page.evaluate('pdfjsLib.matraPdfPreflight()');assert report['ok'] and len(report['polyfilled'])>=6,report
   assert not errs,errs;return {'polyfilled':report['polyfilled'],'mode':page.evaluate('__matraPdfDiag.mode')}
  finally:c.close()
 check('PDF compatibility with missing runtime APIs in fallback realm',compat)
 def files():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=15000)
   result=page.evaluate('''async()=>{const rows=[];for(const name of Object.keys(PDFS)){const record=SEED.storedFiles.find(f=>f.originalName===name);const bytes=record?await sasFiles.readSeedBytes(record):Uint8Array.from(atob(PDFS[name]),c=>c.charCodeAt(0));const task=await pdfjsLib.openMatraPdf(bytes);try{const pg=await task.doc.getPage(1),v=pg.getViewport({scale:.8}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);await pg.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v}).promise;const items=(await pg.getTextContent()).items.length;rows.push({name,pages:task.doc.numPages,items,painted:c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===0&&x<220)});}finally{await task.destroy();}}return rows}''')
   assert len(result)==16 and all(r['painted'] for r in result),result
   assert next(r for r in result if r['name']=='sample-scanned.pdf')['items']==0
   assert not errs,errs;return {'rendered':len(result),'scanned_text_items':0}
  finally:c.close()
 check('All 16 sample PDFs through PDF.js canvas',files)
 def upload_inspection():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=15000)
   result=page.evaluate('''async()=>{const blob=await sasFiles.readSeedBytes(SEED.storedFiles.find(f=>f.id===901));const file=new File([blob],'uploaded.pdf',{type:'application/pdf'});const result=await sasFiles.inspectPdf(file);let rejected=false;try{await sasFiles.inspectPdf(new File(['fake'],'fake.pdf',{type:'application/pdf'}));}catch(e){rejected=e.message==='type';}return {pages:result.pages,hasText:result.text.includes('research'),rejectsFake:rejected}}''')
   assert result['pages']==4 and result['hasText'] and result['rejectsFake'],result
   assert not errs,errs;return result
  finally:c.close()
 check('Real File upload inspection and invalid signature',upload_inspection)
 for role in ['researcher','supervisor','admin']:
  def analytics():
   c,page,errs=get('/analytics-'+role)
   try:
    page.wait_for_function('document.querySelectorAll("#matraActivityAnalytics canvas").length>=4',timeout=6000);count=page.locator('#matraActivityAnalytics canvas').count();page.get_by_label('Chart period',exact=True).select_option('7');
    if page.get_by_label('Activity group',exact=True).count(): page.get_by_label('Activity group',exact=True).select_option('1')
    page.get_by_role('button',name='Calendar',exact=True).click();assert 1<=page.locator('.matra-heat-cell').count()<=31;assert page.locator('.matra-calendar-title').count()==1;assert page.locator('.matra-heat-cell').first.inner_text().strip();page.locator('.matra-heat-cell').first.click();assert page.locator('.matra-heat-cell[aria-pressed=true]').count()==1;assert 'recorded events' in page.locator('.matra-calendar-detail').inner_text();page.get_by_role('button',name='Year view',exact=True).click();assert page.locator('.rc3-year-month').count()==12;page.get_by_label('Year',exact=True).fill('2020');page.get_by_role('button',name='Go',exact=True).click();assert page.locator('.rc3-year-month').count()==12;page.locator('.rc3-year-month').first.click();assert page.locator('.matra-heat-cell').first.get_attribute('data-date').startswith('2020-01');page.get_by_role('button',name='Today',exact=True).click();assert page.locator('.matra-heat-cell[aria-current=date]').count()==1;assert page.locator('.matra-gauge').count()==1;page.get_by_role('button',name='Activity trends',exact=True).click();page.get_by_label('Time grouping').select_option('year');assert page.evaluate('Object.values(Chart.instances).some(c=>c.data.labels.length===5)');assert page.locator('.matra-analysis-kpi').count()>=3;assert not errs,errs;return str(count)+' charts, KPIs, period switch, full monthly calendar'
   finally:c.close()
  check(role+' analytics fixture',analytics)
 def tooltip():
  c,page,errs=get('/analytics-researcher')
  try:
   page.wait_for_function('document.querySelectorAll("#matraActivityAnalytics canvas").length>=4',timeout=8000)
   page.evaluate("""()=>{const chart=Object.values(Chart.instances)[0];const element=chart.getDatasetMeta(0).data[0];chart.tooltip.setActiveElements([{datasetIndex:0,index:0}],{x:element.x,y:element.y});chart.update('none');}""")
   tip=page.locator('#matra-chart-tooltip');assert tip.is_visible();assert tip.locator('.matra-tip-row').count()>0;assert 'count' in tip.inner_text();r=tip.bounding_box();v=page.viewport_size;assert r['x']>=0 and r['y']>=0 and r['x']+r['width']<=v['width']+1 and r['y']+r['height']<=v['height']+1;assert not errs,errs
   return 'actual Chart.js external tooltip, metric, unit and bounds'
  finally:c.close()
 check('External tooltip and viewport bounds',tooltip)
 def language():
  c,page,errs=get('/fixture-library')
  try:
   page.wait_for_function('document.querySelector("#resultCount")?.textContent.trim()!==""',timeout=10000)
   page.locator('#searchInput').fill('Draft phrase فارسی');page.evaluate('sasLanguageState.register("test",()=>({page:4,scale:1.5}))');page.evaluate('sasLanguageState.save()');v=page.evaluate('JSON.parse(sessionStorage.getItem("matra_language_snapshot_v2"))');assert v['fields']['#searchInput']['value']=='Draft phrase فارسی';assert v['extras']['test']=={'page':4,'scale':1.5};assert not errs,errs
   return 'typed query and view state serialized without domain changes'
  finally:c.close()
 check('Language-switch snapshot of real input',language)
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
 def dashboard():
  c,page,errs=get('/fixture-dashboard')
  try:
   page.wait_for_function('Chart.getChart("trendChart")!=null && Chart.getChart("studyStatusChart")!=null',timeout=10000)
   assert page.locator('.dashboard-content canvas').count()==2;assert page.evaluate('Chart.getChart("trendChart").data.datasets[0].label.includes("Reading time")');assert page.evaluate('Chart.getChart("trendChart").data.datasets[0].data.every(x=>x===0)')
   assert not page.locator('#advancedAnalytics').get_attribute('open')
   assert '/researcher/studies' in page.locator('#continueStudyLink').get_attribute('href')
   assert page.locator('#recentFeedbackList li').count()>0
   page.locator('#advancedAnalytics > summary').click();page.wait_for_function('document.querySelectorAll(".matra-heat-cell").length>0')
   assert page.locator('#matraActivityAnalytics canvas').count()>=5
   page.locator('#advancedAnalytics > summary').click();page.wait_for_function('document.querySelectorAll("#matraActivityAnalytics canvas").length===0')
   assert not errs,errs;return 'two primary charts; advanced content lazily mounted and destroyed; feedback and resume link'
  finally:c.close()
 check('Researcher dashboard hierarchy',dashboard)
 def time_chart():
  c,page,errs=get('/fixture-dashboard-time')
  try:
   page.wait_for_function('Chart.getChart("trendChart")!=null');assert page.evaluate('Chart.getChart("trendChart").data.datasets[0].data.at(-1)')==2
   page.locator('#advancedAnalytics > summary').click();page.get_by_role('button',name='Reading time',exact=True).click();assert page.locator('[data-section=reading] .matra-kpi-number').first.inner_text()=='2';assert not errs,errs
   return '120 actual seconds = 2 minutes; other user excluded'
  finally:c.close()
 check('RC3 duration chart and role isolation',time_chart)
 def fa_calendar():
  c,page,errs=get('/fixture-dashboard-fa')
  try:
   page.set_viewport_size({'width':390,'height':844});page.locator('#advancedAnalytics > summary').click();page.wait_for_function('document.querySelectorAll(".matra-heat-cell").length>0')
   page.get_by_role('button',name='تقویم',exact=True).click();assert page.locator('.matra-calendar-title').first.inner_text().strip();assert re.search('[۰-۹]',page.locator('.matra-heat-cell').first.inner_text());assert 'رویداد' in page.locator('.matra-calendar-detail').inner_text()
   assert page.locator('.matra-heat-cell[aria-current=date]').count()==1
   page.locator('.matra-heat-cell').first.click();assert page.locator('.matra-heat-cell[aria-pressed=true]').count()==1
   month=page.locator('.matra-calendar-title').inner_text();page.get_by_role('button',name='ماه قبل').click();assert page.locator('.matra-calendar-title').inner_text()!=month;page.get_by_role('button',name='ماه بعد').click();assert page.locator('.matra-calendar-title').inner_text()==month;page.get_by_label('فیلتر فعالیت تقویم').select_option('Study');assert 'رویداد' in page.locator('.matra-calendar-detail').inner_text()
   assert page.locator('.matra-calendar-months').evaluate('e=>e.scrollWidth<=e.clientWidth+2');assert not errs,errs;return 'Persian dates, monthly cells, today, selection, mobile calendar width'
  finally:c.close()
 check('Persian mobile calendar',fa_calendar)
 def glow():
  c,page,errs=get('/fixture-glow')
  try:
   page.wait_for_function('document.querySelectorAll(".sas-perimeter-glow").length===1');assert page.locator('.stat-card .sas-perimeter-glow').count()==0
   page.locator('[data-home-glow]').hover(position={'x':30,'y':25});page.wait_for_function('document.querySelector("[data-home-glow]").style.getPropertyValue("--pointer-x")!==""')
   assert not errs,errs;return 'only explicit landing card gets pointer tracking; dashboard stat card untouched'
  finally:c.close()
 check('Landing glow isolation',glow)
 for name,kpi,expected in [('articles','aTotal',sum(not a['isDeleted'] for a in data['articles'])),('studies','sTotal',None),('collaboration','cCreated',len(data['articleShares']))]:
  def report():
   c,page,errs=get('/fixture-report-'+name)
   try:
    page.wait_for_selector('#'+kpi,timeout=10000)
    if expected is not None:assert page.locator('#'+kpi).inner_text()==str(expected)
    page.locator('[data-rf=from]').fill('1900-01-01');page.locator('[data-rf=to]').fill('1900-02-01');page.locator('[data-rf=apply]').click()
    checkid={'articles':'aRange','studies':'sTotal','collaboration':'cCreated'}[name];assert page.locator('#'+checkid).inner_text()=='0'
    assert not errs,errs;return 'base count and empty interval'
   finally:c.close()
  check(name+' report fixture',report)
 def docx_validation():
  import io,zipfile
  c,page,errs=get('/fixture-glow')
  try:
   stream=io.BytesIO()
   with zipfile.ZipFile(stream,'w',compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>')
   result=page.evaluate("""async encoded=>{const b=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));const valid=await sasFiles.validateAttachment(new File([b],'test.docx'));const fake=await sasFiles.validateAttachment(new File(['PK\\u0003\\u0004[Content_Types].xml word/document.xml'],'fake.docx'));return {valid,fake}}""",base64.b64encode(stream.getvalue()).decode())
   assert result=={'valid':True,'fake':False},result;return result
  finally:c.close()
 check('DOCX ZIP and required XML validation',docx_validation)
 b.close()
(r/'docs/final-tests/components.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
if any(not x['passed'] for x in results): raise SystemExit(1)
