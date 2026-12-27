import fitz,json,math,statistics,collections
from pathlib import Path
def cross(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def inside(point,poly):
 yes=False;j=len(poly)-1
 for i in range(len(poly)):
  a,b=poly[i],poly[j]
  if (a[1]>point[1])!=(b[1]>point[1]) and point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]:yes=not yes
  j=i
 return yes
def geometry(d):
 path=[];flat=[];lines=[];last=None
 def fmt(p):return f"{p[0]:.3f},{p[1]:.3f}"
 items=[]
 for item in d["items"]:
  if item[0]=="re":
   r=item[1];p=[r.tl,r.tr,r.br,r.bl];items.extend(("l",p[i],p[(i+1)%4]) for i in range(4))
  elif item[0]=="qu":
   q=item[1];p=[q.ul,q.ur,q.lr,q.ll];items.extend(("l",p[i],p[(i+1)%4]) for i in range(4))
  else:items.append(item)
 for item in items:
  kind=item[0]
  if kind not in ("l","c"):return None
  a=tuple(item[1])
  if last is None or math.dist(last,a)>.01:path.append("M"+fmt(a));flat.append(a)
  if kind=="l":
   b=tuple(item[2]);path.append("L"+fmt(b));flat.append(b);lines.append((a,b));last=b
  else:
   b,c,e=map(tuple,item[2:]);path.append("C"+fmt(b)+" "+fmt(c)+" "+fmt(e))
   for i in range(1,9):
    t=i/8;flat.append(tuple((1-t)**3*a[k]+3*(1-t)**2*t*b[k]+3*(1-t)*t*t*c[k]+t**3*e[k] for k in (0,1)))
   last=e
 if d["closePath"]:path.append("Z")
 if len(flat)<4:return None
 horizontal=[(b[0]-a[0],b[1]-a[1]) for a,b in lines if abs(b[0]-a[0])>abs(b[1]-a[1])]
 if not horizontal:return None
 dx,dy=max(horizontal,key=lambda v:abs(v[0]))
 if dx<0:dx,dy=-dx,-dy
 length=math.hypot(dx,dy);ux,uy=dx/length,dy/length
 local=[(x*ux+y*uy,-x*uy+y*ux) for x,y in flat];us=[p[0] for p in local];vs=[p[1] for p in local]
 points=[(u*ux-v*uy,u*uy+v*ux) for u,v in ((min(us),min(vs)),(max(us),min(vs)),(max(us),max(vs)),(min(us),max(vs)))]
 return {"path":" ".join(path),"flat":flat,"points":points,"slope":uy/ux,"center":((d["rect"].x0+d["rect"].x1)/2,(d["rect"].y0+d["rect"].y1)/2),"area":(max(us)-min(us))*(max(vs)-min(vs)),"chars":[]}
