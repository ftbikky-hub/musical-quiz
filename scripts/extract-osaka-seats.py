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
 if source["file"]!="09210079.pdf":continue
 try:
  doc=fitz.open("seat-research/"+source["file"]);page=doc[0];candidates=[]
  for d in page.get_drawings():
   if len(d["items"]) not in (1,4,5) or not (6<d["rect"].width<14 and 7<d["rect"].height<15):continue
   g=geometry(d)
   if not g or not 55<g["area"]<160:continue
   old=next((p for p in candidates if math.dist(p["center"],g["center"])<1),None)
   if old:
    if g["area"]>old["area"]:old.update(g)
   else:candidates.append(g)
  codes=set();spans=[]
  for block in page.get_text("rawdict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     spans.append(span)
     if 6.9<span["size"]<7.4:codes.update(c["c"] for c in span["chars"] if 0xf000<ord(c["c"])<0xffff)
  if len(codes)!=10 or max(map(ord,codes))-min(map(ord,codes))!=9:raise RuntimeError(f"Unverified official numeric font: {sorted(codes)}")
  digits={chr(min(map(ord,codes))+i):str(i) for i in range(10)};labels=[];unassigned=[]
  for span in spans:
   text="".join(c["c"] for c in span["chars"]).strip()
   if (13.1<span["size"]<13.4 or 13.8<span["size"]<14.1) and len(text)==1 and "A"<=text<="U":labels.append({"row":text,"point":span["origin"]})
   if 6.9<span["size"]<7.4:
    for ch in span["chars"]:
     if ch["c"] not in digits:continue
     point=(ch["origin"][0],ch["origin"][1]-span["size"]*.2)
     matches=[g for g in candidates if inside(point,g["flat"])]
     if len(matches)==1:matches[0]["chars"].append({"c":digits[ch["c"]],"point":point,"baseline":ch["origin"]})
     else:unassigned.append({"c":digits[ch["c"]],"point":point,"matches":len(matches)})
  numbered=[]
  for g in candidates:
   if not g["chars"]:continue
   text="".join(ch["c"] for ch in sorted(g["chars"],key=lambda c:c["point"][0]))
   if not text.isdecimal() or not 1<=int(text)<=50:continue
   g["number"]=str(int(text));g["baseline"]=(statistics.mean(c["baseline"][0] for c in g["chars"]),statistics.mean(c["baseline"][1] for c in g["chars"]));numbered.append(g)
  ys=sorted(set(g["center"][1] for g in numbered));gap=max(zip(ys,ys[1:]),key=lambda p:p[1]-p[0]);split=sum(gap)/2
  for l in labels:l["floor"]=1 if l["point"][1]<split else 2
  seats=[];alignment=[]
  for floor in (1,2):
   labs=[l for l in labels if l["floor"]==floor];columns=[]
   for x in sorted(l["point"][0] for l in labs):
    if not columns or x-columns[-1][-1]>25:columns.append([x])
    else:columns[-1].append(x)
   if len(columns)!=2:raise RuntimeError(f"Official aisle-label columns do not match floor={floor} split={split} ys={ys[:3]}..{ys[-3:]} columns={columns}")
   cuts=[statistics.median(xs) for xs in columns]
   for block in range(3):
    members=[g for g in numbered if (1 if g["center"][1]<split else 2)==floor and sum(g["center"][0]>x for x in cuts)==block]
    slope=statistics.median(g["slope"] for g in members)
    ordered=sorted(members,key=lambda g:g["center"][1]-slope*g["center"][0]);bands=[]
    for g in ordered:
     v=g["center"][1]-slope*g["center"][0]
     if not bands or v-bands[-1][-1][0]>5:bands.append([])
     bands[-1].append((v,g))
    adjacent=[l for l in labs if block==1 or (l["point"][0]<sum(cuts)/2 if block==0 else l["point"][0]>sum(cuts)/2)]
    labproj={r:statistics.median(l["point"][1]-slope*l["point"][0] for l in adjacent if l["row"]==r) for r in set(l["row"] for l in adjacent)}
    bandproj=[statistics.median(g["baseline"][1]-slope*g["baseline"][0] for v,g in band) for band in bands]
    offsets=[v-min(labproj.values(),key=lambda p:abs(v-p)) for v in bandproj];offset=statistics.median(offsets)
    expected=list("CDEFGHIJKLMNOPQRSTU" if block==1 else "BCDEFGHIJKLMNOPQRST" if block==0 else "BCDEFGHIJKLMNOPQRSTU") if floor==1 else list("ABCDEFGHIJKL" if block==1 else "ABCDEFGHIJKLM")
    found=[]
    for v,band in zip(bandproj,bands):
     scores=sorted((abs(v-lp-offset),r) for r,lp in labproj.items())
     if scores[0][0]>4 or scores[1][0]-scores[0][0]<4:raise RuntimeError(f"Ambiguous printed row {floor} {block}: {scores[:2]}")
     row=scores[0][1]
     if row not in expected:continue
     found.append(row)
     for _,g in band:seats.append({"floor":str(floor),"row":row,"number":g["number"],"block":str(block+1),"points":[[round(x,3),round(y,3)] for x,y in g["points"]],"path":g["path"]})
    alignment.append([floor,block,found])
    if sorted(found)!=expected:raise RuntimeError(f"Official letter rows mismatch: {floor} {block}: {found} vs {expected}")
  pix=page.get_pixmap(matrix=fitz.Matrix(4,4),colorspace=fitz.csGRAY,alpha=False);pixels=pix.samples
  def gray(x,y):return pixels[max(0,min(pix.height-1,round(y*4)))*pix.stride+max(0,min(pix.width-1,round(x*4)))]
  visible=[];masked=[]
  for s in seats:
   cx=sum(p[0] for p in s["points"])/4;cy=sum(p[1] for p in s["points"])/4
   brightness=[gray(cx+(x-cx)*a,cy+(y-cy)*a) for x,y in s["points"] for a in (.15,.35,.55)]
   if sum(v>80 for v in brightness)<3:masked.append(s)
   else:visible.append(s)
  keys=[(s["floor"],s["row"],s["number"]) for s in visible]
  if len(keys)!=len(set(keys)):raise RuntimeError("Duplicate official seat identity")
  # Calibrate the source's embedded digit map against the first complete printed centre row.
  center=sorted(int(s["number"]) for s in visible if s["floor"]=="1" and s["row"]=="C" and s["block"]=="2")
  if center!=list(range(12,28)):raise RuntimeError(f"Printed first-row digit calibration failed: {center}")
  print("OSAKA_EXTRACTION_CHECK "+json.dumps({"candidates":len(candidates),"numbered":len(numbered),"visible":len(visible),"masked":len(masked),"unassigned":unassigned[:10],"alignment":alignment}),flush=True)
  print("OSAKA_EXTRACTED_SEATS "+json.dumps({"source":source,"viewBox":list(page.rect),"rowLabels":[{"floor":str(l["floor"]),"row":l["row"],"x":round(l["point"][0],3),"y":round(l["point"][1],3)} for l in labels if l["floor"]==2 or l["row"]>="B"],"seats":visible,"unavailableSeats":masked},ensure_ascii=False),flush=True)
 except Exception as exc:
  print("OSAKA_RESEARCH_UNRESOLVED "+json.dumps({"file":source["file"],"reason":str(exc)}),flush=True)
