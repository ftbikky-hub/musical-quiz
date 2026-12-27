import json,hashlib,urllib.request,urllib.robotparser,time,collections,base64
from pathlib import Path
import fitz
root=Path("seat-research");root.mkdir(exist_ok=True)
sources=json.loads(Path("lib/theater-seats/official-sources.json").read_text())
layouts=json.loads(Path("lib/theater-seats/official-layouts.json").read_text())
wanted=[s for s in sources if s["file"] in ["40260057_2.pdf","09180079.pdf","09770019.pdf","09050077.pdf","09780085.pdf","35030025.pdf"]]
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
 if source["file"]=="09180079.pdf":
  for name,rect in [("kaat-front",(180,50,410,150)),("kaat-side",(170,75,215,300)),("kaat-top",(170,35,430,100)),("kaat-lower",(170,235,435,330)),("kaat-side3",(170,640,220,745))]:
   crop=page.get_pixmap(matrix=fitz.Matrix(8,8),clip=fitz.Rect(*rect),alpha=False)
   print("DETAIL_PREVIEW "+name+" "+base64.b64encode(crop.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
 if source["file"]=="09180079.pdf":
  samples=[{"rect":list(d["rect"]),"items":len(d["items"])} for d in page.get_drawings() if d["fill"] is not None and max(d["fill"])<.4 and 1.8<d["rect"].height<2.6 and 263<d["rect"].x0<345 and 85<d["rect"].y0<91]
  print("KAAT_CALIBRATION "+json.dumps(sorted(samples,key=lambda d:d["rect"][0])),flush=True)
 if source["file"]=="09050077.pdf":
  crop=page.get_pixmap(matrix=fitz.Matrix(8,8),clip=fitz.Rect(100,225,255,315),alpha=False)
  print("DETAIL_PREVIEW sea-left12 "+base64.b64encode(crop.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
  for name,rect in [("sea-rear-left",(100,690,245,795)),("sea-rear-right",(405,690,540,795))]:
   rear=page.get_pixmap(matrix=fitz.Matrix(8,8),clip=fitz.Rect(*rect),alpha=False)
   print("DETAIL_PREVIEW "+name+" "+base64.b64encode(rear.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
  print("SEA_DETAIL_TEXT "+json.dumps([s for b in page.get_text("dict")["blocks"] for l in b.get("lines",[]) for s in l["spans"] if 100<s["origin"][0]<255 and 225<s["origin"][1]<315]),flush=True)
  print("SEA_DETAIL_DRAW "+json.dumps([{"rect":list(d["rect"]),"fill":d["fill"],"stroke":d["color"],"items":len(d["items"])} for d in page.get_drawings() if d["rect"].intersects(fitz.Rect(105,245,130,275))]),flush=True)
  print("SEA_TEXT_TRACE "+json.dumps([{"size":t["size"],"seqno":t["seqno"],"dir":list(t["dir"]),"chars":[[c[0],list(c[2])] for c in t["chars"]]} for t in page.get_texttrace() if t["bbox"][0]<235 and 225<t["bbox"][1]<300]),flush=True)
  print("SEA_WHITE_COVERS "+json.dumps([{"seqno":d["seqno"],"rect":list(d["rect"]),"items":[[i[0],*[list(p) if hasattr(p,"x") else str(p) for p in i[1:]]] for i in d["items"]]} for d in page.get_drawings() if d["fill"] is not None and min(d["fill"])>.95 and d["rect"].width>15]),flush=True)
  print("SEA_DARK_MASKS "+json.dumps([{"rect":list(d["rect"]),"items":[[i[0],*[list(p) if hasattr(p,"x") else str(p) for p in i[1:]]] for i in d["items"]]} for d in page.get_drawings() if d["fill"] is not None and max(d["fill"])<.3 and d["rect"].width>15 and d["rect"].contains(fitz.Point(440,430))]),flush=True)
 if source["file"]=="09770019.pdf":
  crop=page.get_pixmap(matrix=fitz.Matrix(7,7),clip=fitz.Rect(85,180,225,270),alpha=False)
  print("DETAIL_PREVIEW mtg-wheelchair "+base64.b64encode(crop.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
 if source["file"]=="09780085.pdf":
  for name,rect in [("kyoto-o7",(194,295,218,315)),("kyoto-lower-left",(132,716,170,782))]:
   crop=page.get_pixmap(matrix=fitz.Matrix(10,10),clip=fitz.Rect(*rect),alpha=False)
   print("DETAIL_PREVIEW "+name+" "+base64.b64encode(crop.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
 if source["file"]=="35030025.pdf":
  crop=page.get_pixmap(matrix=fitz.Matrix(8,8),clip=fitz.Rect(230,265,380,455),alpha=False)
  print("DETAIL_PREVIEW canal-centre "+base64.b64encode(crop.tobytes("jpeg",jpg_quality=92)).decode(),flush=True)
  labels=[{"rect":list(d["rect"]),"items":len(d["items"])} for d in page.get_drawings() if d["fill"] is not None and max(d["fill"])<.4 and 3.9<d["rect"].height<5 and 1<d["rect"].width<7 and 558<d["rect"].y0<570]
  print("CANAL_CALIBRATION "+json.dumps(sorted(labels,key=lambda d:d["rect"][0])),flush=True)
 (root/(source["file"]+".svg")).write_text(page.get_svg_image(text_as_path=True))
 (root/(source["file"]+".png")).write_bytes(pix.tobytes("png"))
(root/"index.json").write_text(json.dumps(sources,ensure_ascii=False))
try:
 result=read("https://musical-quiz-delta.vercel.app/theater-seats")
 print("PRODUCTION_CONNECTION "+json.dumps({"status":200,"bytes":len(result)}),flush=True)
except Exception as e:print("PRODUCTION_CONNECTION_ERROR "+str(e),flush=True)
