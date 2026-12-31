from pathlib import Path
import json,base64
p=Path(".")
schema=(p/"worker/schema.js").read_text()
assets={"UI_HTML":(p/"ui/index.html").read_text(),"UI_CSS":(p/"ui/style.css").read_text(),"UI_JS":schema+"\n"+(p/"ui/app.js").read_text(),"DRIVE_SCRIPT":(p/"integrations/google-drive/Code.gs").read_text(),"LOGO":base64.b64encode((p/"ui/escudo.png").read_bytes()).decode(),"WEB_MANIFEST":(p/"ui/manifest.webmanifest").read_text(),"ASSET_LINKS":(p/"ui/.well-known/assetlinks.json").read_text(),"APP_ICON_192":base64.b64encode((p/"ui/icons/club-192.png").read_bytes()).decode(),"APP_ICON_512":base64.b64encode((p/"ui/icons/club-512.png").read_bytes()).decode()}
output="\n".join("const "+k+"="+json.dumps(v,ensure_ascii=True)+";" for k,v in assets.items())+"\n"
for f in ["schema.js","excel.js","security.js","backup.js","server.js"]:
    output+=(p/"worker"/f).read_text()+"\n"
(p/"dist/server/index.js").write_text(output)
