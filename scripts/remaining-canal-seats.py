import fitz,json,math,cmath,statistics,collections,base64
from pathlib import Path
from remaining_masks import dark_masks,covered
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


source=next(s for s in json.loads(Path("seat-research/index.json").read_text()) if s["file"]=="35030025.pdf")
page=fitz.open("seat-research/"+source["file"])[0]
masks=dark_masks(page)
candidates=[]
for d in page.get_drawings():
 if d["fill"] is None or max(d["fill"])>=.4 or not (3.9<d["rect"].height<5 and 1<d["rect"].width<7):continue
 g=outline_geometry(d)
 if g and not any(abs(g["rect"].x0-q["rect"].x0)<.15 and abs(g["rect"].y0-q["rect"].y0)<.15 for q in candidates):candidates.append(g)
calibration=sorted([g for g in candidates if 558<g["rect"].y0<570 and 75<g["rect"].x0<530 and len(g["commands"])!=11],key=lambda g:g["rect"].x0)
if len(calibration)!=40:raise RuntimeError("Expected the forty printed seats in Canal balcony A, excluding its four aisle A labels")
templates={str(i+1):g for i,g in enumerate(calibration)}
# The source's O/P/Q side extension explicitly prints 40,41,42. Locate a complete repeated triplet.
extension=sorted([g for g in candidates if g["rect"].x0>490 and 340<g["rect"].y0<450],key=lambda g:g["rect"].y0)
for g in extension:
 if match_boundary(g,templates["40"])>=.04:continue
 right=sorted([q for q in extension if q["rect"].x0>g["rect"].x0+4 and abs(q["rect"].y0-g["rect"].y0)<.5],key=lambda q:q["rect"].x0)
 if len(right)==2:
  templates["41"],templates["42"]=right
  print("CANAL_SIDE_CALIBRATION "+json.dumps({"40":list(g["rect"]),"41":list(right[0]["rect"]),"42":list(right[1]["rect"])}),flush=True)
  break
if "42" not in templates:raise RuntimeError("Review Canal side-extension 41/42 against the source")
pix=page.get_pixmap(matrix=fitz.Matrix(5,5),colorspace=fitz.csGRAY,alpha=False);pixels=pix.samples
def gray(x,y):return pixels[max(0,min(pix.height-1,round(y*5)))*pix.stride+max(0,min(pix.width-1,round(x*5)))]
words=[];unknown=[]
for g in candidates:
 if not(70<g["rect"].x0<540 and 120<g["rect"].y0<780):continue
 found=[n for n,t in templates.items() if error(g,t)<.025]
 if not found:found=[n for n,t in templates.items() if match_boundary(g,t)<.04]
 if len(found)!=1:
  unknown.append({"rect":list(g["rect"]),"matches":found});continue
 if sum(min(gray(p.real+dx,p.imag+dy) for dx in (-.2,0,.2) for dy in (-.2,0,.2))<180 for p in boundary(g))<len(boundary(g))*.35:continue
 r=g["rect"];cx=(r.x0+r.x1)/2;cy=(r.y0+r.y1)/2
 if covered((cx,cy),masks):continue
 if sum(gray(cx+dx,cy+dy)>100 for dx in (-r.width*.5,r.width*.5) for dy in (-2.3,2.3))<2:continue
 words.append({"number":found[0],"center":(cx,cy),"points":[[r.x0-1,r.y0-1],[r.x1+1,r.y0-1],[r.x1+1,r.y1+1],[r.x0-1,r.y1+1]]})
seats=[]
for floor,names in [(1,list("CDEFGHIJKLMNOPQRST")),(2,list("ABCDEFGHIJ"))]:
 middle=sorted([w for w in words if (1 if w["center"][1]<480 else 2)==floor and w["center"][1]> (120 if floor==1 else 555) and 240<w["center"][0]<355],key=lambda w:w["center"][1])
 bands=[]
 for w in middle:
  if not bands or w["center"][1]-statistics.median(q["center"][1] for q in bands[-1])>4:bands.append([])
  bands[-1].append(w)
 print("CANAL_ROW_REVIEW "+json.dumps({"floor":floor,"bands":[[statistics.median(q["center"][1] for q in b),[q["number"] for q in b]] for b in bands],"unknown":unknown}),flush=True)
 if len(bands)!=len(names):raise RuntimeError("Canal printed row count mismatch")
 ys=[statistics.median(q["center"][1] for q in b) for b in bands]
 for w in words:
  x,y=w["center"]
  if (1 if y<480 else 2)!=floor:continue
  if floor==1 and x<100 and y>435:continue # printed wheelchair bay, not a normal seat
  if floor==2 and y<555:
   if x<120:row="L"
   elif x>490:row="R"
   else:raise RuntimeError("Unrecognized Canal upper side position")
  else:
   d=sorted((abs(y-v),i) for i,v in enumerate(ys))
   if d[0][0]>2:
    print("CANAL_UNMATCHED "+json.dumps({"word":w,"scores":d[:2]}),flush=True)
    raise RuntimeError("Unmatched Canal row")
   row=names[d[0][1]]
  if floor==1 and row=="T" and x<100:continue # the official wheelchair bay
  seats.append({"floor":str(floor),"row":row,"number":w["number"],"block":str(1+sum(x>v for v in (165,260,350,443))),"points":w["points"]})
keys=[(s["floor"],s["row"],s["number"]) for s in seats]
if len(keys)!=len(set(keys)):raise RuntimeError("Duplicate Canal seat identity")
result={"source":source,"viewBox":list(page.rect),"seats":seats,"unavailableSeats":[],"unknown":unknown}
Path("seat-research/canal-candidate.json").write_text(json.dumps(result))
print("CANAL_RESEARCH_CANDIDATE "+json.dumps(result),flush=True)
