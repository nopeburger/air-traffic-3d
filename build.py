"""Copy the 3D map into assets/ from the pi-deploy masters, with the few changes this site needs.

    py -3.13 build.py [path to pi-deploy]

The map files are the same ones the Meshpoint ADS-B plugin ships. The only edits are exact-match
replacements (the build stops if one no longer matches): the aircraft identity that public feeds
already carry (registration, type, operator, category) is used as is, so it needs no lookup service.
"""
import shutil
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
source = Path(sys.argv[1]) if len(sys.argv) > 1 else here.parent / "pi-deploy"
assets = here / "assets"
assets.mkdir(exist_ok=True)

for name in ("adsb_map3d.css", "adsb_map3d_vendor.js", "adsb_map3d_net.js", "adsb_map3d_data.js", "adsb_map3d_scene.js"):
    shutil.copyfile(source / name, assets / name)
    print("copied", name)

REPLACEMENTS = [
    # Identity from the feed itself when no lookup has answered (lookups stay off by default).
    ("const m = meta.get(r.hex) || {};",
     "const m = meta.get(r.hex) || (r.type || r.reg || r.ownOp ? { r: r.reg || '', t: r.type || '', desc: r.desc || '', own: r.ownOp || '' } : {});"),
    ("reg: m.r || '', type: m.t || '', desc: m.desc || '', ownOp: m.own || '',",
     "reg: m.r || '', type: m.t || '', desc: m.desc || '', ownOp: m.own || '', category: r.category || '',"),
    ("<p>Both choices start off. They apply to the aircraft table and both maps in this browser. Change them later under Outside data.</p>",
     "<p>Aircraft positions come from a public ADS-B network through this site's feed proxy, rounded to about 11 km. Both choices below start off. Change them later under Outside data.</p>"),
]
text = (source / "adsb_map3d_modal.js").read_text(encoding="utf-8")
for old, new in REPLACEMENTS:
    assert text.count(old) == 1, (old[:60], text.count(old))
    text = text.replace(old, new)
(assets / "adsb_map3d_modal.js").write_text(text, encoding="utf-8", newline="\n")
print("wrote adsb_map3d_modal.js")
