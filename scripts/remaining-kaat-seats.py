import fitz,json,math,cmath,statistics,collections,base64
from pathlib import Path
from remaining_glyphs import match_boundary,boundary
def geometry(d):
 pts=[];commands=[]
 for item in d["items"]:
  if item[0] not in ("l","c"):return None
  commands.append(item[0])
  pts.extend(complex(p.x,p.y) for p in item[1:])
 if not pts:return None
 origin=pts[0];dist=max(abs(p-origin) for p in pts)
 if not 3<math.hypot(d["rect"].width,d["rect"].height)<8:return None
 basis=next((p-origin for p in pts if abs(p-origin)>dist*.6),None)
 if not basis:return None
 return {"pts":pts,"commands":commands,"normalized":[(p-origin)/basis for p in pts],"basis":basis,"origin":origin,"rect":d["rect"],"drawing":d}
def det(a,b):return a.real*b.imag-a.imag*b.real
def affine(g,t):
 if g["commands"]!=t["commands"] or len(g["pts"])!=len(t["pts"]):return (1e9,0,0,0)
 p0=t["pts"][0];q0=g["pts"][0]
 ia=max(range(len(t["pts"])),key=lambda i:abs(t["pts"][i]-p0))
 a=t["pts"][ia]-p0
 ib=max(range(len(t["pts"])),key=lambda i:abs(det(a,t["pts"][i]-p0)))
 b=t["pts"][ib]-p0;A=g["pts"][ia]-q0;B=g["pts"][ib]-q0
 td=det(a,b);gd=det(A,B)
 if abs(td)<.0001 or abs(gd)<.0001:return (1e9,0,0,0)
 def norm(p,x,y,d):return complex(det(p,y)/d,det(x,p)/d)
 err=max(abs(norm(p-p0,a,b,td)-norm(q-q0,A,B,gd)) for p,q in zip(t["pts"],g["pts"]))
 mx=A*b.imag/td-B*a.imag/td;my=-A*b.real/td+B*a.real/td
 return err,mx,my,math.sqrt(abs(det(mx,my)))
def error(a,b):return affine(a,b)[0]

outline_geometry=geometry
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

chair_geometry=geometry


source=next(s for s in json.loads(Path("seat-research/index.json").read_text()) if s["file"]=="09180079.pdf")
page=fitz.open("seat-research/"+source["file"])[0];drawings=page.get_drawings()
def glyph(items):
 points=[p for item in items for p in item[1:]]
 if not points:return None
 rect=fitz.Rect(min(p.x for p in points),min(p.y for p in points),max(p.x for p in points),max(p.y for p in points))
 return {"drawing":{"items":items},"rect":rect,"angles":(0,)}
def split_items(items,angle=0):
 rotated=[]
 for item in items:
  if item[0] not in ("l","c"):return []
  pts=[complex(p.x,p.y)*cmath.exp(1j*angle) for p in item[1:]]
  rotated.append((item[0],*[fitz.Point(p.real,p.imag) for p in pts]))
 intervals=sorted((min(p.x for p in item[1:]),max(p.x for p in item[1:])) for item in rotated)
 ranges=[]
 for lo,hi in intervals:
  if not ranges or lo-ranges[-1][1]>.01:ranges.append([lo,hi])
  else:ranges[-1][1]=max(ranges[-1][1],hi)
 return [glyph([item for item in rotated if min(p.x for p in item[1:])>=lo-.001 and max(p.x for p in item[1:])<=hi+.001]) for lo,hi in ranges]
cal=sorted([d for d in drawings if d["fill"] is not None and max(d["fill"])<.4 and 1.8<d["rect"].height<2.6 and 263<d["rect"].x0<345 and 85<d["rect"].y0<91],key=lambda d:d["rect"].x0)
if len(cal)!=16:raise RuntimeError("KAAT printed row-four reference differs")
templates=collections.defaultdict(list)
templates["1"].extend(glyph(d["items"]) for d in cal[:2])
for number,d in zip(range(12,26),cal[2:]):
 parts=split_items(d["items"])
 if len(parts)!=2:raise RuntimeError("Expected two visible numeric glyphs")
 for char,g in zip(str(number),parts):templates[char].append(g)
if set(templates)!=set("0123456789"):raise RuntimeError("Incomplete KAAT digit reference")
pix=page.get_pixmap(matrix=fitz.Matrix(6,6),colorspace=fitz.csGRAY,alpha=False);pixels=pix.samples
def gray(x,y):return pixels[max(0,min(pix.height-1,round(y*6)))*pix.stride+max(0,min(pix.width-1,round(x*6)))]
chairs=[]
for d in drawings:
 r=d["rect"]
 if not(2.5<r.width<8.5 and 2.5<r.height<8.5) or d["fill"] is not None and max(d["fill"])<.8:continue
 g=chair_geometry(d)
 if not g or not 12<g["area"]<65 or any(math.dist(g["center"],q["center"])<.3 for q in chairs):continue
 g["side"]=r.width>r.height
 if not g["side"] and len(d["items"])<5:continue # wheelchair-position labels are square, not rounded chairs
 x,y=g["center"]
 if sum(gray(x+(a-x)*v,y+(b-y)*v)>100 for a,b in g["points"] for v in (.35,.65))<3:continue
 chairs.append(g)
def within(point,poly):
 signs=[(poly[(i+1)%4][0]-poly[i][0])*(point[1]-poly[i][1])-(poly[(i+1)%4][1]-poly[i][1])*(point[0]-poly[i][0]) for i in range(4)]
 return all(v>=-.1 for v in signs) or all(v<=.1 for v in signs)
