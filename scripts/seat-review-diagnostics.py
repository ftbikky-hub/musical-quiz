import fitz,json,base64,collections
from pathlib import Path
for file in ("40080085.pdf","09210079.pdf","09770019.pdf","15730073.pdf","40260057_2.pdf","09180079.pdf"):
 if not Path("seat-research/"+file).exists():continue
 p=fitz.open("seat-research/"+file)[0]
 pix=p.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
 print("OFFICIAL_REVIEW_IMAGE "+json.dumps({"file":file,"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=85)).decode()}),flush=True)
 if file=="09210079.pdf":
  spans=[s for b in p.get_text("dict")["blocks"] for l in b.get("lines",[]) for s in l["spans"]]
  print("OSAKA_TOP_SPANS "+json.dumps([{"font":s["font"],"size":s["size"],"text":s["text"],"origin":s["origin"]} for s in spans if s["origin"][1]<170 and s["size"]<9],ensure_ascii=False),flush=True)
  print("OSAKA_TOP_DRAWINGS "+json.dumps([{"rect":list(d["rect"]),"items":len(d["items"]),"kinds":[x[0] for x in d["items"]]} for d in p.get_drawings() if d["rect"].y1<180 and d["rect"].width>6 and d["rect"].height>6])[:20000],flush=True)

 if file=="40080085.pdf":
  def serial(o):
   if hasattr(o,"__iter__"):return list(o)
   return str(o)
  area=fitz.Rect(120,450,270,505)
  print("JIYU_LAST_ROW_OUTLINES "+json.dumps([{"rect":list(d["rect"]),"close":d["closePath"],"items":d["items"]} for d in p.get_drawings() if d["rect"].intersects(area) and d["rect"].height>14],default=serial)[:25000],flush=True)

 if file=="09770019.pdf":
  print("NAGOYA_SPANS "+json.dumps([{"font":s["font"],"size":s["size"],"text":s["text"],"origin":s["origin"]} for b in p.get_text("dict")["blocks"] for l in b.get("lines",[]) for s in l["spans"] if 6.8<s["size"]<7.2][:80],ensure_ascii=False),flush=True)

 if file=="40080085.pdf":
  pix=p.get_pixmap(matrix=fitz.Matrix(6,6),clip=fitz.Rect(120,350,275,480),alpha=False)
  print("JIYU_BOTTOM_CROP "+json.dumps({"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=90)).decode()}),flush=True)

 if file=="15730073.pdf":
  print("MAIHAMA_LABEL_TEXT "+json.dumps(p.get_text("words"),ensure_ascii=False),flush=True)
  for name,box in (("front",(250,130,600,300)),("left",(50,230,270,420)),("rear",(270,320,600,530))):
   pix=p.get_pixmap(matrix=fitz.Matrix(5,5),clip=fitz.Rect(*box),alpha=False)
   print("MAIHAMA_REVIEW_CROP "+json.dumps({"name":name,"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=92)).decode()}),flush=True)
