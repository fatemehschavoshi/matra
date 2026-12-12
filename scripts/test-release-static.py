"""Phase 2 release static audit: no claim of Razor runtime acceptance."""
import argparse, hashlib, json, re, subprocess, tempfile, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
(root/'qa-artifacts').mkdir(exist_ok=True)
parser=argparse.ArgumentParser();parser.add_argument('--baseline',type=Path);args=parser.parse_args()
files=list((root/'Pages').rglob('*.cshtml')); rows=[]; missing=[]; js_errors=[]; checked_inline=0; skipped_inline=[]
for path in sorted(files):
    raw=path.read_text(encoding='utf-8-sig'); content=re.sub(r'@\*.*?\*@','',raw,flags=re.S); rel=str(path.relative_to(root)); assets=[]
    for match in re.finditer(r'''(?:src|href)\s*=\s*["'](~?/(?:js|css|images|lib|fonts|samples|data)/[^"']+)["']''',content):
        val=match.group(1).lstrip('~/').split('?')[0]
        if '@' in val: continue
        assets.append(val)
        if not (root/'wwwroot'/val).is_file():missing.append([rel,val])
    for i,m in enumerate(re.finditer(r'<script\b([^>]*)>(.*?)</script>',content,re.S|re.I)):
        script=m.group(2).strip()
        if not script or 'src=' in m.group(1):continue
        if re.search(r'@(?:\(|\{|Model\.|Html\.|Json\.|ViewData\[|Url\.)',script):skipped_inline.append([rel,i]);continue
        with tempfile.NamedTemporaryFile(suffix='.mjs',mode='w',encoding='utf-8') as f:
            f.write(script);f.flush(); p=subprocess.run(['node','--check',f.name],capture_output=True,text=True)
        checked_inline+=1
        if p.returncode:js_errors.append([rel,i,p.stderr[-500:]])
    if re.search(r'^@page\b',raw,re.M):rows.append({'file':rel,'static_assets':len(assets),'traceability_comment':bool(re.search(r'FR-\d',raw)), 'runtime':'Not verified in this static audit'})
js=list((root/'wwwroot/js').rglob('*.js'))+list((root/'wwwroot/js').rglob('*.mjs'))
for path in js:
    p=subprocess.run(['node','--check',str(path)],capture_output=True,text=True)
    if p.returncode:js_errors.append([str(path.relative_to(root)),p.stderr[-500:]])
unchanged=[];changed=[]
if args.baseline:
    with zipfile.ZipFile(args.baseline) as z:
        for name in z.namelist():
            if '/wwwroot/data/' not in name or not name.endswith('.json'):continue
            rel=name[name.index('wwwroot/data/'):]; p=root/rel
            if p.exists() and hashlib.sha256(z.read(name)).digest()==hashlib.sha256(p.read_bytes()).digest():unchanged.append(rel)
            else:changed.append(rel)
    changed += [str(p.relative_to(root)) for p in (root/'wwwroot/data').rglob('*.json') if str(p.relative_to(root)) not in unchanged+changed]
result={'scope':'Static source audit only, no HTTP or Razor rendering','razor_files':len(files),'routable_pages':len(rows),'pages':rows,'missing_literal_assets':missing,'javascript_files_checked':len(js),'inline_scripts_checked':checked_inline,'inline_scripts_skipped_for_razor':skipped_inline,'javascript_syntax_errors':js_errors,'unchanged_data_json':unchanged,'changed_data_json':changed}
(root/'qa-artifacts/static-audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print({k:(len(v) if isinstance(v,list) else v) for k,v in result.items()}); print('Missing:',missing,'Errors:',js_errors,'Changed:',changed)
assert not missing and not js_errors and set(changed)<= {"wwwroot/data/reading-ledger.json"}
