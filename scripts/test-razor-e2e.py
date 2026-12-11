"""Real localhost smoke gate. Start .NET 10 Razor app first; no stubs or mocked requests."""
import argparse,json,pathlib,sys
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('--base-url',default='http://localhost:5000');a=ap.parse_args();base=a.base_url.rstrip('/')
root=pathlib.Path(__file__).resolve().parents[1];results=[]
with sync_playwright() as p:
 browser=p.chromium.launch()
 def run(name,fn):
  context=browser.new_context();page=context.new_page();errors=[];console=[];workers=[];responses=[]
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:console.append([m.type,m.text]) if m.type in ('error','warning') else None);page.on('worker',lambda w:workers.append(w.url));page.on('response',lambda r:responses.append([r.status,r.url]))
  try:
   detail=fn(page);assert not errors,errors;status='Passed'
  except Exception as e:detail=str(e);status='Failed'
  results.append(dict(test=name,status=status,detail=detail,page_errors=errors,console=console,workers=workers,responses=responses));print(status,name,detail,flush=True);context.close()
 def login(page,role):
  page.goto(base+'/account/login');page.locator(f'button[name=demo][value={role}]').click();page.wait_for_url('**/dashboard**',timeout=15000)
 def guest(page):
  page.goto(base+'/');assert page.url.rstrip('/')==base;assert page.locator('a[href*="/account/login" i]').count()>0
  page.goto(base+'/reader/101');assert '/account/login' in page.url.lower();return 'guest home; private reader redirects to login'
 run('SC-01 guest and protected route',guest)
 for role in ['student','student2','supervisor','admin']:
  def check(page,role=role):login(page,role);return page.url
  run('FR-02 explicit '+role,check)
 def pdf(page):
  login(page,'student');page.goto(base+'/reader/101');page.wait_for_function('document.querySelector(".reader-session-time button")?.disabled===false',timeout=25000)
  assert page.locator('#pdfCanvas').evaluate('c=>c.width>300&&c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===0&&x<200)');assert page.locator('#pdfTextLayer span').count()>0
  assert page.locator('#currentPage').input_value()=='4';page.locator('#prevPage').click();page.wait_for_function('document.querySelector("#currentPage").value==="3"');old=page.locator('#pdfCanvas').evaluate('c=>c.width');page.locator('#zoomIn').click();page.wait_for_function('(x)=>document.querySelector("#pdfCanvas").width>x',arg=old);page.locator('#rc6PanelBtn').click();page.locator('#searchText').fill('research');page.locator('#searchGo').click();page.wait_for_function('document.querySelectorAll(".search-hit").length>0');return 'sample visible, text layer, resume, previous, zoom, search; separate worker evidence in log'
 run('FR-33/34/35/37 Reader over actual Razor HTTP',pdf)
 def forbidden(page):
  login(page,'admin');res=page.goto(base+'/reader/101');assert res.status==403 and page.locator('h1').filter(has_text='403').is_visible();assert page.locator('#pdfCanvas').count()==0;return page.url
 run('BR-42 Administrator PDF denied',forbidden)
 def upload(page):
  login(page,'student');page.goto(base+'/researcher/articles/create');page.locator('#articleTitle').fill('Acceptance uploaded PDF');page.locator('#articleAuthors').fill('Demo Author');page.locator('#categoryChecks input').first.check();page.locator('#pdfFileInput').set_input_files(str(root/'wwwroot/samples/sample-text.pdf'));page.locator('#submitArticleBtn').click();page.wait_for_url('**/articles/details/**',timeout=45000)
  article_id=int(page.url.rstrip('/').split('/')[-1]);page.goto(base+'/reader/'+str(article_id));page.wait_for_function('document.querySelector("#pdfCanvas")?.width>300 && document.querySelectorAll("#pdfTextLayer span").length>0',timeout=30000);assert page.locator('#pdfCanvas').evaluate('c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===0&&x<200)');page.reload();page.wait_for_function('document.querySelectorAll("#pdfTextLayer span").length>0',timeout=30000);return 'uploaded PDF persisted and rendered after reload'
 run('FR-10/33 actual upload and reopen',upload)
 browser.close()
output=root/'docs'/'RAZOR-E2E-LOCAL.json';output.write_text(json.dumps(results,ensure_ascii=False,indent=2));sys.exit(any(r['status']!='Passed' for r in results))
