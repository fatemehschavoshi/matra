"""Generate public mock sample payloads only; never include uploaded user files."""
from pathlib import Path
import base64, hashlib, json
root=Path(__file__).resolve().parents[1]/'wwwroot'
data=json.loads((root/'data/dataset.json').read_text(encoding='utf-8'))
ids=set(json.loads((root/'data/seed-file-ids.json').read_text(encoding='utf-8')))
target=root/'data/sample-files';target.mkdir(exist_ok=True)
for f in data['storedFiles']:
    if f['id'] not in ids: continue
    name=f['originalName'];assert Path(name).name==name
    b=(root/'samples'/name).read_bytes();assert len(b)==f['size']
    payload={k:f[k] for k in ('id','originalName','size','contentType')}
    payload.update(sha256=hashlib.sha256(b).hexdigest(),base64=base64.b64encode(b).decode('ascii'))
    (target/f"{f['id']}.json").write_text(json.dumps(payload,separators=(',',':')),encoding='utf-8')
assert {int(f.stem) for f in target.glob('*.json')}==ids
print(f'{len(ids)} mock file payloads generated')
