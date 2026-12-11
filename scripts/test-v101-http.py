"""Serve the actual versioned browser assets and extracted Reader/Home markup.
This verifies HTTP asset delivery and UI behavior, not Razor compilation."""
import functools, json, mimetypes, pathlib, re, threading, shutil
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1];www=root/'wwwroot';data=json.loads((www/'data/dataset.json').read_text(encoding='utf-8'));out=root/'docs/final-tests';out.mkdir(exist_ok=True)
reader=(root/'Pages/Reader/Index.cshtml').read_text(encoding='utf-8');body=re.sub(r'@\*.*?\*@','',reader[reader.index('<div'):].split('@section')[0],flags=re.S)
# Extract the literal cards and expand only the Razor for-loop, as a component fixture.
home=(root/'Pages/Index.cshtml').read_text(encoding='utf-8');section=home[home.index('<section class="home-features" id="how">'):home.index('<!-- ===== 06. Target Users')];card=re.search(r'<div class="col-md-6 col-lg">.*?</article>\s*</div>',section,re.S).group(0);section=re.sub(r'@for \(int i = 1; i <= 5; i\+\+\)\s*\{.*?\n\s*\}',lambda _:''.join(card.replace('@(i)',str(i)).replace('@i',str(i)) for i in range(1,6)),section,flags=re.S)
core=['translations','language-state','i18n','settings','category-labels','activity-ledger','routes','file-provider','mock-data-service']
class Handler(SimpleHTTPRequestHandler):
 def do_GET(self):
  u=urlparse(self.path);q=parse_qs(u.query)
  if u.path in ['/fixture-reader','/fixture-home']:
   uid=q.get('uid',['u-01'])[0];lang=q.get('lang',['en'])[0];theme=q.get('theme',['classic'])[0];is_reader=u.path=='/fixture-reader';bootstrap='bootstrap.rtl.min.css' if lang=='fa' else 'bootstrap.min.css'
   html=f'<!doctype html><html lang="{lang}" dir="{"rtl" if lang=="fa" else "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/lib/bootstrap/css/{bootstrap}"><link rel="stylesheet" href="/lib/bootstrap-icons/bootstrap-icons.min.css"><link rel="stylesheet" href="/css/fonts.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/site-v101.bundle.css">'+('<link rel="stylesheet" href="/css/pages/reader-workspace-v101.css">' if is_reader else '')+f'<script>localStorage.setItem("sas_theme",{json.dumps(theme)});localStorage.setItem("sas_lang",{json.dumps(lang)});localStorage.setItem("sas_animations","full");window.SAS_BOOT={{uid:{json.dumps(uid)},role:"Student",lang:{json.dumps(lang)}}};</script></head><body>'+''.join(f'<script src="/js/core/{x}.js"></script>' for x in core)+'<script src="/lib/bootstrap/js/bootstrap.bundle.min.js"></script>'
   if is_reader:html+=body+'<script>window.articleId=101;</script><script src="/js/features/pdf-reader-v101.js" defer></script><script src="/js/features/reader-session-v101.js" defer></script>'
   else:html+=section+'<script src="/js/features/home-v101.js"></script>'
   return self.send(html.encode(),'text/html; charset=utf-8')
  if u.path=='/data/registered-users.json':return self.send(json.dumps(data['users']).encode(),'application/json')
  return super().do_GET()
 def send(self,b,m):self.send_response(200);self.send_header('Content-Type',m);self.end_headers();self.wfile.write(b)
 def log_message(self,*args):pass
