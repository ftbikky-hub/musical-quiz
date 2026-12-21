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
  print("PDF_WORD_SAMPLE "+json.dumps({"file":source["file"],"page":i,"rect":list(page.rect),"words":words[:30]},ensure_ascii=False),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(1.2,1.2),alpha=False)
  # Existing source previews are retained in the first inspection run; avoid repeated large logs.

 if source["file"] in ("40230084.pdf","40230065.pdf"):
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

 if source["file"] in ("40230084.pdf","40230065.pdf","40240092_3.pdf"):
  import math
  autumn=source["file"]=="40240092_3.pdf"
  seat_size=(5.4,5.9) if autumn else (4.9,5.4)
  label_size=(8.0,8.7) if autumn else (7.3,7.9)
  page=doc[0]
  digits={chr((0xf6b1 if autumn else 0xf6be)+i):str(i) for i in range(10)}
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
  label_codes=set()
  for bb in page.get_text("rawdict")["blocks"]:
   for ll in bb.get("lines",[]):
    for ss in ll["spans"]:
     if label_size[0]<ss["size"]<label_size[1]:
      label_codes.update(c["c"] for c in ss["chars"] if 0xf000<=ord(c["c"])<=0xffff)
  if len(label_codes)!=10 or max(map(ord,label_codes))-min(map(ord,label_codes))!=9:raise RuntimeError("Unverified row-label digit font")
  row_digits={chr(min(map(ord,label_codes))+i):str(i) for i in range(10)}
  def row_decode(s):return "".join(row_digits.get(c,c) for c in s)
  unassigned=[]
  for block in page.get_text("rawdict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     text=row_decode("".join(c["c"] for c in span["chars"])).strip()
     if label_size[0]<span["size"]<label_size[1] and text.isdecimal() and 1<=int(text)<=30:
      label.append({"row":int(text),"point":span["origin"]})
     if seat_size[0]<span["size"]<seat_size[1]:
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
  # The official Autumn figure removes rows 1 and 2; hidden PDF label objects remain underneath its stage/legend.
  # Keep hidden label objects for geometric alignment, but export only reviewed visible row ranges.
  # Each side block has its own real row slope. Match complete row bands to the
  # printed aisle labels; do not project a horizontal centre label onto angled seats.
  import statistics
  seats=[];unknown=[]
  for floor in (1,2):
   labs=[l for l in label if l["floor"]==floor]
   columns=[]
   for x in sorted(l["point"][0] for l in labs):
    if not columns or x-columns[-1][-1]>6:columns.append([x])
    else:columns[-1].append(x)
   if len(columns)!=2:raise RuntimeError("Expected two independently printed aisle label columns")
   cuts=[statistics.median(xs) for xs in columns]
   expected=list(range(3,23 if autumn else 27)) if floor==1 else list(range(1,12 if autumn else 16))
   rows=sorted(set(l["row"] for l in labs if l["row"] in expected))
   if rows!=expected:raise RuntimeError(f"Printed row labels mismatch {source['file']} floor {floor}: {rows} expected {expected}; split {split}")
   for block in range(3):
    members=[p for p in numbered if (1 if p["center"][1]<split else 2)==floor and sum(p["center"][0]>x for x in cuts)==block]
    slopes=[]
    for poly in members:
     edges=[(poly["points"][(i+1)%4][0]-poly["points"][i][0],poly["points"][(i+1)%4][1]-poly["points"][i][1]) for i in range(4)]
     edge=next(e for e in edges if e[0]>0 and abs(e[0])>abs(e[1]))
     slopes.append(edge[1]/edge[0])
    slope=statistics.median(slopes)
    ordered=sorted(members,key=lambda p:p["center"][1]-slope*p["center"][0])
    bands=[]
    for p in ordered:
     ordinate=p["center"][1]-slope*p["center"][0]
     if not bands or ordinate-bands[-1][-1][0]>4:bands.append([])
     bands[-1].append((ordinate,p))
    if autumn:
     # Match each existing seat band to a printed label using the actual block slope.
     # The base PDF contains one removed front band in each side block.
     adjacent=[l for l in labs if block==1 or abs(l["point"][0]-cuts[0 if block==0 else 1])<6]
     labproj={r:statistics.median(l["point"][1]-slope*l["point"][0] for l in adjacent if l["row"]==r) for r in set(l["row"] for l in adjacent)}
     bandproj=[statistics.median(p["origin"][1]-slope*p["origin"][0] for v,p in band) for band in bands]
     offsets=[bp-min(labproj.values(),key=lambda lp:abs(bp-lp)) for bp in bandproj]
     offset=statistics.median(offsets)
     matched=[]
     for bp,band in zip(bandproj,bands):
      scores=sorted((abs(bp-lp-offset),r) for r,lp in labproj.items())
      if scores[0][0]>3.5 or scores[1][0]-scores[0][0]<5:raise RuntimeError(f"Ambiguous official row {floor} {block}: {scores[:2]}")
      row=scores[0][1]
      if row in expected:matched.append((row,band))
     if sorted(r for r,b in matched)!=expected:raise RuntimeError(f"Visible row-band mismatch {floor} {block}: {[r for r,b in matched]} vs {expected}")
    else:
     if len(bands)!=len(rows):raise RuntimeError(f"Official row-band mismatch: floor {floor} block {block}: {len(bands)} vs {len(rows)}")
     matched=list(zip(rows,bands))
    for row,band in matched:
     spread=max(v for v,p in band)-min(v for v,p in band)
     if spread>1:print("BAND_SPREAD "+json.dumps({"floor":floor,"block":block,"row":row,"spread":spread,"seats":[[p["number"],p["center"]] for v,p in band]}),flush=True)
     if spread>5.5:raise RuntimeError("Non-collinear seat band")
     for ordinate,poly in band:
      seats.append({"floor":str(floor),"row":str(row),"number":str(poly["number"]),"block":str(block+1),"points":[[round(x,3),round(y,3)] for x,y in poly["points"]]})
  raster=page.get_pixmap(matrix=fitz.Matrix(4,4),colorspace=fitz.csGRAY,alpha=False)
  pixels=raster.samples
  def gray(x,y):
   px=max(0,min(raster.width-1,round(x*4)));py=max(0,min(raster.height-1,round(y*4)))
   return pixels[py*raster.stride+px]
  visible=[];excluded=[]
  for seat in seats:
   pts=seat["points"];cx=sum(p[0] for p in pts)/4;cy=sum(p[1] for p in pts)/4
   brightness=[gray(cx+(p[0]-cx)*a,cy+(p[1]-cy)*a) for p in pts for a in (.15,.35,.55)]
   edge_hits=0
   for a,b in zip(pts,pts[1:]+pts[:1]):
    mx=(a[0]+b[0])/2;my=(a[1]+b[1])/2
    # Look on both sides of the exact PDF outline to tolerate anti-aliasing.
    if min(gray(mx+dx,my+dy) for dx in (-.25,0,.25) for dy in (-.25,0,.25))<170:edge_hits+=1
   reason="covered_dark" if sum(v>80 for v in brightness)<3 else None
   # Pricing legends can cover outlines, but the PDF still explicitly carries the seat polygon and number.
   if reason:excluded.append(dict(seat,reason=reason))
   else:visible.append(seat)
  print("VISIBILITY_CHECK "+json.dumps({"source":source["file"],"visible":len(visible),"excluded":len(excluded),"excludedBy":collections.Counter(s["reason"] for s in excluded),"examples":[{"floor":s["floor"],"row":s["row"],"number":s["number"],"reason":s["reason"]} for s in excluded[:25]]}),flush=True)
  seats=visible
  keys=[(s["floor"],s["row"],s["number"]) for s in seats]
  counts=collections.Counter((s["floor"],s["row"]) for s in seats)
  print("EXTRACTION_CHECK "+json.dumps({"polygons":len(polygons),"numbered":len(numbered),"assigned":len(seats),"unknown":len(unknown),"unassignedGlyphs":len(unassigned),"unique":len(set(keys)),"floorGap":gap,"rowCounts":[[list(k),v] for k,v in sorted(counts.items())],"unknownExamples":unknown[:12]},ensure_ascii=False),flush=True)
  print("EXTRACTED_SEATS "+json.dumps({"source":source,"viewBox":list(page.rect),"rowLabels":[{"floor":str(l["floor"]),"row":str(l["row"]),"x":round(l["point"][0],3),"y":round(l["point"][1],3)} for l in label if not autumn or l["floor"]==2 or l["row"]>=3],"seats":seats,"unavailableSeats":excluded},ensure_ascii=False),flush=True)
