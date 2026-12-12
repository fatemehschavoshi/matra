"""Browser regression: theme-aware floating help and Chart.js data tooltips."""
import json, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
www = root / 'wwwroot'
themes = ('classic', 'lavender', 'ivory', 'midnight', 'graphite', 'ocean', 'violet', 'amoled')
assets = ['lib/chartjs/chart.umd.min.js', 'js/core/chart-theme.js', 'js/core/chart-extras.js']
css = ['lib/bootstrap/css/bootstrap.min.css','css/design-tokens.css','css/site.bundle.css','css/pages/reader-workspace.css']
html = '<!doctype html><html><head><meta charset="utf-8">' + ''.join('<style>'+ (www/f).read_text()+'</style>' for f in css) + '</head><body style="padding:20px;background:var(--bg-body)"><h3>Chart title</h3><button id="node">Graph node</button><div style="width:300px;height:180px"><canvas id="chart"></canvas></div><div class="reader-timer-help" style="position:static">Timer help</div><div class="tooltip show" style="position:static"><div class="tooltip-inner">Bootstrap help</div></div>' + ''.join('<script>'+ (www/f).read_text().replace('</script>', '<\\/script>')+'</script>' for f in assets) + '''<script>
const help=sasChartExtras.guide(()=>document.documentElement.lang==='fa'?'راهنمای نمودار\\nتوضیح اختصاصی برای داده‌های نمودار':'Chart guide\\nSpecific help for chart data');document.querySelector('h3').append(help);
sasChartExtras.hoverHint(document.getElementById('node'),'Researcher name — 5 connections');
window.chart=new Chart(document.getElementById('chart'),{type:'bar',data:{labels:['A','B'],datasets:[{label:'Articles',data:[5,10]}]},options:{responsive:false,animation:false,plugins:{tooltip:sasChartExtras.tooltip()}}});
</script></body></html>'''

checks=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1000,'height':750})
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html)
    # Measure real computed styles and WCAG contrast, including theme change while open.
    def inspect(selector, dark):
        values=page.locator(selector).evaluate('''el=>{const s=getComputedStyle(el);const rgb=x=>x.match(/[\\d.]+/g).slice(0,3).map(Number);const lum=x=>rgb(x).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);let a=lum(s.backgroundColor),b=lum(s.color);const body=el.querySelector('span');let ratio=body?(Math.max(a,lum(getComputedStyle(body).color))+.05)/(Math.min(a,lum(getComputedStyle(body).color))+.05):null;return {background:s.backgroundColor,text:s.color,luminance:a,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),descriptionContrast:ratio}}''')
        assert (values['luminance'] < .18 if dark else values['luminance'] > .65), values
        assert values['contrast'] >= 4.5, values
        if values['descriptionContrast'] is not None: assert values['descriptionContrast']>=4.5,values
        return values
    for theme in themes:
        dark=theme not in themes[:3]
        for lang in ('fa','en'):
            page.evaluate('([theme,dark,lang])=>{const el=document.documentElement;el.dataset.theme=theme;el.dataset.bsTheme=dark?"dark":"light";el.lang=lang;el.dir=lang==="fa"?"rtl":"ltr"}',[theme,dark,lang])
            page.locator('.matra-chart-help').hover(); guide=inspect('.matra-chart-guide-tip',dark);page.mouse.move(0,0);assert page.locator('.matra-context-tip').count()==0
            page.locator('#node').hover(); node=inspect('.matra-context-tip',dark);page.mouse.move(0,0);assert page.locator('.matra-context-tip').count()==0
            # Exercise Chart.js's real tooltip plugin and external renderer.
            page.evaluate('''()=>{chart.tooltip.setActiveElements([{datasetIndex:0,index:0}],{x:40,y:40});chart.update('none')}''')
            data=inspect('#matra-chart-tooltip',dark)
            page.evaluate('''()=>{chart.tooltip.setActiveElements([],{x:0,y:0});chart.update('none')}''')
            timer=inspect('.reader-timer-help',dark); bootstrap=inspect('.tooltip-inner',dark)
            checks.append({'theme':theme,'language':lang,'guide':guide,'node':node,'data':data,'timer':timer,'bootstrap':bootstrap})
    assert not errors,errors
    page.evaluate('''()=>{document.documentElement.dataset.theme='classic';document.documentElement.dataset.bsTheme='light'}''')
    page.locator('.matra-chart-help').hover();inspect('.matra-chart-guide-tip',False)
    page.evaluate('''()=>{document.documentElement.dataset.theme='midnight';document.documentElement.dataset.bsTheme='dark'}''')
    inspect('.matra-chart-guide-tip',True)
    browser.close()
result={'scope':'Chromium component test, actual CSS and chart scripts; not Razor HTTP','theme_language_pairs':len(checks),'surfaces_per_pair':5,'checks':checks,'live_theme_change':'pass'}
(root/'qa-artifacts').mkdir(exist_ok=True)
(root/'qa-artifacts/tooltip-themes.json').write_text(json.dumps(result,indent=2))
print('PASS',len(checks),'theme/language pairs;',len(checks)*5,'surface contrast checks; live theme switch')
