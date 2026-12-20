import fitz,json,collections,base64
from pathlib import Path
for source in json.loads(Path("seat-research/index.json").read_text()):
 doc=fitz.open("seat-research/"+source["file"])
 print("PDF_META "+json.dumps(dict(source,pages=len(doc)),ensure_ascii=False),flush=True)
 for i,page in enumerate(doc):
  fonts=collections.Counter()
  for block in page.get_text("dict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     fonts[(span["font"],round(span["size"],2),span["color"])]+=len(span["text"])
  words=[[round(v,2) if isinstance(v,float) else v for v in w] for w in page.get_text("words")]
  print("PDF_FONTS "+json.dumps({"file":source["file"],"page":i,"fonts":[[list(k),v] for k,v in fonts.items()]},ensure_ascii=False),flush=True)
  print("PDF_WORDS "+json.dumps({"file":source["file"],"page":i,"rect":list(page.rect),"words":words},ensure_ascii=False),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(1.6,1.6),alpha=False)
  print("PDF_PREVIEW "+json.dumps({"file":source["file"],"page":i,"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=85)).decode()},ensure_ascii=False),flush=True)

 if source["file"]=="40230084.pdf":
  page=doc[0]
  drawing=page.get_drawings()
  counts=collections.Counter((round(p["rect"].width,1),round(p["rect"].height,1),len(p["items"])) for p in drawing)
  print("DRAWING_STATS "+json.dumps(counts.most_common(25)),flush=True)
  samples=[p for p in drawing if 3<p["rect"].width<16 and 3<p["rect"].height<16]
  def serial(o):
   if hasattr(o,"__iter__"):return list(o)
   return str(o)
  print("DRAWING_SAMPLE "+json.dumps(samples[:5],default=serial),flush=True)
  chars=[]
  for block in page.get_text("rawdict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     for ch in span["chars"]:chars.append({"c":ch["c"],"origin":ch["origin"],"bbox":ch["bbox"],"font":span["font"],"size":span["size"],"dir":line["dir"]})
  print("CHAR_SAMPLE "+json.dumps(chars[4:45],ensure_ascii=False),flush=True)

 if source["file"]=="40230084.pdf":
  import math
  page=doc[0]
  digits={chr(0xf6be+i):str(i) for i in range(10)}
  def decode(s):return "".join(digits.get(c,c) for c in s)
  polygons=[]
  for drawing in page.get_drawings():
   items=drawing["items"];points=None
   if len(items)==1 and items[0][0]=="re":
    r=items[0][1];points=[(r.x0,r.y0),(r.x1,r.y0),(r.x1,r.y1),(r.x0,r.y1)]
   elif len(items)==1 and items[0][0]=="qu":
    q=items[0][1];points=[tuple(q.ul),tuple(q.ur),tuple(q.lr),tuple(q.ll)]
   elif len(items)==4 and all(item[0]=="l" for item in items):
    points=[tuple(item[1]) for item in items]
   if not points:continue
   sides=[math.dist(points[i],points[(i+1)%4]) for i in range(4)]
   if min(sides)<5 or max(sides)>11:continue
   area=abs(sum(points[i][0]*points[(i+1)%4][1]-points[(i+1)%4][0]*points[i][1] for i in range(4)))/2
   if area<30 or area>100:continue
   center=(sum(x for x,y in points)/4,sum(y for x,y in points)/4)
   old=next((p for p in polygons if math.dist(p["center"],center)<.35),None)
   if old:
    if old["area"]<area:old.update(points=points,area=area)
   else:polygons.append({"points":points,"center":center,"area":area,"chars":[]})
  def inside(point,poly):
   crosses=[(poly[(i+1)%4][0]-poly[i][0])*(point[1]-poly[i][1])-(poly[(i+1)%4][1]-poly[i][1])*(point[0]-poly[i][0]) for i in range(4)]
   return all(v>=-.5 for v in crosses) or all(v<=.5 for v in crosses)
  label=[]
  unassigned=[]
  for block in page.get_text("rawdict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     text=decode("".join(c["c"] for c in span["chars"])).strip()
     if 7.3<span["size"]<7.9 and text.isdecimal() and 1<=int(text)<=30:
      label.append({"row":int(text),"point":span["origin"]})
     if 4.9<span["size"]<5.4:
      for char in span["chars"]:
       if char["c"] not in digits:continue
       matches=[p for p in polygons if inside(char["origin"],p["points"])]
       if len(matches)==1:matches[0]["chars"].append({"text":digits[char["c"]],"origin":char["origin"],"dir":line["dir"]})
       else:unassigned.append(char)
  numbered=[]
  for poly in polygons:
   if not poly["chars"]:continue
   chars=sorted(poly["chars"],key=lambda c:c["origin"][0])
   number="".join(c["text"] for c in chars)
   if not number.isdecimal() or not 1<=int(number)<=100:continue
   poly["number"]=int(number);poly["origin"]=(sum(c["origin"][0] for c in chars)/len(chars),sum(c["origin"][1] for c in chars)/len(chars))
   numbered.append(poly)
  ys=sorted(set(round(p["center"][1],2) for p in numbered))
  gap=max(zip(ys,ys[1:]),key=lambda pair:pair[1]-pair[0]);split=sum(gap)/2
  for lab in label:lab["floor"]=1 if lab["point"][1]<split else 2
  unknown=[];seats=[]
  for poly in numbered:
   floor=1 if poly["center"][1]<split else 2
   labs=[l for l in label if l["floor"]==floor]
   # Choose the physically adjacent aisle's row-label column, then project the actual seat-row orientation.
   nearestX=min(abs(l["point"][0]-poly["center"][0]) for l in labs)
   labs=[l for l in labs if abs(l["point"][0]-poly["center"][0])<=nearestX+5]
   edges=[(poly["points"][(i+1)%4][0]-poly["points"][i][0],poly["points"][(i+1)%4][1]-poly["points"][i][1]) for i in range(4)]
   edge=next(e for e in edges if e[0]>0 and abs(e[0])>abs(e[1]))
   slope=edge[1]/edge[0]
   candidates=sorted(((abs(poly["origin"][1]-l["point"][1]-slope*(poly["origin"][0]-l["point"][0])),l["row"]) for l in labs))
   if candidates and candidates[0][0]<3:
    seats.append({"floor":str(floor),"row":str(candidates[0][1]),"number":str(poly["number"]),"points":[[round(x,3),round(y,3)] for x,y in poly["points"]],"residual":round(candidates[0][0],3)})
   else:unknown.append({"center":poly["center"],"number":poly["number"],"best":candidates[:2]})
  keys=[(s["floor"],s["row"],s["number"]) for s in seats]
  counts=collections.Counter((s["floor"],s["row"]) for s in seats)
  print("EXTRACTION_CHECK "+json.dumps({"polygons":len(polygons),"numbered":len(numbered),"assigned":len(seats),"unknown":len(unknown),"unassignedGlyphs":len(unassigned),"unique":len(set(keys)),"floorGap":gap,"rowCounts":[[list(k),v] for k,v in sorted(counts.items())],"unknownExamples":unknown[:12]},ensure_ascii=False),flush=True)
  print("EXTRACTED_SEATS "+json.dumps({"source":source,"viewBox":list(page.rect),"seats":seats},ensure_ascii=False),flush=True)
