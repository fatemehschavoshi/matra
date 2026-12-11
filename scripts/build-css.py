from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]/"wwwroot/css"
entry=(root/"site.css").read_text(encoding="utf-8")
(root/"site.bundle.css").write_text(re.sub(r'@import url\("([^"]+)"\);',lambda m:"\n/* Module: "+m[1]+" */\n"+(root/m[1]).read_text(encoding="utf-8")+"\n",entry),encoding="utf-8")

# The production versioned URL is deliberately distinct from previous releases.
(root/"site-v103.bundle.css").write_bytes((root/"site.bundle.css").read_bytes())
