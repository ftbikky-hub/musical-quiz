import json,hashlib,urllib.request,urllib.robotparser,time,collections,base64
from pathlib import Path
import fitz
root=Path("seat-research");root.mkdir(exist_ok=True)
sources=json.loads(Path("lib/theater-seats/official-sources.json").read_text())
layouts=json.loads(Path("lib/theater-seats/official-layouts.json").read_text())
wanted=[s for s in sources if not any(l["sourceUrl"]==s["url"] for l in layouts)]
agent="TheatreNotesSeatResearch/1.0"
def read(url):
 req=urllib.request.Request(url,headers={"User-Agent":agent})
 with urllib.request.urlopen(req,timeout=30) as r:
  if r.status!=200:raise RuntimeError("Source HTTP "+str(r.status))
  return r.read()
robots=urllib.robotparser.RobotFileParser("https://www.shiki.jp/robots.txt")
robots.parse(read(robots.url).decode().splitlines())
for source in wanted:
 if not robots.can_fetch(agent,source["url"]):raise RuntimeError("Robots refusal "+source["file"])
 time.sleep(1)
 data=read(source["url"])
 digest=hashlib.sha256(data).hexdigest()
 if digest!=source["sha256"]:raise RuntimeError("Official edition changed: "+source["file"]+" "+digest)
 (root/source["file"]).write_bytes(data)
 print("SOURCE_VERIFIED "+json.dumps({"file":source["file"],"sha256":digest,"bytes":len(data)}),flush=True)
 doc=fitz.open(stream=data,filetype="pdf")
 page=doc[0]
 spans=[s for b in page.get_text("dict")["blocks"] for l in b.get("lines",[]) for s in l["spans"]]
 print("SIX_DIAGNOSTIC "+json.dumps({"file":source["file"],"pages":len(doc),"rect":list(page.rect),"fonts":list(collections.Counter((s["font"],round(s["size"],2)) for s in spans).items()),"text":page.get_text(),"drawingCounts":collections.Counter((round(d["rect"].width,1),round(d["rect"].height,1),len(d["items"])) for d in page.get_drawings()).most_common(25)},ensure_ascii=False),flush=True)
 pix=page.get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False)
 print("SIX_PREVIEW "+source["file"]+" "+base64.b64encode(pix.tobytes("jpeg",jpg_quality=85)).decode(),flush=True)
 (root/(source["file"]+".svg")).write_text(page.get_svg_image(text_as_path=True))
 (root/(source["file"]+".png")).write_bytes(pix.tobytes("png"))
(root/"index.json").write_text(json.dumps(sources,ensure_ascii=False))
try:
 result=read("https://musical-quiz-delta.vercel.app/theater-seats")
 print("PRODUCTION_CONNECTION "+json.dumps({"status":200,"bytes":len(result)}),flush=True)
except Exception as e:print("PRODUCTION_CONNECTION_ERROR "+str(e),flush=True)