ink=[]
for d in drawings:
 r=d["rect"]
 if d["fill"] is None or max(d["fill"])>=.4 or not(.3<min(r.width,r.height)<4 and max(r.width,r.height)<6):continue
 g=glyph(d["items"])
 if g is None:continue
 b=boundary(g);b=b[::max(1,len(b)//48)]
 if sum(min(gray(p.real+dx,p.imag+dy) for dx in (-.12,0,.12) for dy in (-.12,0,.12))<180 for p in b)<len(b)*.4:continue
 if any(abs(r.x0-q["rect"].x0)<.1 and abs(r.y0-q["rect"].y0)<.1 and abs(r.width-q["rect"].width)<.1 and abs(r.height-q["rect"].height)<.1 for q in ink):continue
 ink.append(d)
unknown=[]
for c in chairs:
 angle=-math.atan(c["slope"])
 if c["side"]:angle+=-math.pi/2 if c["center"][0]<300 else math.pi/2
 inside=[d for d in ink if within(((d["rect"].x0+d["rect"].x1)/2,(d["rect"].y0+d["rect"].y1)/2),c["points"])]
 components=[]
 for d in inside:components.extend(split_items(d["items"],angle))
 components.sort(key=lambda g:g["rect"].x0)
 text=""
 for g in components:
  scores=sorted((min(match_boundary(g,t) for t in refs),char) for char,refs in templates.items())
  if scores[0][0]>.045 or scores[1][0]-scores[0][0]<.02:text="";break
  text+=scores[0][1]
 if not components and c["center"][1]<70:continue # erased former front-centre row beneath the stage overlay
 if not text.isdecimal() or not 1<=int(text)<=40:unknown.append({"center":c["center"],"side":c["side"],"text":text,"components":len(components)});continue
 c["number"]=text
seats=[]
for floor in (1,2,3):
 members=[c for c in chairs if "number" in c and (1 if c["center"][1]<370 else 2 if c["center"][1]<600 else 3)==floor]
 for block in range(3):
  group=[c for c in members if not c["side"] and sum(c["center"][0]>cut for cut in (257,348))==block]
  if not group:raise RuntimeError("Missing KAAT main block")
  slope=statistics.median(c["slope"] for c in group)
  ordered=sorted(group,key=lambda c:c["center"][1]-slope*c["center"][0]);bands=[]
  for c in ordered:
   v=c["center"][1]-slope*c["center"][0]
   if not bands or v-statistics.median(q["center"][1]-slope*q["center"][0] for q in bands[-1])>2:bands.append([])
   bands[-1].append(c)
  names=[str(n) for n in (list(range(3 if block==1 else 2,9))+list(range(10,26)))] if floor==1 else ["A"+str(n) for n in range(1,6)] if floor==2 else ["B"+str(n) for n in range(1,7)]
  print("KAAT_MAIN_ROWS "+json.dumps({"floor":floor,"block":block,"expected":names,"bands":[[statistics.median(c["center"][1]-slope*c["center"][0] for c in b),[c["number"] for c in b]] for b in bands],"unknown":unknown}),flush=True)
  if len(bands)!=len(names):raise RuntimeError("KAAT visible row-band mismatch")
  for row,band in zip(names,bands):
   for c in band:seats.append({"floor":str(floor),"row":row,"number":c["number"],"block":str(block+1),"points":c["points"],"path":c["path"]})
 for direction in ("L","R"):
  group=[c for c in members if c["side"] and (c["center"][0]<300)==(direction=="L")]
  if not group:raise RuntimeError("Missing KAAT side section")
  tangents=[(b["center"][0]-a["center"][0])/(b["center"][1]-a["center"][1]) for a in group for b in group if 3<abs(b["center"][1]-a["center"][1])<8 and abs((b["center"][0]-a["center"][0])/(b["center"][1]-a["center"][1]))<.15]
  slope=statistics.median(tangents)
  ordered=sorted(group,key=lambda c:c["center"][0]-slope*c["center"][1])
  vals=[c["center"][0]-slope*c["center"][1] for c in ordered]
  gap=max(range(len(vals)-1),key=lambda i:vals[i+1]-vals[i]);cut=(vals[gap]+vals[gap+1])/2
  for c in ordered:
   outer=(c["center"][0]-slope*c["center"][1]<cut)==(direction=="L")
   row=("" if floor==1 else "A" if floor==2 else "B")+direction+("2" if outer else "1")
   seats.append({"floor":str(floor),"row":row,"number":c["number"],"block":row,"points":c["points"],"path":c["path"],"kind":"standing" if floor>1 and outer else "seat"})
print("KAAT_SIDE_REVIEW "+json.dumps([{"floor":s["floor"],"row":s["row"],"number":s["number"],"kind":s["kind"]} for s in seats if s["row"][0] in "LR"]),flush=True)
keys=[(s["floor"],s["row"],s["number"]) for s in seats]
duplicates={str(k):[s for s in seats if (s["floor"],s["row"],s["number"])==k] for k,v in collections.Counter(keys).items() if v>1}
print("KAAT_DUPLICATES "+json.dumps(duplicates),flush=True)
if duplicates:raise RuntimeError("Duplicate KAAT identity")
result={"source":source,"viewBox":list(page.rect),"seats":seats,"unavailableSeats":[],"unknown":unknown}
Path("seat-research/kaat-candidate.json").write_text(json.dumps(result))
print("KAAT_RESEARCH_CANDIDATE "+json.dumps(result),flush=True)
