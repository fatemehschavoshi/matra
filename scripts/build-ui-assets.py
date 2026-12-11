"""Regenerate the production v1.0.2 assets from the unversioned source files."""
from pathlib import Path
import runpy
root=Path(__file__).resolve().parents[1]
runpy.run_path(str(root/'scripts/build-css.py'),run_name='__main__')
for name in ('home','pdf-reader','reader-session'):
    source=root/'wwwroot/js/features'/f'{name}.js'
    target=source.with_name(f'{name}-v102.js')
    target.write_bytes(source.read_bytes())

(root/"wwwroot/css/pages/reader-workspace-v102.css").write_bytes((root/"wwwroot/css/pages/reader-workspace-v101.css").read_bytes())