for source in json.loads(Path("seat-research/index.json").read_text()):
 if source["file"]!="09770019.pdf":continue
 try:
  doc=fitz.open("seat-research/"+source["file"])
  import math
  autumn=True
  seat_size=(5.0,6.1)
  label_size=(6.8,7.2)
  page=doc[0]
  codes={c["c"] for b in page.get_text("rawdict")["blocks"] for l in b.get("lines",[]) for s in l["spans"] if seat_size[0]<s["size"]<seat_size[1] for c in s["chars"] if 0xf000<=ord(c["c"])<0xffff}
  # Verified against the source's printed centre row 2: 14 through 28.
  numeric_codes={chr(0xf6b1+i) for i in range(10)}
  if not numeric_codes.issubset(codes):raise RuntimeError(f"Missing calibrated digits: {sorted(codes)}")
  digits={str(i):str(i) for i in range(10)}
  digits.update({chr(0xff10+i):str(i) for i in range(10)})
  digits.update({chr(0xf6b1+i):str(i) for i in range(10)})
  def decode(s):return "".join(digits.get(c,c) for c in s)
  polygons=[]
  for drawing in page.get_drawings():
   if len(drawing["items"]) not in (1,4,5,6) or not (6<drawing["rect"].width<14 and 7<drawing["rect"].height<16):continue
   g=geometry(drawing)
   if not g or not 45<g["area"]<180:continue
   old=next((p for p in polygons if math.dist(p["center"],g["center"])<1),None)
   if old:
    if old["area"]<g["area"]:old.update(g)
   else:polygons.append(g)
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
  if label_codes and (len(label_codes)!=10 or max(map(ord,label_codes))-min(map(ord,label_codes))!=9):raise RuntimeError("Unverified row-label digit font")
  row_digits={chr(min(map(ord,label_codes))+i):str(i) for i in range(10)} if label_codes else {str(i):str(i) for i in range(10)}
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
       matches=[p for p in polygons if inside(((char["bbox"][0]+char["bbox"][2])/2,(char["bbox"][1]+char["bbox"][3])/2),p["points"])]
       if len(matches)==1:matches[0]["chars"].append({"text":digits[char["c"]],"origin":char["origin"],"dir":line["dir"]})
       else:
        unassigned.append(char)
        if char["c"]=="４":print("MTG_FULLWIDTH_ASSIGNMENT "+json.dumps({"bbox":char["bbox"],"origin":char["origin"],"matches":[p["center"] for p in matches]}),flush=True)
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
    if not columns or x-columns[-1][-1]>25:columns.append([x])
    else:columns[-1].append(x)
   if len(columns)!=2:raise RuntimeError("Expected two independently printed aisle label columns")
   cuts=[statistics.median(xs) for xs in columns]
   expected=sorted(set(l["row"] for l in labs))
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
     expected_block=list(range(3,22)) if floor==1 and block==2 else list(range(3,23)) if floor==1 and block==0 else list(range(2,23)) if floor==1 else list(range(1,13))
     for bp,band in zip(bandproj,bands):
      scores=sorted((abs(bp-lp-offset),r) for r,lp in labproj.items())
      if scores[0][0]>6 or scores[1][0]-scores[0][0]<5:raise RuntimeError(f"Ambiguous official row {floor} {block}: {scores[:2]}")
      row=scores[0][1]
      if row in expected_block:matched.append((row,band))
     merged=collections.defaultdict(list)
     for row,band in matched:merged[row].extend(band)
     matched=sorted(merged.items())
     if sorted(r for r,b in matched)!=expected_block:raise RuntimeError(f"Visible row-band mismatch {floor} {block}: {[r for r,b in matched]} vs {expected}")
    else:
     if len(bands)!=len(rows):raise RuntimeError(f"Official row-band mismatch: floor {floor} block {block}: {len(bands)} vs {len(rows)}")
     matched=list(zip(rows,bands))
    for row,band in matched:
     spread=max(v for v,p in band)-min(v for v,p in band)
     if spread>1:print("BAND_SPREAD "+json.dumps({"floor":floor,"block":block,"row":row,"spread":spread,"seats":[[p["number"],p["center"]] for v,p in band]}),flush=True)
     if spread>6.5:raise RuntimeError("Non-collinear seat band")
     for ordinate,poly in band:
      seats.append({"floor":str(floor),"row":str(row),"number":str(poly["number"]),"block":str(block+1),"points":[[round(x,3),round(y,3)] for x,y in poly["points"]],"path":poly["path"]})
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
  seats=[s for s in visible if not(s["floor"]=="1" and s["row"] in ("10","11") and s["block"]=="1" and int(s["number"])<=4)]
  keys=[(s["floor"],s["row"],s["number"]) for s in seats]
  counts=collections.Counter((s["floor"],s["row"]) for s in seats)
  print("EXTRACTION_CHECK "+json.dumps({"polygons":len(polygons),"numbered":len(numbered),"assigned":len(seats),"unknown":len(unknown),"unassignedGlyphs":len(unassigned),"unique":len(set(keys)),"floorGap":gap,"rowCounts":[[list(k),v] for k,v in sorted(counts.items())],"unknownExamples":unknown[:12]},ensure_ascii=False),flush=True)
  identities=[(s["floor"],s["row"],s["number"]) for s in seats]
  if len(set(identities))!=len(identities):
   duplicates={k:v for k,v in collections.Counter(identities).items() if v>1}
   print("MTG_GLYPH_INSPECT "+json.dumps([dict(font=s["font"],size=s["size"],chars=[dict(c=c["c"],code=ord(c["c"]),bbox=c["bbox"],origin=c["origin"]) for c in s["chars"] if 495<c["origin"][0]<520 and 280<c["origin"][1]<300]) for b in page.get_text("rawdict")["blocks"] for l in b.get("lines",[]) for s in l["spans"] if any(495<c["origin"][0]<520 and 280<c["origin"][1]<300 for c in s["chars"])]),flush=True)
   print("MTG_DUPLICATE_REVIEW "+json.dumps([s for s in seats if (s["floor"],s["row"],s["number"]) in duplicates]),flush=True)
   raise RuntimeError("Duplicate source identities; manual review required")
  centre=sorted(int(s["number"]) for s in seats if s["floor"]=="1" and s["row"]=="2" and s["block"]=="2")
  if centre!=list(range(14,29)):raise RuntimeError(f"First printed row calibration failed: {centre}")
  result={"source":source,"viewBox":list(page.rect),"rowLabels":[{"floor":str(l["floor"]),"row":str(l["row"]),"x":round(l["point"][0],3),"y":round(l["point"][1],3)} for l in label],"seats":seats,"unavailableSeats":excluded}
  Path("seat-research/mtg-candidate.json").write_text(json.dumps(result,ensure_ascii=False))
  print("MTG_EXTRACTED_SEATS "+json.dumps(result,ensure_ascii=False),flush=True)
  
 except Exception as exc:
  print("MTG_RESEARCH_UNRESOLVED "+json.dumps({"reason":str(exc)}),flush=True)
  raise
