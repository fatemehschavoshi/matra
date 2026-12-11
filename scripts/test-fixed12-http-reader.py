"""HTTP static fixture using actual Reader markup/scripts; not Razor or ASP.NET."""
import json, threading, re, functools, pathlib, sys, mimetypes
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]; www=root/'wwwroot'; data=json.loads((www/'data/dataset.json').read_text())
reader=(root/'Pages/Reader/Index.cshtml').read_text(); body=reader[reader.index('<div'):].split('@section')[0]; body=re.sub(r'@\*.*?\*@','',body,flags=re.S)
style='' 
core=['translations','i18n','routes','file-provider','mock-data-service','activity-ledger','category-labels']
class Handler(SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/fixture'):
   from urllib.parse import urlparse,parse_qs
   q=parse_qs(urlparse(self.path).query); uid=q.get('uid',['u-01'])[0]; aid=int(q.get('id',['101'])[0]); lang=q.get('lang',['en'])[0]
   html=f'<!doctype html><html lang="{lang}" dir="{"rtl" if lang=="fa" else "ltr"}"><head><meta charset="utf-8"><link rel="stylesheet" href="/lib/bootstrap/css/bootstrap.min.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/site.bundle.css"><style>{style}</style><script>window.SAS_BOOT={{uid:{json.dumps(uid)},role:"Student"}};</script></head><body>'+''.join(f'<script src="/js/core/{x}.js"></script>' for x in core)+body+f'<script>window.articleId={aid};</script><script type="module">import * as pdfjsLib from "/lib/pdfjs/reader.mjs";window.pdfjsLib=pdfjsLib;document.dispatchEvent(new Event("pdfjs-ready"));</script><script src="/js/features/pdf-reader.js"></script><script src="/js/features/reader-session.js"></script></body></html>'
   return self.send(html.encode(),'text/html; charset=utf-8')
  if self.path.startswith('/samples/') and self.path.endswith('.pdf'):
   self.send_response(204);self.end_headers();return
  if self.path=='/data/registered-users.json':return self.send(json.dumps(data['users']).encode(),'application/json')
  return super().do_GET()
 def send(self,b,m):self.send_response(200);self.send_header('Content-Type',m);self.end_headers();self.wfile.write(b)
 def log_message(self,*args):pass
mimetypes.add_type('text/javascript','.mjs'); server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(www))); threading.Thread(target=server.serve_forever,daemon=True).start(); base=f'http://127.0.0.1:{server.server_port}'
results=[]
with sync_playwright() as p:
 import shutil
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage']); page=b.new_page(); errors=[]; console=[]; workers=[]; requests=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:console.append([m.type,m.text]) if m.type in ['error','warning'] else None);page.on('worker',lambda w:workers.append(w.url));page.on('response',lambda r:requests.append([r.status,r.url]))
 def run(name,fn):
  try: detail=fn();results.append(dict(test=name,status='Passed',detail=detail));print('PASS',name,detail,flush=True)
  except Exception as e:results.append(dict(test=name,status='Failed',detail=str(e),console=console[:],errors=errors[:]));print('FAIL',name,str(e)[:500],console[-5:],flush=True)
 def render():
  page.goto(base+'/fixture',timeout=8000);page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=14000);assert page.locator('#pdfCanvas').evaluate('c=>c.width>300 && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===0&&x<200)');assert page.locator('#pdfTextLayer span').count()>0;return {'page':page.locator('#currentPage').input_value(),'workers':workers[:],'console':console[:]}
 run('Reader over HTTP with direct PDF requests returning 204',render)
 def nav():
  assert page.locator('#currentPage').input_value()=='4';page.locator('#prevPage').click();page.wait_for_function('document.querySelector("#currentPage").value==="3"',timeout=5000);old=page.locator('#pdfCanvas').evaluate('c=>c.width');page.locator('#zoomIn').click();page.wait_for_function('(x)=>document.querySelector("#pdfCanvas").width>x',arg=old,timeout=5000);page.locator('#searchText').fill('research');page.locator('#searchGo').click();page.wait_for_function('document.querySelectorAll(".search-hit").length>0',timeout=6000);return 'resume, previous page, zoom, text results'
 if results[-1]['status']=='Passed':run('Reader controls',nav)
 def deny():
  page.goto(base+'/fixture?uid=u-06',timeout=8000);page.wait_for_function('document.querySelector("#pdfContainer h5")!==null',timeout=5000);assert not page.locator('#pdfCanvas').count();return page.locator('#pdfContainer h5').inner_text()
 run('Reader rejects unrelated administrator',deny)
 def diagnostics():
  page.goto(base+'/pdf-diagnostics.html',timeout=8000);page.locator('#sample').click();page.wait_for_function('document.querySelector("#report").textContent.includes("SUCCESS")',timeout=20000);result=json.loads(page.locator('#report').inner_text());assert result['transport']=='sample-json' and result['bytes']==5392;assert next(r for r in result['resources'] if r['path']=='samples/sample-text.pdf')['status']==204;return result['mode']
 run('Diagnostic renders JSON sample despite direct PDF 204',diagnostics)
 print('browser',b.version,flush=True);b.close()
server.shutdown();(root/'docs/FIX12-HTTP-READER.json').write_text(json.dumps(dict(scope='Chromium + localhost static fixture; not ASP.NET Razor',results=results,workers=workers,requests=requests),ensure_ascii=False,indent=2));sys.exit(any(x['status']=='Failed' for x in results))
