import base64,json,re,threading,http.server,functools, pathlib, traceback,tempfile,os
from playwright.sync_api import sync_playwright
from jsonschema import Draft202012Validator,FormatChecker
import fitz
r=pathlib.Path(__file__).resolve().parents[1]; www=r/'wwwroot'; data=json.loads((www/'data/dataset.json').read_text(encoding='utf-8')); schema=json.loads((www/'data/dataset.schema.json').read_text(encoding='utf-8'))
(r/'qa-artifacts').mkdir(exist_ok=True)
results=[]
def check(name,fn):
 if os.environ.get("MATRA_TEST_FILTER") and os.environ["MATRA_TEST_FILTER"] not in name:return
 try: result=fn();results.append({'test':name,'passed':True,'detail':str(result)[:1000]});print('PASS',name,result,flush=True)
 except Exception as e:traceback.print_exc();results.append({'test':name,'passed':False,'detail':str(e)[:2000]});print('FAIL',name,str(e)[:400],flush=True)
def body(path):
 s=(r/path).read_text(encoding='utf-8');s=re.sub(r'@\*.*?\*@','',s,flags=re.S);return s[s.index('<div'):s.index('@section')]
def scripts(paths):return ''.join(f'<script type="module">import "matra/reader";</script>' if p.endswith(".mjs") else f'<script src="/{p}"></script>' for p in paths)
core=['js/core/translations.js','js/core/language-state.js','js/core/i18n.js','js/core/settings.js','lib/bootstrap/js/bootstrap.bundle.min.js','js/core/routes.js','js/core/file-provider.js','js/core/mock-data-service.js','js/core/activity-ledger.js','js/core/category-labels.js']
chart=['lib/chartjs/chart.umd.min.js','lib/chartjs/chartjs-helpers-shim.js','js/core/chart-theme.js','lib/chartjs/hammer.min.js','lib/chartjs/chartjs-plugin-zoom.min.js','js/core/chart-extras.js','js/features/admin-report-core.js']
def fixture(content,uid,extra,inline='',lang='en'):
 return f'<!doctype html><html lang="{lang}" dir="{"rtl" if lang=="fa" else "ltr"}" data-animations="off"><head><meta charset="utf-8"><link rel="stylesheet" href="/lib/bootstrap/css/bootstrap.min.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/site.bundle.css"><link rel="stylesheet" href="/css/pages/reader-workspace.css"><script>window.SAS_BOOT={{uid:{json.dumps(uid)},role:"Student"}};</script></head><body>{scripts(core)}{content}{inline}{scripts(extra)}</body></html>'
