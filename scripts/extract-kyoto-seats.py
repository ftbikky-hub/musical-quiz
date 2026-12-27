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

source=next(s for s in json.loads(Path("seat-research/index.json").read_text()) if s["file"]=="09780085.pdf")
page=fitz.open("seat-research/"+source["file"])[0]
drawings=page.get_drawings()
glyph_candidates=[g for d in drawings if d["fill"] is not None and max(d["fill"])<.4 for g in [outline_geometry(d)] if g]
calibration=sorted([g for g in glyph_candidates if 238<g["rect"].x0<344 and 91<g["rect"].y0<99],key=lambda g:g["rect"].x0)
sequence="".join(str(n) for n in range(9,20))
print("KYOTO_CALIBRATION "+json.dumps({"count":len(calibration),"expected":len(sequence),"rects":[list(g["rect"]) for g in calibration]}),flush=True)
if len(calibration)!=len(sequence):raise RuntimeError("Review the printed B-row calibration")
templates={}
for digit,g in zip(sequence,calibration):
 if digit in templates and error(g,templates[digit])>.025:raise RuntimeError("Printed repeated glyph mismatch")
 templates[digit]=g
if set(templates)!=set("0123456789"):raise RuntimeError("Incomplete numeric alphabet")
glyphs=[]
for g in glyph_candidates:
 matches=[]
 for digit,t in templates.items():
  err,mx,my,ratio=affine(g,t)
  if err<.025 and .8<ratio<1.2 and mx.real>0 and my.imag>0 and abs(cmath.phase(mx))<.1:matches.append(digit)
 if not matches:matches=[digit for digit,t in templates.items() if match_boundary(g,t)<.04]
 if len(matches)==1:glyphs.append(dict(g,char=matches[0]))
raster=page.get_pixmap(matrix=fitz.Matrix(5,5),colorspace=fitz.csGRAY,alpha=False);pixels=raster.samples
def gray(x,y):return pixels[max(0,min(raster.height-1,round(y*5)))*raster.stride+max(0,min(raster.width-1,round(x*5)))]
glyphs=[g for g in glyphs if sum(min(gray(p.real+dx,p.imag+dy) for dx in (-.2,0,.2) for dy in (-.2,0,.2))<180 for p in boundary(g))>len(boundary(g))*.35]
unique=[]
for g in glyphs:
 if not any(g["char"]==q["char"] and abs((g["rect"].x0+g["rect"].x1)-(q["rect"].x0+q["rect"].x1))<.3 and abs((g["rect"].y0+g["rect"].y1)-(q["rect"].y0+q["rect"].y1))<.3 for q in unique):unique.append(g)
glyphs=unique
def within(pt,poly):
 signs=[(poly[(i+1)%4][0]-poly[i][0])*(pt[1]-poly[i][1])-(poly[(i+1)%4][1]-poly[i][1])*(pt[0]-poly[i][0]) for i in range(4)]
 return all(v>=-.1 for v in signs) or all(v<=.1 for v in signs)
polygons=[]
for d in drawings:
 if not (8<d["rect"].width<12 and 10<d["rect"].height<14 and len(d["items"]) in (1,4,5,6)):continue
 g=chair_geometry(d)
 if not g or any(math.dist(p["center"],g["center"])<1 for p in polygons):continue
 polygons.append(g)
numbered=[];unknown=[]
for p in polygons:
 if p["center"][0]<180 and 250<p["center"][1]<285:continue # official wheelchair bay across L/M
 if p["center"][1]<90:continue # official stage overlay covers the old A-row objects
 cx,cy=p["center"]
 if sum(gray(cx+(x-cx)*v,cy+(y-cy)*v)>100 for x,y in p["points"] for v in (.35,.55,.75))<5:continue
 chars=sorted([g for g in glyphs if within(((g["rect"].x0+g["rect"].x1)/2,(g["rect"].y0+g["rect"].y1)/2),p["points"])],key=lambda g:g["rect"].x0)
 text="".join(g["char"] for g in chars)
 if not text.isdecimal() or not 1<=int(text)<=40:unknown.append(p["center"]);continue
 numbered.append(dict(p,number=text))
output=[]
for floor,names in [(1,list("BCDEFGHIJKLMNOPQRSTUVWXYZ")),(2,["2"+c for c in "ABCDEFGHIJ"])]:
 members=[p for p in numbered if (1 if p["center"][1]<550 else 2)==floor]
 middle=sorted([p for p in members if 227<p["center"][0]<353],key=lambda p:p["center"][1])
 bands=[]
 for p in middle:
  if not bands or p["center"][1]-statistics.median(s["center"][1] for s in bands[-1])>4:bands.append([])
  bands[-1].append(p)
 print("KYOTO_ROWS "+json.dumps({"floor":floor,"names":names,"bands":[[statistics.median(p["center"][1] for p in b),[p["number"] for p in sorted(b,key=lambda p:p["center"][0])]] for b in bands],"unknown":unknown}),flush=True)
 if len(bands)!=len(names):raise RuntimeError("Printed Kyoto row count mismatch")
 ys=[statistics.median(p["center"][1] for p in b) for b in bands]
 for p in members:
  distances=sorted((abs(p["center"][1]-y),i) for i,y in enumerate(ys))
  if distances[0][0]>2:
   print("KYOTO_UNMATCHED "+json.dumps({"number":p["number"],"center":p["center"],"distances":distances[:2]}),flush=True)
   raise RuntimeError("Unmatched printed seat row")
  row=names[distances[0][1]]
  output.append({"floor":str(floor),"row":row,"number":p["number"],"block":str(1+sum(p["center"][0]>x for x in (227,353))),"points":p["points"],"path":p["path"]})
keys=[(p["floor"],p["row"],p["number"]) for p in output]
if len(set(keys))!=len(keys):
 duplicates={key for key,count in collections.Counter(keys).items() if count>1}
 print("KYOTO_DUPLICATE_REVIEW "+json.dumps([p for p in output if (p["floor"],p["row"],p["number"]) in duplicates]),flush=True)
 raise RuntimeError("Duplicate Kyoto identity")
result={"source":source,"viewBox":list(page.rect),"seats":output,"unavailableSeats":[],"unknown":unknown}
Path("seat-research/kyoto-candidate.json").write_text(json.dumps(result))
print("KYOTO_RESEARCH_CANDIDATE "+json.dumps(result),flush=True)