mimetypes.add_type('text/javascript','.mjs');server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(www)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);ctx=b.new_context(viewport={'width':1650,'height':900},accept_downloads=True);page=ctx.new_page();errors=[];responses={};page.on('pageerror',lambda e:errors.append(str(e)));page.on('response',lambda r:responses.update({urlparse(r.url).path:r.status}))
 def test(name,fn):
  try:detail=fn();results.append({'test':name,'passed':True,'detail':detail});print('PASS',name,detail,flush=True)
  except Exception as e:results.append({'test':name,'passed':False,'detail':str(e),'errors':errors[:]});print('FAIL',name,str(e),flush=True)
 def load(lang='en',theme='midnight'):
  page.goto(base+f'/fixture-reader?lang={lang}&theme={theme}',timeout=15000);page.wait_for_function('document.querySelector("#readerTimerReset")?.disabled===false',timeout=20000)
 def actual_assets():
  load();assert page.locator('[data-reader-release="1.0.1"]').count()==1;assert page.locator('#readerTimerReset').is_visible();assert page.locator('.reader-session-time').count()==1
  for path in ['/css/site-v101.bundle.css','/css/pages/reader-workspace-v101.css','/js/features/pdf-reader-v101.js','/js/features/reader-session-v101.js']:assert responses.get(path)==200,(path,responses.get(path))
  assert page.locator('#readerPanel').is_hidden();assert page.locator('#rc3Thumbnails').count()==0
  assert page.locator('#pdfCanvas').evaluate('c=>c.width>300');assert page.locator('#pdfTextLayer span').count()>0
  box=page.locator('#pdfContainer').bounding_box();bar=page.locator('.reader-toolbar').bounding_box();assert bar['height']<110;assert box['y']+box['height']>=899;assert box['width']>=1640
  page.screenshot(path=str(out/'reader-v101-dark-http.png'));return {'toolbarHeight':round(bar['height'],1),'workspaceHeight':round(box['height'],1),'workspaceWidth':round(box['width'],1),'assets':'HTTP 200'}
 test('Versioned assets, visible reset and full-height workspace',actual_assets)
 def themes():
  page.locator('.rc4-more>summary').click();picker=page.locator('#rc101Theme');assert picker.count()==1
  checked=[]
  for theme in ['classic','lavender','ivory','midnight','graphite','ocean','violet','amoled']:
   picker.select_option(theme);page.wait_for_timeout(350);assert page.locator('html').get_attribute('data-theme')==theme
   vals=page.evaluate('''()=>{const bar=document.querySelector('.reader-toolbar'),button=document.querySelector('#readerTimerReset');const rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number);const lum=s=>rgb(s).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);const a=lum(getComputedStyle(bar).backgroundColor),b=lum(getComputedStyle(button).color);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}''');assert vals>=4.5,(theme,vals);checked.append([theme,round(vals,2)])
  picker.select_option('midnight');page.locator('.rc4-more>summary').click();return checked
 test('All 8 interface themes: icon contrast and selector',themes)
 def zoom():
  page.locator('#rc101Pages').click();assert page.locator('#rc3Thumbnails button').count()==4;page.locator('#rc101Pages').click();assert page.locator('#rc3Thumbnails').count()==0
  page.locator('#fitWidth').click();page.wait_for_timeout(550);page.evaluate('document.querySelector("#pdfContainer").scrollTop+=240');page.wait_for_timeout(500)
  def pos():return page.evaluate('''()=>{let a=document.querySelector('#pdfStage').getBoundingClientRect(),c=document.querySelector('#pdfContainer').getBoundingClientRect();return {page:+document.querySelector('#currentPage').value,y:(c.top+c.height/2-a.top)/a.height}}''')
  before=pos();page.locator('#zoomOut').click();page.wait_for_timeout(900);after=pos();assert before['page']==after['page'];assert abs(before['y']-after['y'])<.08,(before,after)
  page.locator('#fitPage').click();page.wait_for_timeout(450);assert page.locator('#pdfCanvas').bounding_box()['height']<=page.locator('#pdfContainer').bounding_box()['height'];return {'before':before,'after':after}
 test('Thumbnails toggle and zoom reading anchor',zoom)
 def fa_mobile():
  page.set_viewport_size({'width':390,'height':844});load('fa','ocean');assert page.locator('html').get_attribute('dir')=='rtl';assert page.locator('#readerTimerReset').is_visible();assert page.locator('#readerPanel').is_hidden();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2');box=page.locator('#pdfContainer').bounding_box();assert box['y']+box['height']>=843
  page.screenshot(path=str(out/'reader-v101-mobile-fa-http.png'));return {'workspaceHeight':round(box['height'],1),'resetLabel':page.locator('#readerTimerReset').get_attribute('aria-label')}
 test('Persian RTL mobile and reset visibility',fa_mobile)
 def home_hover():
  page.set_viewport_size({'width':1440,'height':850});page.goto(base+'/fixture-home?lang=en&theme=classic');page.wait_for_timeout(500);cards=page.locator('#how [data-how-step]');assert cards.count()==5;assert page.locator('#rc3HowDetail').count()==0;assert cards.first.evaluate('el=>el.tagName')=='ARTICLE'
  page.mouse.move(0,0);base_box=cards.first.bounding_box();cards.first.hover();page.wait_for_timeout(280);hover=cards.first.bounding_box();assert hover['y']<base_box['y']-3 and hover['width']>base_box['width'];page.mouse.move(0,0);page.wait_for_timeout(280);assert abs(cards.first.bounding_box()['y']-base_box['y'])<1;page.emulate_media(reduced_motion='reduce');cards.first.hover();page.wait_for_timeout(100);assert cards.first.evaluate('e=>getComputedStyle(e).transform')=='none';page.emulate_media(reduced_motion='no-preference');return {'hoverLiftPx':round(base_box['y']-hover['y'],2),'hoverWidthIncreasePx':round(hover['width']-base_box['width'],2)}
 test('Five homepage cards: hover only and reduced motion',home_hover)
 b.close()
server.shutdown();(out/'v101-http-results.json').write_text(json.dumps({'scope':'Chromium on localhost HTTP fixture, actual versioned asset URLs; no ASP.NET compilation','tests':results,'pageErrors':errors},ensure_ascii=False,indent=2),encoding='utf-8');assert all(x['passed'] for x in results)
