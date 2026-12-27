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
 if not 5<math.hypot(d["rect"].width,d["rect"].height)<11:return None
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
def cloud_error(g,t):
 if g["commands"]!=t["commands"]:return 1e9
 gp=g["pts"];tp=t["pts"];gc=sum(gp)/len(gp);tc=sum(tp)/len(tp)
 gr=math.sqrt(sum(abs(p-gc)**2 for p in gp)/len(gp));tr=math.sqrt(sum(abs(p-tc)**2 for p in tp)/len(tp))
 if not .65<gr/tr<1.25:return 1e9
 G=[(p-gc)/gr for p in gp];T=[(p-tc)/tr for p in tp]
 return min(max(max(min(abs(p-q*cmath.exp(1j*angle)) for q in T) for p in G),max(min(abs(p-q*cmath.exp(1j*angle)) for p in G) for q in T)) for angle in (0,-math.atan(.267),math.atan(.267),-math.atan(.268),math.atan(.268)))

for source in json.loads(Path("seat-research/index.json").read_text()):
 if source["file"]!="40260057_2.pdf":continue
 try:
  page=fitz.open("seat-research/"+source["file"])[0]
  drawings=page.get_drawings()
  glyph_candidates=[]
  for drawing in drawings:
   if drawing["fill"] is not None and max(drawing["fill"])<.4:
    g=outline_geometry(drawing)
    if g:glyph_candidates.append(g)
  calibration=sorted([g for g in glyph_candidates if 244<g["rect"].x0<375 and 104<g["rect"].y0<117],key=lambda g:g["rect"].x0)
  sequence="".join(str(n) for n in range(14,29))
  print("ARIAKE_CALIBRATION "+json.dumps({"count":len(calibration),"expected":len(sequence),"rects":[list(g["rect"]) for g in calibration]}),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(7,7),clip=fitz.Rect(235,97,385,125),alpha=False)
  print("ARIAKE_CALIBRATION_CROP "+json.dumps({"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=92)).decode()}),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(5,5),clip=fitz.Rect(100,95,520,285),alpha=False)
  print("ARIAKE_FRONT_CROP "+json.dumps({"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=92)).decode()}),flush=True)
  if len(calibration)!=len(sequence):raise RuntimeError("Printed centre row calibration must be reviewed")
  templates={}
  for char,g in zip(sequence,calibration):
   if char in templates and error(g,templates[char])>.025:raise RuntimeError("Repeated official digit mismatch")
   templates[char]=g
  if set(templates)!=set("0123456789"):raise RuntimeError("Incomplete printed digits")
  glyphs=[]
  for g in glyph_candidates:
   matches=[]
   for char,t in templates.items():
    err,mx,my,ratio=affine(g,t)
    # 6 and 9 share an affine outline after a half turn; official text is upright.
    if err<.025 and .65<ratio<1.25 and mx.real>0 and my.imag>0 and abs(cmath.phase(mx))<.45:matches.append(char)
   if not matches:matches=[c for c,t in templates.items() if cloud_error(g,t)<.035]
   if not matches:matches=[c for c,t in templates.items() if match_boundary(g,t)<.04]
   if len(matches)==1:glyphs.append(dict(g,char=matches[0]))
  raster=page.get_pixmap(matrix=fitz.Matrix(5,5),colorspace=fitz.csGRAY,alpha=False);pixels=raster.samples
  def gray(x,y):return pixels[max(0,min(raster.height-1,round(y*5)))*raster.stride+max(0,min(raster.width-1,round(x*5)))]
  glyphs=[g for g in glyphs if sum(min(gray(p.real+dx,p.imag+dy) for dx in (-.2,0,.2) for dy in (-.2,0,.2))<180 for p in boundary(g))>len(boundary(g))*.35]
  polygons=[]
  for drawing in drawings:
   if len(drawing["items"]) not in (1,4,5,6) or not (6<drawing["rect"].width<15 and 7<drawing["rect"].height<17):continue
   g=chair_geometry(drawing)
   if not g or not 45<g["area"]<180:continue
   if any(math.dist(p["center"],g["center"])<1 for p in polygons):continue
   polygons.append(g)
  def within(pt,poly):
   signs=[(poly[(i+1)%4][0]-poly[i][0])*(pt[1]-poly[i][1])-(poly[(i+1)%4][1]-poly[i][1])*(pt[0]-poly[i][0]) for i in range(4)]
   return all(v>=-.1 for v in signs) or all(v<=.1 for v in signs)
  seats=[];ambiguous=[]
  for p in polygons:
   x,y=p["center"]
   values=[gray(x+(a-x)*v,y+(b-y)*v) for a,b in p["points"] for v in (.15,.35,.55)]
   if sum(v>180 for v in values)<3:continue
   chars=[g for g in glyphs if within(((g["rect"].x0+g["rect"].x1)/2,(g["rect"].y0+g["rect"].y1)/2),p["points"])]
   chars.sort(key=lambda g:(g["rect"].x0+g["rect"].x1)/2)
   text="".join(g["char"] for g in chars)
   if not text.isdecimal() or not 1<=int(text)<=42:ambiguous.append({"center":p["center"],"text":text});continue
   seats.append(dict(p,number=text))
  ys=sorted(set(round(s["center"][1],2) for s in seats))
  gap=max(zip(ys,ys[1:]),key=lambda pair:pair[1]-pair[0]);split=sum(gap)/2
  output=[]
  for floor in (1,2):
   for block in range(3):
    members=[s for s in seats if (1 if s["center"][1]<split else 2)==floor and sum(s["center"][0]>x for x in (233,383))==block]
    if not members:raise RuntimeError("Missing source seat block")
    slope=statistics.median(s["slope"] for s in members)
    ordered=sorted(members,key=lambda s:s["center"][1]-slope*s["center"][0])
    bands=[]
    for s in ordered:
     v=s["center"][1]-slope*s["center"][0]
     if not bands or v-statistics.median(b["ordinate"] for b in bands[-1])>4:bands.append([])
     bands[-1].append(dict(s,ordinate=v))
    expected=19 if floor==1 and block==0 else 20 if floor==1 else 12
    print("ARIAKE_ROW_REVIEW "+json.dumps({"floor":floor,"block":block,"expected":expected,"bands":[[round(statistics.median(s["ordinate"] for s in band),2),[s["number"] for s in sorted(band,key=lambda s:s["center"][0])]] for band in bands]}),flush=True)
    if len(bands)!=expected:raise RuntimeError("Printed normal row count mismatch")
    for row,band in enumerate(bands,1):
     for s in band:
      if floor==1 and row<=12 and block!=1 and int(s["number"])<=2:continue # wheelchair bay labels
      output.append({"floor":str(floor),"row":str(row),"number":s["number"],"block":str(block+1),"points":[[round(x,3),round(y,3)] for x,y in s["points"]],"path":s["path"]})
  keys=[(s["floor"],s["row"],s["number"]) for s in output]
  if len(set(keys))!=len(keys):
   duplicates={k:v for k,v in collections.Counter(keys).items() if v>1}
   print("ARIAKE_SEVEN_SCORE "+json.dumps([{"rect":list(g["rect"]),"scores":sorted([(cloud_error(g,t),c) for c,t in templates.items()])[:2]} for g in glyph_candidates if 455<g["rect"].x0<459 and 709<g["rect"].y0<717]),flush=True)
   print("ARIAKE_MISSING_GLYPH_REVIEW "+json.dumps([{"rect":list(d["rect"]),"fill":d["fill"],"commands":[i[0] for i in d["items"]]} for d in drawings if 447<d["rect"].x0<462 and 708<d["rect"].y0<723]),flush=True)
   print("ARIAKE_GLYPH_INSPECT "+json.dumps([{"rect":list(g["rect"]),"commands":g["commands"],"matches":sorted([(error(g,t),c) for c,t in templates.items()])[:3]} for g in glyph_candidates if 457<g["rect"].x0<472 and 220<g["rect"].y0<237]),flush=True)
   print("ARIAKE_DUPLICATE_REVIEW "+json.dumps([s for s in output if (s["floor"],s["row"],s["number"]) in duplicates]),flush=True)
   raise RuntimeError("Duplicate source identities")
  result={"source":source,"viewBox":list(page.rect),"seats":output,"unassigned":ambiguous}
  Path("seat-research/ariake-candidate.json").write_text(json.dumps(result,ensure_ascii=False))
  print("ARIAKE_RESEARCH_CANDIDATE "+json.dumps(result,ensure_ascii=False),flush=True)
 except Exception as exc:
  print("ARIAKE_RESEARCH_UNRESOLVED "+json.dumps({"reason":str(exc)}),flush=True)
  raise
