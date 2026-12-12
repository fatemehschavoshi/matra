from pathlib import Path
from playwright.sync_api import sync_playwright
import re, json
root=Path(__file__).resolve().parents[1]; w=root/'wwwroot'; read=lambda path:(root/path).read_text()
legal=[]
for name in ['Privacy','Terms']:
    s=read(f'Pages/Public/{name}.cshtml');legal.extend(re.findall(r'<span class="legal-num"[^>]*>[^<]*</span>',s))
buttons=[]
for p in (root/'Pages/Admin/Reports').glob('*.cshtml'):
    buttons.extend(re.findall(r'<button\b[^>]*data-i18n-number="\d+"[^>]*>[^<]*</button>',p.read_text()))
form=read('Pages/Shared/Partials/_ArticleForm.cshtml'); assert 'isEdit ? "btn.save_changes" : "btn.create_article"' in form
html='''<html lang="fa"><head></head><body><span id="save" data-i18n="btn.save_changes">ذخیره تغییرات</span><span id="create" data-i18n="btn.create_article">ثبت مقاله</span><button id="sasSettingsGear">Settings</button><div id="helpRoot"><input id="helpSearch"><ol class="toc-list" id="helpToc"></ol><div id="helpSections"></div><div id="helpEmpty"></div></div><ol class="breadcrumb"><li>Home</li></ol><div id="numbers">'''+''.join(legal+buttons)+'''</div><input id="userText" value="۱۲۳"><span id="userTitle">عنوان فارسی</span></body></html>'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'],headless=True)
    page=browser.new_page();page.set_content(html)
    page.evaluate("""()=>{Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem:()=>{}}});Object.defineProperty(window,'sessionStorage',{value:{getItem:()=>null,setItem:()=>{}}});}""")
    page.evaluate("(data)=>{window.fetch=async()=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}})}",json.loads(read('wwwroot/data/content/public-content.json')))

    page.add_style_tag(path=str(w/'lib/bootstrap/css/bootstrap.min.css'));page.add_style_tag(path=str(w/'css/site.bundle.css'));page.add_script_tag(path=str(w/'js/core/translations.js'));page.add_script_tag(path=str(w/'js/core/i18n.js'));page.add_script_tag(path=str(w/'js/features/help.js'))
    page.evaluate('window.sasLanguageState={sensitivePending:()=>true}; window.settingsClicks=0; document.getElementById("sasSettingsGear").addEventListener("click",()=>window.settingsClicks++);');page.locator('#helpSections ol').first.wait_for();
    for lang in ['fa','en','fa']:
        page.evaluate('(lang)=>window.i18n.setLang(lang)',lang)
        assert page.locator('#save').inner_text()==('Save Changes' if lang=='en' else 'ذخیره تغییرات')
        assert page.locator('#create').inner_text()==('New Article' if lang=='en' else 'ثبت مقاله جدید')
        values=page.locator('[data-i18n-number]').evaluate_all('(nodes)=>nodes.map(n=>[n.dataset.i18nNumber,n.textContent])');assert len(values)==29
        for num,value in values: assert value==(num if lang=='en' else num.translate(str.maketrans('0123456789','۰۱۲۳۴۵۶۷۸۹'))),(num,value,lang)
        for selector in ['#helpToc','#helpSections ol']:
            assert page.locator(selector).first.evaluate('(n)=>getComputedStyle(n).listStyleType')==('decimal' if lang=='en' else 'persian')
        assert page.locator('#userText').input_value()=='۱۲۳' and page.locator('#userTitle').inner_text()=='عنوان فارسی'
        assert page.locator('#helpSections ol').count()==8
        print(lang, 'PASS: save/create, 29 numbers, list markers, 8 help sections, user content unchanged')
    page.locator('[data-help-settings]').click();assert page.evaluate('window.settingsClicks')==1
    print('PASS: help settings action invokes existing gear; no /settings navigation')
    browser.close()