art=next(a for a in data['articles'] if a['id']==101); owner=art['ownerUserId']; print('article',art['id'],owner,art['pdfFileId'])
pdfLib=www/'lib/pdfjs'
pdfSource={k:(pdfLib/v).read_text() for k,v in {'compat':'compat.mjs','main':'pdf.min.mjs','worker':'pdf.worker.min.mjs','wrap':'reader.mjs'}.items()}
module="""window.matraPdfModule=(async()=>{const s=SOURCE;const url=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));const main=url(s.compat+'\\n'+s.main),worker=url(s.compat+'\\n'+s.worker);await import(worker);const wrap=s.wrap.replace("import './compat.mjs?v=6.5.438-f11';",'').replaceAll("'./pdf.min.mjs?v=6.5.438-f11'",JSON.stringify(main)).replace("new URL('./worker.mjs?v=6.5.438-f11',import.meta.url).href",JSON.stringify(worker)).replace("'./worker.mjs?v=6.5.438-f11'",JSON.stringify(worker));window.pdfjsLib=await import(url(wrap));document.dispatchEvent(new Event('pdfjs-ready'));return window.pdfjsLib;})();""".replace('SOURCE',json.dumps(pdfSource)).replace('</script>','<\\/script>')
home=(r/'Pages/Index.cshtml').read_text(encoding='utf-8');section=home[home.index('<section class="home-features" id="how">'):home.index('<!-- ===== 06. Target Users')];card=re.search(r'<div class="col-md-6 col-lg">.*?</article>\s*</div>',section,re.S).group(0);section=re.sub(r'@for \(int i = 1; i <= 5; i\+\+\)\s*\{.*?\n\s*\}',lambda _:''.join(card.replace('@(i)',str(i)).replace('@i',str(i)) for i in range(1,6)),section,flags=re.S)
fixtures={
 '/fixture-auth':fixture((r/'Pages/Account/Login.cshtml').read_text().split('<!-- Form panel -->',1)[1].split('@if (Model.ErrorMessage',1)[0]+'<div class="demo-login">'+(r/'Pages/Account/Login.cshtml').read_text().split('<form method="post" asp-page-handler="Demo"',1)[1].split('</form>',1)[0].split('>',1)[1]+'</div></div>',owner,[]),
 '/fixture-home':fixture(section,owner,['js/features/home.js']),
 '/fixture-reader-fa':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/reader/preferences.js','js/features/reader/reader.mjs','js/features/reader/session.js'],f'<script>window.articleId={art["id"]}</script><script>{module}</script>',lang='fa'),
 '/fixture-reader-compat':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/reader/preferences.js','js/features/reader/reader.mjs','js/features/reader/session.js'],f'<script>window.articleId={art["id"]}</script><script>delete Promise.try;delete Promise.withResolvers;delete Uint8Array.prototype.toHex;delete Uint8Array.fromBase64;delete Math.sumPrecise;delete globalThis.Iterator;delete Set.prototype.intersection;delete Map.prototype.getOrInsertComputed;{module}</script>'),
 '/fixture-reader':fixture(body('Pages/Reader/Index.cshtml'),owner,['js/features/reader/preferences.js','js/features/reader/reader.mjs','js/features/reader/session.js'],f'<script>window.articleId={art["id"]}</script><script>{module}</script>'),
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
 def get(path, **context_options):
  c=b.new_context(accept_downloads=True, **context_options); page=c.new_page(); errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE ERROR',str(e),flush=True)))
  # Offline fixture: no browser network navigation; in-memory stubs for browser storage and HTTP data.
  html=fixtures[path]
  boot="<script>"+"""function mem(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}};Object.defineProperty(window,'localStorage',{value:mem()});Object.defineProperty(window,'sessionStorage',{value:mem()});"""+"const SEED="+json.dumps(data,ensure_ascii=False)+";const PDFS="+json.dumps({p.name:base64.b64encode(p.read_bytes()).decode() for p in (www/'samples').glob('*.pdf')})+";const SAMPLE_JSON="+json.dumps({p.stem:json.loads(p.read_text()) for p in (www/'data/sample-files').glob('*.json')})+";window.fetch=async u=>{u=String(u);if(u.includes('/data/sample-files/')){const a=SAMPLE_JSON[u.split('/').pop().split('.')[0]];return new Response(JSON.stringify(a),{status:a?200:404,headers:{'Content-Type':'application/json'}});}if(u.includes('/samples/')){return new Response(null,{status:204});}return new Response(JSON.stringify(u.includes('registered-users')?SEED.users:u.includes('seed-file-ids')?SEED.storedFiles.map(f=>f.id):SEED),{status:200,headers:{'Content-Type':'application/json'}});};</script>"
  html=html.replace('<head>','<head>'+boot,1)
  icons=(www/'lib/bootstrap-icons/bootstrap-icons.min.css').read_text();font64=base64.b64encode((www/'lib/bootstrap-icons/fonts/bootstrap-icons.woff2').read_bytes()).decode();icons=re.sub(r'url\(\"fonts/bootstrap-icons\.woff2?[^\"]*\"\)',lambda m:'url(data:font/woff2;base64,'+font64+')',icons);html=html.replace('</head>','<style>'+icons+'</style></head>',1)
  def inline(m):
   f=www/m[1];return '<script>'+f.read_text(encoding='utf-8').replace('</script>','<\\/script>')+'</script>'
  html=re.sub(r'<script src="/([^"]+)"></script>',inline,html)
  html=re.sub(r'<link rel="stylesheet" href="/([^"]+)">',lambda m:'<style>'+ (www/m[1]).read_text(encoding='utf-8')+'</style>',html)
  html=re.sub(r'src="(/images/[^"@]+)"',lambda m:'src="data:image/svg+xml;base64,'+base64.b64encode((www/m[1][1:]).read_bytes()).decode()+'"' if m[1].endswith('.svg') and (www/m[1][1:]).is_file() else m[0],html)
  if 'import "matra/reader";' in html:
   # Native browser module graph (including circular live bindings), with only
   # import specifiers mapped to Blob URLs because localhost is unavailable here.
   sources={f'matra/{f.stem}':re.sub(r"'\./([\w-]+)\.mjs\?v=1\.4\.2'",r"'matra/\1'",f.read_text()) for f in (www/'js/features/reader').glob('*.mjs')}
   loader="<script>(()=>{const sources="+json.dumps(sources).replace('</script>','<\\/script>')+";const imports={};for(const [key,source] of Object.entries(sources)) imports[key]=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports});document.head.append(map);})();</script>"
   html=html.replace('</head>',loader+'</head>',1)
  page.set_content(html,wait_until='domcontentloaded');
  return c,page,errors

 def touch_annotations():
  outcomes=[]
  for width,height,lang in [(390,844,'en'),(768,1024,'fa'),(1024,768,'en')]:
   c,page,errs=get('/fixture-reader'+('-fa' if lang=='fa' else ''),viewport={'width':width,'height':height},has_touch=True,is_mobile=True,device_scale_factor=1)
   try:
    page.evaluate("""()=>{const m=document.createElement('meta');m.name='viewport';m.content='width=device-width, initial-scale=1';document.head.append(m)}""")
    page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000)
    if page.locator('#readerPanel').is_visible():page.locator('#panelCloseBtn').tap()
    page.locator('#fitWidth').tap();page.wait_for_timeout(800)
    assert page.evaluate('innerWidth')==width
    cdp=c.new_cdp_session(page)
    def tool(name):
     if not page.locator('[data-tool='+name+']').is_visible():page.locator('.reader-mobile-controls button').nth(0).tap()
     page.locator('[data-tool='+name+']').tap();page.wait_for_timeout(250)
     assert page.locator('#pdfContainer').get_attribute('data-mark-tool')==name
    def drag(x,y,xx,yy,cancel=False):
     def send(t,points):cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':points})
     send('touchStart',[{'x':x,'y':y,'id':1}]);page.wait_for_timeout(30)
     for j in range(1,9):send('touchMove',[{'x':x+(xx-x)*j/8,'y':y+(yy-y)*j/8,'id':1}]);page.wait_for_timeout(15)
     send('touchCancel' if cancel else 'touchEnd',[]);page.wait_for_timeout(250)
    def line():
     return page.evaluate("""()=>{const c=document.querySelector('#pdfContainer').getBoundingClientRect();const s=[...document.querySelectorAll('#pdfTextLayer span')].find(s=>{const b=s.getBoundingClientRect();return s.textContent.trim().length>25&&b.top>c.top+12&&b.bottom<c.bottom-20&&b.left>=0&&b.right<=innerWidth;});if(!s)throw Error('no visible text');const b=s.getBoundingClientRect();return {x:b.left+2,y:b.top+b.height/2,xx:b.right-2,text:s.textContent};}""")
    def count(t):return page.evaluate('(t)=>db.data.pdfAnnotations.filter(a=>!a.isDeleted&&(a.anchorJson?.style?.tool===t||a.type===t)).length',t)
    tool('highlight');assert page.locator('#readerTouchMode').is_visible();assert page.locator('#pdfTextLayer').evaluate('e=>getComputedStyle(e).touchAction')=='none'
    a=line();before=count('highlight');drag(a['x'],a['y'],a['xx'],a['y']);assert count('highlight')==before+1, (width,a,page.evaluate('getSelection().toString()'))
    assert page.evaluate('db.data.pdfAnnotations.filter(a=>a.anchorJson?.style?.tool==="highlight").at(-1).anchorJson.selectedText.length')>10
    a=line();before=count('highlight');drag(a['x'],a['y'],a['xx'],a['y'],True);assert count('highlight')==before
    tool('comment');a=line();before=count('CommentAnchor');drag(a['xx'],a['y'],a['x'],a['y'])
    if page.locator('.sas-permission-dialog[open]').is_visible():
     page.wait_for_timeout(600);page.locator('.sas-permission-dialog .btn-primary').tap()
    page.locator('.rc102-editor textarea').wait_for(state='visible',timeout=5000);page.locator('.rc102-editor textarea').fill('Touch review '+str(width));page.locator('.rc102-editor [type=submit]').tap();assert count('CommentAnchor')==before+1
    tool('ink');a=line();before=count('ink');drag(a['x']+5,a['y']+28,a['x']+65,a['y']+43);assert count('ink')==before+1
    tool('text');a=line();page.touchscreen.tap(a['x']+20,a['y']+65);page.locator('.rc102-editor textarea').wait_for(state='visible');page.locator('.rc102-editor textarea').fill('Touch text');page.locator('.rc102-editor [type=submit]').tap();assert count('text')>=1
    page.locator('#readerTouchMode button').tap();assert page.locator('#pdfContainer').get_attribute('data-mark-tool')=='select';assert page.locator('#readerTouchMode').is_hidden();assert page.locator('#pdfTextLayer').evaluate('e=>getComputedStyle(e).touchAction')=='auto'
    assert not errs,errs
    print('TOUCH PASS',width,height,lang,flush=True);outcomes.append({'width':width,'height':height,'lang':lang,'highlight':True,'comment':True,'ink':True,'text':True,'cancel':True,'select':True})
   finally:c.close()
  return outcomes
 check('Touch annotation interactions on mobile and tablet',touch_annotations)

 def rc4():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);assert page.locator('[data-reader-release="1.4.4"]').count()==1;assert page.locator('#readerTimerReset').is_visible();assert page.locator('.reader-body').evaluate('e=>!e.classList.contains("panel-closed")');assert page.locator('#readerControls .rc5-reader-tools').count()==1
   page.locator('.rc4-more > summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more > summary').click()
   page.locator('#pdfCanvas').scroll_into_view_if_needed()
   page.wait_for_timeout(300)
   print('canvas',page.locator('#pdfCanvas').bounding_box(),flush=True)
   # Select actual text, show quick actions, copy using fallback or Clipboard API.
   page.evaluate('''()=>{const s=[...document.querySelectorAll('#pdfTextLayer span')].find(x=>x.textContent.trim().length>10);const r=document.createRange();r.selectNodeContents(s);getSelection().removeAllRanges();getSelection().addRange(r)}''')
   page.locator('#copySelBtn').wait_for(state='visible',timeout=3000)
   # Clipboard API path: capture the exact selected string using a fixture clipboard.
   selected=page.evaluate('getSelection().toString()');page.evaluate('''()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>window.__copied=t}})''')
   page.locator('#copySelBtn').click();page.wait_for_function('window.__copied!==undefined');assert page.evaluate('window.__copied')==selected
   # Real pointer-drag selection, not only a programmatic Range.
   r=page.locator('#pdfTextLayer span').filter(has_text='MATRA | Synthetic research sample').first.bounding_box();page.mouse.move(r['x']+2,r['y']+r['height']/2);page.mouse.down();page.mouse.move(r['x']+r['width']-2,r['y']+r['height']/2,steps=15);page.mouse.up();assert 'MATRA' in page.evaluate('getSelection().toString()');page.locator('#copySelBtn').wait_for(state='visible')
   page.locator('.rc4-quick-palette button').nth(1).click()
   assert page.evaluate('db.data.pdfAnnotations.some(a=>a.anchorJson?.style?.color==="#87DF75")')
   # draw via pointer on actual canvas
   page.locator('[data-tool=ink]').click();rect=page.locator('#pdfCanvas').bounding_box();x=rect['x']+80;y=max(rect['y']+80,220)
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+65,y+40,steps=10);page.mouse.up()
   assert page.evaluate('db.data.pdfAnnotations.some(a=>a.anchorJson?.style?.tool==="ink")')
   page.locator('[data-tool=erase]').click();assert 'erase.svg' in page.locator('#pdfCanvas').evaluate('e=>getComputedStyle(e).cursor')
   page.locator('[data-tool=text]').click();rect=page.locator('#pdfCanvas').bounding_box();x=rect['x']+rect['width']*.32;y=rect['y']+rect['height']*.32
   page.mouse.click(x,y);page.locator('.rc102-editor textarea').fill('Position test');page.locator('.rc102-editor [type=submit]').click();assert page.evaluate('db.data.pdfAnnotations.some(a=>a.anchorJson?.style?.text==="Position test"&&Math.abs(a.anchorJson.rects[0].x-.32)<.025)');assert page.locator('.rc102-page-text').count()>0
   # Add text and anchored comment directly through permission-checked DB to verify export types.
   page.evaluate('''()=>{const study=db.data.userStudies.find(s=>s.userId===db.getCurrentUserId()&&s.articleId===101);const mk=(tool,more={})=>db.addPdfAnnotation({articleId:101,userStudyId:study.id,page:4,type:'Highlight',anchorJson:{selectedText:more.text||'test',rects:[{x:.2,y:.25,width:.25,height:.1}],coordinateSystem:'page-normalized-top-left-v1',style:{tool,color:'#1D4ED8',opacity:1,width:.008,...more}}});mk('text',{text:'یادداشت فارسی'});mk('underline');mk('strike');const cm=db.addComment(101,null,'نظر آزمایشی',null);if(!cm)throw Error('comment');const a=db.addPdfAnnotation({articleId:101,page:4,type:'CommentAnchor',articleCommentId:cm.id,anchorJson:{selectedText:'test',rects:[{x:.2,y:.4,width:.25,height:.04}],coordinateSystem:'page-normalized-top-left-v1'}});if(!a)throw Error('anchor');}''')
   page.on('console',lambda m:print('BROWSER',m.type,m.text[:250],flush=True) if m.type=='error' else None)
   with page.expect_download(timeout=35000) as dl:page.locator('#rc4SavePdf').click()
   path=pathlib.Path(dl.value.path());out=pathlib.Path(tempfile.gettempdir())/'rc4-annotated.pdf';out.write_bytes(path.read_bytes())
   with fitz.open(out) as pdf:
    ann=[(i,a.type[1],a.info.get('content')) for i,pg in enumerate(pdf) for a in pg.annots() or []];print('EXPORTED',ann,flush=True);assert len(ann)>=6,ann;assert pdf[0].get_text().strip();assert any('نظر آزمایشی' in str(a) for a in ann),ann
   assert not errs,errs
   # Final version: panel is opt-in, thumbnails and exact anchors, timer reset preserving history.
   page.locator('#bookmarkBtn').click();assert page.locator('#bookmarkBtn').get_attribute('aria-pressed')=='true' or page.locator('#bookmarkBtn').get_attribute('aria-pressed')=='false'
   old=page.locator('#bookmarkBtn').get_attribute('aria-pressed');page.locator('#bookmarkBtn').click();assert page.locator('#bookmarkBtn').get_attribute('aria-pressed')!=old
   page.locator('.rc4-more > summary').click();page.get_by_role('button',name='Show pages',exact=True).click();page.locator('.rc4-more > summary').click();assert page.locator('#rc3Thumbnails button').count()==4
   page.locator('#rc3Thumbnails button[data-page="4"]').click();page.wait_for_function('document.querySelector("#currentPage").value==="4"');page.wait_for_function('document.querySelector("#bookmarkBtn").disabled===false');assert page.locator('#rc3Thumbnails [aria-current=page]').get_attribute('data-page')=='4'
   page.locator('#rc101Search').click();page.locator('[data-bs-target="#panel-comments"]').click();assert page.locator('[data-anchor-id]').count()>0
   page.locator('[data-anchor-id]').filter(has_text='نظر آزمایشی').get_by_role('button',name='Go to text').click();page.locator('.rc5-anchor-focus').wait_for(state='visible',timeout=5000)
   page.locator('#panelCloseBtn').click();assert page.locator('.reader-body').evaluate('e=>e.classList.contains("panel-closed")')
   page.wait_for_timeout(1300);page.get_by_role('button',name='Reset',exact=True).click();page.locator('.rc102-reset-dialog').get_by_role('button',name='Restart',exact=True).click();assert page.locator('.reader-session-value').inner_text()=='00:00:00';assert page.evaluate('sasActivity.sessions().some(s=>s.endedAt)');page.wait_for_timeout(1300);page.get_by_role('button',name='Pause',exact=True).click();assert page.evaluate('new Set(sasActivity.sessions().map(s=>s.sessionId)).size')>=2
   page.locator('[data-tool=select]').click();page.locator('.rc4-more > summary').click();page.get_by_label('Page layout').select_option('continuous');page.locator('.rc4-more > summary').click();page.wait_for_timeout(600);page.evaluate('''()=>{const c=document.getElementById('pdfContainer');const slot=document.querySelector('.rc3-page-slot[data-page="3"]');c.scrollTop=slot.offsetTop-c.offsetTop+5;}''');page.wait_for_timeout(850)
   # Confirm visible continuous pages have a real selectable text layer, including previews.
   assert page.locator('.rc3-page-slot .pdf-text-layer span').count()>0
   page.screenshot(path=str(pathlib.Path(__file__).resolve().parents[1]/'qa-artifacts/reader-desktop.png'));page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(400);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');page.screenshot(path=str(pathlib.Path(__file__).resolve().parents[1]/'qa-artifacts/reader-mobile.png'));return 'native marks, pointer drawing, real annotated PDF, original text retained'
  finally:c.close()
 check('Release annotations, export, bookmarks, comment anchors and timer reset',rc4)
 def layout_and_themes():
  c,page,errs=get('/fixture-reader')
  try:
   page.set_viewport_size({'width':1650,'height':900});page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000)
   bar=page.locator('.reader-toolbar').bounding_box();box=page.locator('#pdfContainer').bounding_box();assert bar['height']<110,(bar,box);assert box['y']+box['height']>=899;assert box['width']>=1150;assert page.locator('#readerPanel').is_visible();assert page.locator('#readerTimerReset').is_visible();assert page.locator('#rc3Thumbnails').count()==0
   page.locator('.rc4-more>summary').click();picker=page.locator('#rc101Theme');assert picker.count()==1
   checked=[]
   for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
    picker.select_option(theme);page.wait_for_timeout(350);assert page.locator('html').get_attribute('data-theme')==theme
    vals=page.evaluate(r'''()=>{const bar=document.querySelector('.reader-toolbar'),button=document.querySelector('#readerTimerReset');const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);const lum=s=>rgb(s).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);const a=lum(getComputedStyle(bar).backgroundColor),b=lum(getComputedStyle(button).color);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}''');print('THEME',theme,vals,page.evaluate('''()=>[getComputedStyle(document.querySelector('.reader-toolbar')).backgroundColor,getComputedStyle(document.querySelector('#readerTimerReset')).color]'''),flush=True);assert vals>=4.5,(theme,vals);checked.append([theme,round(vals,2)])
   picker.select_option('midnight');page.locator('.rc4-more>summary').click();page.screenshot(path=str(r/'qa-artifacts/reader-dark.png'))
   page.locator('#rc101Pages').click();assert page.locator('#rc3Thumbnails button').count()==4;page.locator('#rc101Pages').click();assert page.locator('#rc3Thumbnails').count()==0
   page.locator('#fitWidth').click();page.wait_for_timeout(600);page.evaluate('document.querySelector("#pdfContainer").scrollTop+=240');page.wait_for_timeout(600)
   def pos():return page.evaluate('''()=>{let a=document.querySelector('#pdfStage').getBoundingClientRect(),c=document.querySelector('#pdfContainer').getBoundingClientRect();return {page:+document.querySelector('#currentPage').value,y:(c.top+c.height/2-a.top)/a.height}}''')
   before=pos();page.locator('#zoomOut').click();page.wait_for_timeout(900);after=pos();assert before['page']==after['page'];assert abs(before['y']-after['y'])<.08,(before,after)
   assert not errs,errs
   return {'toolbarHeight':round(bar['height'],1),'workspaceHeight':round(box['height'],1),'contrast':checked,'zoomBefore':before,'zoomAfter':after}
  finally:c.close()
 check('Compact full-height layout, eight themes and zoom anchor',layout_and_themes)
 def mobile_fa():
  c,page,errs=get('/fixture-reader-fa')
  try:
   page.set_viewport_size({'width':390,'height':844});page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);page.evaluate('settings.setTheme("ocean")');page.locator('#fitWidth').click();page.wait_for_timeout(500)
   assert page.locator('html').get_attribute('dir')=='rtl';assert page.locator('#readerTimerReset').is_visible();assert page.locator('#readerPanel').is_hidden();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');box=page.locator('#pdfContainer').bounding_box();assert box['y']+box['height']>=843
   page.locator('.reader-mobile-controls button').nth(0).click();assert page.locator('#readerEditGroup').is_visible();page.locator('.reader-mobile-controls button').nth(3).click();assert page.locator('#readerFileGroup').is_visible() and page.locator('#readerEditGroup').is_hidden();page.locator('.reader-mobile-controls button').nth(3).click();page.screenshot(path=str(r/'qa-artifacts/reader-mobile-fa.png'));assert not errs,errs;return {'workspaceHeight':round(box['height'],1),'resetLabel':page.locator('#readerTimerReset').get_attribute('aria-label')}
  finally:c.close()
 check('Persian RTL mobile and reset visibility',mobile_fa)
 def home_hover():
  c,page,errs=get('/fixture-home')
  try:
   page.set_viewport_size({'width':1440,'height':850});page.evaluate('document.documentElement.dataset.animations="full"');page.wait_for_timeout(500);cards=page.locator('#how [data-how-step]');assert cards.count()==5;assert page.locator('#rc3HowDetail').count()==0;assert cards.first.evaluate('el=>el.tagName')=='ARTICLE'
   page.mouse.move(0,0);base=cards.first.bounding_box();cards.first.hover();page.wait_for_timeout(280);hover=cards.first.bounding_box();assert hover['y']<base['y']-3 and hover['width']>base['width'],(base,hover);page.screenshot(path=str(r/'qa-artifacts/home-hover.png'));page.mouse.move(0,0);page.wait_for_timeout(280);assert abs(cards.first.bounding_box()['y']-base['y'])<1;page.emulate_media(reduced_motion='reduce');cards.first.hover();page.wait_for_timeout(100);assert cards.first.evaluate('e=>getComputedStyle(e).transform')=='none';return {'hoverLiftPx':round(base['y']-hover['y'],2),'hoverWidthIncreasePx':round(hover['width']-base['width'],2)}
  finally:c.close()
 check('Five homepage cards: hover only and reduced motion',home_hover)
 def dashboard_v103():
  c,page,errs=get('/fixture-dashboard-time')
  try:
   page.wait_for_function('document.querySelectorAll("[data-report-tab]").length===7',timeout=12000);assert page.locator('#advancedAnalytics').get_attribute('open') is not None
   assert page.evaluate('Chart.getChart("trendChart").data.datasets[0].data.at(-1)')==2
   page.locator('[data-report-tab=reading]').click();page.wait_for_function('Chart.getChart(document.querySelector("[data-section=reading] canvas"))!=null');assert page.locator('[data-section=reading] .matra-kpi-number').first.inner_text()=='2'
   page.evaluate('sasActivity.discardSession("u-01",101,"real-demo");window.dispatchEvent(new StorageEvent("storage",{key:sasActivity.contractKey}));');page.wait_for_function('document.querySelector("[data-section=reading] .matra-kpi-number")?.textContent==="0"');assert page.evaluate('sasActivity.records().some(r=>r.userId==="u-02"&&r.seconds===600)')
   assert page.locator('[data-report-tab=reading]').get_attribute('aria-pressed')=='true'
   page.locator('[data-report-tab=calendar]').click();assert page.locator('.matra-calendar-title').is_visible()
   page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(400);assert page.locator('[data-report-tab=calendar]').is_visible();assert not errs,errs
   page.screenshot(path=str(r/'qa-artifacts/dashboard-mobile.png'));return 'default open, lazy chart, 7 distinct tabs, discard recomputes analysis, mobile calendar'
  finally:c.close()
 check('Release dashboard analytics',dashboard_v103)
 def discard_timer():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);page.wait_for_timeout(1500)
   page.locator('#readerTimerReset').click();dlg=page.locator('.rc102-reset-dialog');assert dlg.is_visible();assert dlg.bounding_box()['width']<=420;dlg.get_by_role('button',name='Restart').click();page.wait_for_timeout(1800)
   page.locator('#readerTimerReset').click();assert page.evaluate('sasActivity.sessions().length')>=2;dlg.locator('input[value=discard]').check();dlg.get_by_role('button',name='Restart').click();assert page.evaluate('sasActivity.sessions().length')==1;assert page.evaluate('sasActivity.sessions()[0].endedAt!=null');assert not errs,errs
   return 'keep then discard only current timer session'
  finally:c.close()
 check('Reset timer: preserve and discard modes',discard_timer)
 def real_comment_and_text():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);page.locator('.rc4-more>summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more>summary').click();page.locator('#fitPage').click();page.wait_for_timeout(700)
   page.locator('[data-tool=text]').click();box=page.locator('#pdfCanvas').bounding_box();x=box['x']+box['width']*.26;y=box['y']+box['height']*.37;page.mouse.click(x,y);page.locator('.rc102-editor textarea').fill('test position');page.locator('.rc102-editor [type=submit]').click();mark=page.locator('.rc102-page-text').filter(has_text='test position').first;mark.wait_for(state='visible');actual=mark.bounding_box();assert abs(actual['x']-x)<8 and abs(actual['y']-y)<8,(actual,x,y)
   page.mouse.move(x+4,y+4);page.mouse.down();page.mouse.move(x+40,y+20,steps=8);page.mouse.up();assert page.evaluate('db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text==="test position").anchorJson.rects[0].x')>.26
   page.locator('[data-tool=select]').click();page.keyboard.press('Control+a');page.wait_for_function('window.__matraAllPdfText?.includes("Synthetic")',timeout=10000);assert page.evaluate('window.__matraAllPdfText.length')>1000
   text=page.evaluate('''()=>{const e=new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:new DataTransfer()});document.dispatchEvent(e);return e.clipboardData.getData('text/plain')}''');assert len(text)>1000;page.keyboard.press('Escape')
   page.evaluate('''()=>{const s=[...document.querySelectorAll('#pdfTextLayer span')].find(x=>x.textContent.trim().length>15);const r=document.createRange();r.selectNodeContents(s);getSelection().removeAllRanges();getSelection().addRange(r)}''');page.locator('#commentSelBtn').click();scope=page.locator('dialog.sas-permission-dialog');
   if scope.count():scope.locator('select').select_option('');scope.locator('.btn-primary').click()
   editor=page.locator('.rc102-editor');editor.wait_for(state='visible');assert editor.bounding_box()['width']<=340;editor.locator('textarea').fill('Real anchored note');editor.locator('[type=submit]').click();assert page.evaluate('db.data.articleComments.some(c=>c.content==="Real anchored note")');assert page.locator('.rc6-comment-pin').count()>0
   pin=page.locator('.rc6-comment-pin').last;pin.click();page.locator('.rc102-editor').wait_for(state='visible');assert page.locator('.rc102-editor textarea').input_value()=='Real anchored note';page.screenshot(path=str(r/'qa-artifacts/comment-popover.png'));page.keyboard.press('Escape');assert not errs,errs
   return 'actual click position, drag, select all, synthetic clipboard event, compact real comment and pin'
  finally:c.close()
 check('Reader text position and actual comment interaction',real_comment_and_text)
 def exact_find_and_select():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000)
   page.locator('.rc4-more>summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more>summary').click()
   page.locator('#rc101Search').click();page.locator('#searchText').fill('invented');page.wait_for_selector('.rc103-search-match.is-current',timeout=15000)
   found=page.locator('.rc103-search-hit');match_count=found.count();assert match_count>4
   assert found.first.locator('mark').inner_text()=='invented';active=page.locator('.rc103-search-match.is-current').first.bounding_box();line=page.locator('#pdfTextLayer span').filter(has_text='This is an invented document').first.bounding_box();assert active['width']<line['width']*.45,(active,line)
   start=page.locator('#searchCount').inner_text();page.locator('#searchNext').click();page.wait_for_function('(s)=>document.querySelector("#searchCount").textContent!==s',arg=start);page.wait_for_selector('.rc103-search-match.is-current');assert page.locator('.rc103-search-hit.is-current').count()==1
   page.screenshot(path=str(r/'qa-artifacts/exact-search.png'));page.locator('#searchText').fill('');page.wait_for_timeout(400);assert page.locator('#searchLayer').count()==0
   page.locator('#panelCloseBtn').click();page.locator('#fitPage').click();page.wait_for_timeout(600);page.locator('[data-tool=text]').click();box=page.locator('#pdfCanvas').bounding_box();x=box['x']+box['width']*.31;y=box['y']+box['height']*.34;page.mouse.click(x,y);page.locator('.rc102-editor textarea').fill('Move in Select');page.locator('.rc102-editor [type=submit]').click();mark=page.locator('.rc102-page-text').filter(has_text='Move in Select').first;mark.wait_for(state='visible');page.locator('[data-tool=select]').click();before=mark.bounding_box();page.mouse.move(before['x']+3,before['y']+3);page.mouse.down();page.mouse.move(before['x']+48,before['y']+20,steps=8);page.mouse.up();after=mark.bounding_box();assert after['x']>before['x']+30,(before,after)
   page.locator('#rc6PanelBtn').click();page.locator('[data-bs-target="#panel-highlights"]').click();row=page.locator('.rc103-mark-card').filter(has_text='Move in Select');row.get_by_role('button',name='Edit appearance').click();d=page.locator('.rc103-style-dialog');assert d.is_visible();d.locator('input[type=color]').fill('#ff0000');d.get_by_role('button',name='Save').click();assert page.evaluate('db.data.pdfAnnotations.some(a=>a.anchorJson?.style?.text==="Move in Select"&&a.anchorJson.style.color==="#ff0000")');assert not errs,errs
   page.wait_for_timeout(350);row.wait_for(state='visible');page.screenshot(path=str(r/'qa-artifacts/marks.png'));return {'matches':match_count,'wordWidth':active['width'],'lineWidth':line['width'],'dragPx':after['x']-before['x']}
  finally:c.close()
 check('Exact search, selected text mark drag and per-mark style',exact_find_and_select)
 def new_controls():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000)
   page.locator('#readerTimerHelp').click();assert page.locator('#readerTimerHelpPanel').is_visible();page.locator('#readerTimerHelpPanel select').select_option('10');assert page.evaluate('JSON.parse(localStorage.getItem("matra_reader_timer_preferences:u-01")).idle')==10;page.locator('#readerTimerHelp').click();assert not page.locator('#readerTimerHelpPanel').is_visible()
   page.locator('#rc101Search').click();side=page.locator('.reader-body').get_attribute('data-panel-side');page.locator('#readerPanelSide').click();assert page.locator('.reader-body').get_attribute('data-panel-side')!=side;page.locator('#panelCloseBtn').click()
   page.locator('.rc4-more>summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more>summary').click();page.locator('#fitPage').click();page.wait_for_timeout(700)
   page.locator('[data-tool=text]').click();box=page.locator('#pdfCanvas').bounding_box();page.mouse.click(box['x']+box['width']*.3,box['y']+box['height']*.4);page.locator('.rc102-editor textarea').fill('Release text');page.locator('.rc102-editor [type=submit]').click();page.locator('[data-tool=select]').click();mark=page.locator('.rc102-page-text').filter(has_text='Release text').first;mark.click(position={'x':3,'y':3});bar=page.locator('#readerTextActions');assert bar.is_visible();width=page.evaluate('db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text==="Release text").anchorJson.style.width');bar.get_by_role('button',name='Increase text size').click();assert page.evaluate('db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text==="Release text").anchorJson.style.width')>width
   page.keyboard.press('Control+z');assert abs(page.evaluate('db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text==="Release text").anchorJson.style.width')-width)<.00001
   bar.get_by_role('button',name='Delete text').click();assert mark.count()==0
   page.locator('#pdfContainer').focus();page.keyboard.press('Control+a');page.wait_for_function('window.__matraAllPdfText?.includes("Synthetic")');assert 'Search PDF' not in page.evaluate('window.__matraAllPdfText');page.keyboard.press('Escape')
   page.screenshot(path=str(r/'qa-artifacts/release-reader.png'));assert not errs,errs
   return 'panel side, timer help and scoped prefs, persistent selection, resize, undo, delete, PDF-only text'
  finally:c.close()
 check('Release reader controls',new_controls)

 def admin_responsive():
  uid=next(u['id'] for u in data['users'] if 'Administrator' in u['roles']);bodyhtml=body('Pages/Admin/Dashboard/Index.cshtml');shell='<div class="app-shell"><aside class="app-sidebar" aria-label="Test sidebar"></aside><div class="app-main"><main class="app-content">'+bodyhtml+'</main></div></div>';fixtures['/fixture-admin-full']=fixture(shell,uid,chart+['js/features/admin-dashboard.js','js/features/activity-dashboard.js'],lang='fa');c,page,errs=get('/fixture-admin-full')
  try:
   page.wait_for_function('document.querySelector("#adminStudentCount").textContent!=="—"');widths=[]
   for width in [320,390,768,1024,1366,1920,2560]:
    page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(100);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),width
    boxes=page.locator('.admin-overview-kpis .kpi-compact').evaluate_all('es=>es.map(e=>{let b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}})');assert len(boxes)==3
    if width>=1366:assert max(b['y'] for b in boxes)-min(b['y'] for b in boxes)<2 and max(b['w'] for b in boxes)-min(b['w'] for b in boxes)<2,boxes
    widths.append(width)
   page.set_viewport_size({'width':1650,'height':900});page.evaluate('settings.setTheme("midnight")');page.wait_for_timeout(1200);page.screenshot(path=str(r/'qa-artifacts/admin-dashboard-dark.png'));assert not errs,errs;return widths
  finally:c.close()
 check('Admin dashboard grid at seven viewport widths',admin_responsive)
 def dashboard_theme_cards():
  c,page,errs=get('/fixture-dashboard')
  try:
   page.wait_for_selector('.welcome-banner');page.set_viewport_size({'width':1440,'height':900});observed=[]
   for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
    page.evaluate('(t)=>settings.setTheme(t)',theme);page.wait_for_timeout(180)
    colors=page.locator('.kpi-grid > .stat-card').evaluate_all('es=>es.map(e=>getComputedStyle(e).backgroundColor)');assert len(set(colors))>=3,(theme,colors);observed.append([theme,colors]);
   page.evaluate('settings.setTheme("midnight")');page.wait_for_timeout(1000);page.screenshot(path=str(r/'qa-artifacts/researcher-dashboard-dark.png'));page.evaluate('settings.setTheme("classic")');page.wait_for_timeout(1000);page.screenshot(path=str(r/'qa-artifacts/researcher-dashboard-light.png'));assert not errs,errs
   return observed
  finally:c.close()
 check('Dashboard semantic surfaces across eight themes',dashboard_theme_cards)
 def toolbar_widths():
  c,page,errs=get('/fixture-reader')
  try:
   page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);observed=[]
   for width in [320,390,430,768,1024,1200,1280,1366,1920,2560]:
    page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(200);box=page.locator('.reader-toolbar').bounding_box();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),width;observed.append([width,round(box['height'],1)]);
   page.set_viewport_size({'width':1280,'height':800});page.wait_for_timeout(350);page.screenshot(path=str(r/'qa-artifacts/toolbar-desktop.png'));assert not errs,errs
   return observed
  finally:c.close()
 check('Reader toolbar responsive widths',toolbar_widths)

 def text_long_line():
  c,page,errs=get('/fixture-reader')
  try:
   page.set_viewport_size({'width':1650,'height':950});page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000)
   assert page.locator('#readerPanel').is_visible();page.locator('#panelCloseBtn').click()
   page.locator('.rc4-more>summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more>summary').click();page.locator('#fitPage').click();page.wait_for_timeout(700)
   long=('A long research annotation with small font that fits on one single line. '+'Evidence and methodology. '*3).strip()
   page.locator('[data-tool=text]').click();box=page.locator('#pdfCanvas').bounding_box();page.mouse.click(box['x']+box['width']*.06,box['y']+box['height']*.40)
   page.locator('.rc102-editor textarea').fill(long);page.locator('.rc102-editor [type=submit]').click();page.locator('[data-tool=select]').click()
   mark=page.locator('.rc102-page-text').filter(has_text='A long research annotation').first;mark.click(position={'x':3,'y':3});bar=page.locator('#readerTextActions');bar.wait_for(state='visible')
   old=page.evaluate('(t)=>db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text===t).anchorJson.rects[0].width',long)
   field=bar.locator('input[type=number]');field.fill('3');field.press('Tab');page.wait_for_timeout(200)
   new=page.evaluate('(t)=>db.data.pdfAnnotations.find(a=>a.anchorJson?.style?.text===t).anchorJson.rects[0].width',long);assert abs(new-old)<1e-6,(new,old)
   bar.get_by_role('button',name='Fit on one line').click();page.wait_for_timeout(300)
   details=mark.evaluate('e=>({font:parseFloat(getComputedStyle(e).fontSize),text:e.childNodes[0].textContent,height:e.offsetHeight,width:e.offsetWidth,scrollHeight:e.scrollHeight})')
   assert details['font']<7 and '\n' not in details['text'],details
   assert details['scrollHeight']<=details['height']+2,details
   page.screenshot(path=str(r/'qa-artifacts/reader-small-text.png'))
   with page.expect_download(timeout=35000) as dl:page.locator('#rc4SavePdf').click()
   with fitz.open(dl.value.path()) as doc: assert doc.page_count==4 and sum(len(list(pg.annots() or [])) for pg in doc)>0
   assert not errs,errs
   return details
  finally:c.close()
 check('v120 long single-line text and independent font size with PDF export',text_long_line)
 def categories_edit():
  uid=next(u['id'] for u in data['users'] if 'Administrator' in u['roles']);fixtures['/fixture-categories']=fixture(body('Pages/Admin/Categories/Index.cshtml'),uid,['js/features/admin-categories.js']);c,page,errs=get('/fixture-categories')
  try:
   page.wait_for_function('document.querySelectorAll("#categoriesTableBody tr").length>1')
   page.locator('#categoriesTableBody button').first.click();modal=page.locator('#categoryModal');modal.wait_for(state='visible');assert modal.locator('#categoryName').input_value()
   modal.locator('#categoryName').fill('Acceptance test category');modal.get_by_role('button',name='Save',exact=True).click();modal.wait_for(state='hidden');assert page.get_by_text('Acceptance test category',exact=True).is_visible()
   page.locator('#categoriesTableBody tr').filter(has_text='Acceptance test category').get_by_role('button',name='Edit').click();modal.wait_for(state='visible');modal.locator('#categoryName').fill('   ');modal.get_by_role('button',name='Save',exact=True).click();assert modal.is_visible();modal.get_by_role('button',name='Cancel',exact=True).click();modal.wait_for(state='hidden')
   assert page.evaluate("""()=>{const id=db.data.categories[0].id;db.setCurrentUser('u-01');return db.createCategory('Denied')===null && db.updateCategory(id,'Denied')===false && db.toggleCategoryStatus(id)===false;}""")
   assert not errs,errs;return 'Edit modal opens, saves; blank rejected; researcher cannot mutate categories'
  finally:c.close()
 check('v120 category Edit and role guards',categories_edit)
 def replay_chart():
  c,page,errs=get('/fixture-dashboard-time')
  try:
   page.wait_for_selector('[data-report-tab=reading]');page.evaluate('document.documentElement.dataset.animations="full"')
   page.locator('[data-report-tab=reading]').click();page.wait_for_function('Chart.getChart(document.querySelector("[data-section=reading] canvas"))!=null')
   page.evaluate("""()=>{const chart=Chart.getChart(document.querySelector('[data-section=reading] canvas'));chart.__resetCount=0;const reset=chart.reset.bind(chart);chart.reset=()=>{chart.__resetCount++;return reset()};}""")
   page.locator('[data-report-tab=overview]').click();page.wait_for_timeout(150);page.locator('[data-report-tab=reading]').click();page.wait_for_timeout(300)
   assert page.evaluate('Chart.getChart(document.querySelector("[data-section=reading] canvas")).__resetCount')==1
   page.locator('[data-report-tab=reading]').click();page.wait_for_timeout(100);assert page.evaluate('Chart.getChart(document.querySelector("[data-section=reading] canvas")).__resetCount')==1
   page.evaluate('document.documentElement.dataset.animations="off"');page.locator('[data-report-tab=overview]').click();page.wait_for_timeout(150);page.locator('[data-report-tab=reading]').click();page.wait_for_timeout(150);assert page.evaluate('Chart.getChart(document.querySelector("[data-section=reading] canvas")).__resetCount')==1
   assert not errs,errs;return 'one replay on re-entry, no replay on same tab or animations off'
  finally:c.close()
 check('v120 chart replay and motion preference',replay_chart)

 def supplementary_reports():
  admin=next(u['id'] for u in data['users'] if 'Administrator' in u['roles']);observed=[]
  for name,prefix in [('users','users'),('articles','articles'),('studies','studies'),('collaboration','collab')]:
   path='/v120-report-'+name;fixtures[path]=fixture(body(f'Pages/Admin/Reports/{name.title()}.cshtml'),admin,chart+[f'js/features/admin-report-{name}.js']);c,page,errs=get(path)
   try:
    page.wait_for_function(f'document.querySelector("#{prefix}Kpis").children.length>0');page.wait_for_selector(f'#{prefix}StatTable table');page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(300)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),name
    for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
     page.evaluate('(t)=>settings.setTheme(t)',theme);page.wait_for_timeout(120)
     palette=page.locator('.report-kpi').evaluate_all('es=>es.map(e=>getComputedStyle(e).backgroundColor)');assert len(set(palette))>=4,(name,theme,palette)
    page.set_viewport_size({'width':1600,'height':900});page.wait_for_timeout(100)
    sizes=page.locator('.report-kpi').evaluate_all('es=>es.map(e=>Math.round(e.getBoundingClientRect().width))');assert len(set(sizes))>=2,(name,sizes)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),name
    if name=='articles': page.screenshot(path=str(r/'qa-artifacts/articles-report-dark.png'))
    assert not errs,(name,errs);observed.append(name+' / eight themes / two widths')
   finally:c.close()
  return observed
 check('v120 supplemental four admin report components',supplementary_reports)
 def supplementary_home():
  start=home.index('<section',home.index('<!-- ===== 04.'));end=home.index('<!-- ===== 05.');fixtures['/v120-home-features']=fixture(home[start:end],owner,['js/features/home.js']);c,page,errs=get('/v120-home-features')
  try:
   assert page.locator('.feature-card').count()==8
   for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
    page.evaluate('(t)=>settings.setTheme(t)',theme);page.wait_for_timeout(260);colors=page.locator('.feature-icon').evaluate_all('es=>es.map(e=>getComputedStyle(e).backgroundColor)');assert len(set(colors))>=6,(theme,colors)
   assert not errs,errs;return '8 feature cards / 8 themes, at least 6 different icon surfaces per theme'
  finally:c.close()
 check('v120 supplemental homepage color differentiation',supplementary_home)
 def supplementary_supervisor():
  uid=next(u['id'] for u in data['users'] if u['isActive'] and 'Supervisor' in u['roles']);source=(r/'Pages/Supervisor/Reviews/Index.cshtml').read_text();inline=(www/'js/features/supervisor-dashboard.js').read_text();path='/v120-supervisor';fixtures[path]=fixture(body('Pages/Supervisor/Reviews/Index.cshtml'),uid,chart+['js/core/account-ui.js','js/features/activity-dashboard.js'], '<script>'+inline+'</script>');c,page,errs=get(path)
  try:
   page.wait_for_function('document.querySelector("#supReviews").textContent!=="—"');expected=page.evaluate('db.getReviewGrantsForSupervisor(db.getCurrentUserId()).length');assert int(page.locator('#supReviews').inner_text())==expected
   page.locator('#reviewsFilter').select_option('summary');assert page.locator('#grantsBody a').count()==page.evaluate('db.getReviewGrantsForSupervisor(db.getCurrentUserId()).filter(g=>g.canViewSummary).length')
   assert int(page.locator('#supActiveGrantsHero').inner_text())==expected
   assert page.locator('.permission-mix-row').count()==3
   assert page.locator('#supervisorReadyList a').count()==page.evaluate('db.getReviewGrantsForSupervisor(db.getCurrentUserId()).filter(g=>g.canViewSummary).map(g=>db.getGrantById(g.id)).filter(g=>g&&!g.articleDeleted&&g.revisions.length&&!g.feedbacks.some(f=>!f.isRetracted&&f.summaryRevisionId===g.revisions[0].id)).slice(0,6).length')
   assert page.locator('#supervisorFeedbackList a').count()==min(6,int(page.locator('#supFeedback').inner_text()))
   assert page.locator('[data-i18n="sup.overview.1"]').inner_text()=='Review workspace overview'
   page.evaluate('settings.setTheme("midnight")');page.wait_for_timeout(200);page.screenshot(path=str(r/'qa-artifacts/supervisor-dark.png'))
   page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(300);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errs,errs;return f'{expected} authorized grants, summary filter and mobile'
  finally:c.close()
 check('v120 supplemental supervisor review dashboard',supplementary_supervisor)

 def new_year_heatmap():
  c,page,errs=get('/analytics-researcher')
  try:
   page.locator('[data-report-tab=calendar]').click();page.get_by_role('button',name='Year view',exact=True).click();cells=page.locator('.matra-annual-heatmap button');n=cells.count();assert n in [365,366],n
   first=cells.first.get_attribute('data-date');cells.first.click();assert page.locator('.matra-calendar-grid [aria-pressed=true]').get_attribute('data-date')==first
   assert not errs,errs;return f'{n} dates, day drilldown'
  finally:c.close()
 check('v140 calendar year heatmap and day drilldown',new_year_heatmap)
 def new_text_resize():
  c,page,errs=get('/fixture-reader')
  try:
   page.set_viewport_size({'width':1650,'height':950});page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=15000);page.locator('#panelCloseBtn').click();page.locator('.rc4-more>summary').click();page.get_by_label('Page layout').select_option('single');page.locator('.rc4-more>summary').click();page.locator('#fitPage').click();page.wait_for_timeout(700)
   page.locator('[data-tool=text]').click();box=page.locator('#pdfCanvas').bounding_box();page.mouse.click(box['x']+box['width']*.10,box['y']+box['height']*.40);page.locator('.rc102-editor textarea').fill('A long line of research annotation with enough words for width testing.');page.locator('.rc102-editor [type=submit]').click();page.locator('[data-tool=select]').click();mark=page.locator('.rc102-page-text').filter(has_text='A long line').first;mark.click(position={'x':3,'y':3});bar=page.locator('#readerTextActions');bar.wait_for(state='visible');bar.get_by_role('button',name='Fit on one line').click();page.wait_for_timeout(200)
   field=bar.locator('input[type=number]');field.fill('55');field.press('Tab');page.wait_for_timeout(300);assert '\n' not in mark.inner_text()
   before=mark.bounding_box()['width'];handle=page.locator('.reader-text-resize[data-edge=end]');h=handle.bounding_box();page.mouse.move(h['x']+h['width']/2,h['y']+h['height']/2);page.mouse.down();page.mouse.move(h['x']-min(60,before*.15),h['y']+h['height']/2,steps=8);page.mouse.up();page.wait_for_timeout(300);after=mark.bounding_box()['width'];assert after<before-5,(before,after);assert '\n' not in mark.inner_text();assert not errs,errs;return {'widthBefore':before,'widthAfter':after}
  finally:c.close()
 check('v140 text handle and persistent single-line mode',new_text_resize)

 def final_dashboard_fixes():
  c,page,errs=get('/analytics-researcher')
  try:
   page.set_viewport_size({'width':1440,'height':900});page.locator('[data-report-tab=reading]').click();btn=page.get_by_role('button',name='Import sample reading history');assert btn.is_visible();assert btn.bounding_box()['height']<60;assert 'matra-reading-actions' in btn.locator('xpath=..').get_attribute('class')
   plot=page.locator('[data-section=reading] .matra-analysis-card').first;assert plot.locator('canvas').count()==1
   guide=plot.locator('.matra-chart-help');height=plot.bounding_box()['height'];guide.hover();assert page.locator('.matra-context-tip').is_visible();assert 'Active reading time' in page.locator('.matra-context-tip').inner_text();assert abs(plot.bounding_box()['height']-height)<2;page.mouse.move(0,0);assert page.locator('.matra-context-tip').count()==0
   page.locator('[data-report-tab=sharing]').click();graph=page.locator('[data-section=sharing] .matra-network-card');assert graph.is_visible();g=graph.locator('.matra-network-node').first;g.hover();assert page.locator('.matra-context-tip').is_visible();assert g.get_attribute('aria-label')==page.locator('.matra-context-tip').inner_text();page.mouse.move(0,0);assert page.locator('.matra-context-tip').count()==0;g.click();assert graph.locator('details[open]').count()==1
   chart=page.locator('[data-section=sharing] canvas').first;assert chart.bounding_box()['width']>=graph.bounding_box()['width']*.85
   page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');assert not errs,errs
   return 'compact import, hover guide without resizing, personal graph, full-width chart, mobile'
  finally:c.close()
 check('v141 final dashboard interaction',final_dashboard_fixes)
 def final_admin_graph():
  c,page,errs=get('/analytics-admin')
  try:
   page.locator('[data-report-tab=sharing]').click();graph=page.locator('.matra-network-card');assert graph.is_visible();assert graph.locator('.matra-network-node').count()==5
   actual=graph.locator('.matra-network-aggregate strong').all_inner_texts();expected=page.evaluate("""()=>{const d=db.data,active=new Map(d.users.filter(u=>u.isActive&&u.roles.includes('Student')).map(u=>[u.id,u])),a=new Map(d.articles.filter(x=>!x.isDeleted).map(x=>[x.id,x])),v=[0,0,0,0,0];for(const s of d.articleShares){const art=a.get(s.articleId);if(!art||s.revokedAt||!active.has(art.ownerUserId)||!active.has(s.recipientUserId))continue;v[(active.get(art.ownerUserId).roles.includes('Supervisor')?2:0)+(active.get(s.recipientUserId).roles.includes('Supervisor')?1:0)]++;}v[4]=d.studyReviewGrants.filter(g=>!g.revokedAt&&active.get(g.supervisorUserId)?.roles.includes('Supervisor')&&d.userStudies.some(st=>st.id===g.userStudyId&&db.studyAccessState(st)==='valid')).length;return v;}""");assert list(map(int,actual))==expected,(actual,expected)
   g=graph.locator('.matra-network-node').first;g.hover();assert page.locator('.matra-context-tip').is_visible();assert 'Researcher' in page.locator('.matra-context-tip').inner_text();page.mouse.move(0,0);assert page.locator('.matra-context-tip').count()==0;assert not errs,errs
   return {'aggregateCounts':expected,'privateUserNames':False}
  finally:c.close()
 check('v141 admin aggregate graph',final_admin_graph)
 def final_auth_colors():
  c,page,errs=get('/fixture-auth')
  try:
   assert page.locator('.auth-home-link[asp-page="/Index"]').count()==1
   for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
    page.evaluate('(theme)=>settings.setTheme(theme)',theme);page.wait_for_timeout(100)
    backgrounds=page.locator('.demo-choice').evaluate_all('els=>els.map(e=>getComputedStyle(e).backgroundColor)');assert len(set(backgrounds))==3,(theme,backgrounds)
   assert not errs,errs;return 'three role colors across eight themes; home Razor tag present'
  finally:c.close()
 check('v141 auth role colors',final_auth_colors)

 def chart_guides_v143():
  admin=next(u['id'] for u in data['users'] if 'Administrator' in u['roles']); checked=set(); count=0
  def inspect(page, scope, lang):
   nonlocal count
   for button in scope.locator('.matra-chart-help:visible').all():
    key=button.get_attribute('data-guide-key'); assert key
    assert button.evaluate("e=>e.parentElement.classList.contains('matra-chart-heading') && e.previousElementSibling.matches('h3,h4,h5,p')")
    title=button.evaluate('e=>e.previousElementSibling.textContent.trim()'); assert title
    gap=button.evaluate("e=>{const a=e.getBoundingClientRect(),b=e.previousElementSibling.getBoundingClientRect();return Math.min(Math.abs(a.left-b.right),Math.abs(b.left-a.right))}");assert gap<=10,(key,gap)
    button.scroll_into_view_if_needed(); page.mouse.move(0,0); button.hover();tip=page.locator('.matra-chart-guide-tip');assert tip.is_visible(),key
    assert tip.locator('strong').inner_text()==title
    description=tip.locator('span').inner_text();assert len(description)>95,(key,description)
    assert (bool(re.search(r'[\u0600-\u06ff]',description)) if lang=='fa' else bool(re.search('[A-Za-z]{4}',description))),(key,lang,description)
    box=tip.bounding_box();assert box['x']>=0 and box['x']+box['width']<=page.viewport_size['width']+1 and box['y']>=0 and box['y']+box['height']<=page.viewport_size['height']+1,(key,box)
    page.mouse.move(0,0);assert tip.count()==0,key
    checked.add((key,lang));count+=1
  for lang in ['fa','en']:
   for name in ['users','articles','studies','collaboration']:
    path='/guide-'+name+'-'+lang; fixtures[path]=fixture(body(f'Pages/Admin/Reports/{name.title()}.cshtml'),admin,chart+[f'js/features/admin-report-{name}.js'],lang=lang);c,page,errs=get(path)
    try:
     page.wait_for_function('document.querySelectorAll(".chart-card .matra-chart-help").length===document.querySelectorAll(".chart-card canvas").length');page.set_viewport_size({'width':1600,'height':900});inspect(page,page.locator('body'),lang)
     page.evaluate('settings.setTheme("midnight")');page.wait_for_timeout(250);page.set_viewport_size({'width':390,'height':844});inspect(page,page.locator('body'),lang)
     assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2'),(name,lang)
     assert not errs,(name,lang,errs)
     if name=='users' and lang=='fa':
      page.set_viewport_size({'width':1600,'height':900});page.evaluate('settings.setTheme("classic")');page.wait_for_timeout(300);btn=page.locator('[data-guide-key="regTrendChart"]');btn.hover();page.screenshot(path=str(r/'qa-artifacts/chart-guide-fa.png'));page.mouse.move(0,0);btn.focus();assert page.locator('.matra-chart-guide-tip').is_visible();page.keyboard.press('Escape');assert page.locator('.matra-chart-guide-tip').count()==0
    finally:c.close()
   for role,uid in [('researcher','u-01'),('supervisor','u-04'),('admin',admin)]:
    path='/guide-analytics-'+role+'-'+lang;fixtures[path]=fixture(f'<div id="matraActivityAnalytics" data-role="{role}"></div>',uid,chart+['js/features/activity-dashboard.js'],lang=lang);c,page,errs=get(path)
    try:
     page.wait_for_selector('.matra-chart-help');page.set_viewport_size({'width':1280,'height':900});inspect(page,page.locator('body'),lang)
     for tab in page.locator('[data-report-tab]').all():
      if not tab.is_visible():continue
      section=tab.get_attribute('data-report-tab');tab.click();inspect(page,page.locator(f'[data-section="{section}"]'),lang)
     assert not errs,(role,lang,errs)
    finally:c.close()
  return {'guide_language_pairs':len(checked),'hover_checks':count,'keys':sorted({k for k,l in checked})}
 check('v143 chart guides: adjacent, specific, bilingual and responsive',chart_guides_v143)

 b.close()
print(results)
(r/('qa-artifacts/focused-results.json' if os.environ.get('MATRA_TEST_FILTER') else 'qa-artifacts/browser-results.json')).write_text(json.dumps({'scope':'Chromium offline fixture with actual markup and inlined local assets; mock storage and data transport; not full Razor/HTTP','tests':results},ensure_ascii=False,indent=2),encoding='utf-8')
assert all(r['passed'] for r in results)
