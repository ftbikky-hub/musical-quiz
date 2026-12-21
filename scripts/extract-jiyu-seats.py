import fitz,json,math,cmath,statistics,collections,base64
from pathlib import Path
EXPECTED_1=[
 [(4,8),(9,19),(20,24)],[(3,8),(9,18),(20,25)],[(3,8),(9,19),(20,25)],[(3,8),(9,18),(20,25)],
 [(2,8),(9,19),(20,26)],[(2,8),(9,18),(20,26)],[(1,8),(9,19),(20,27)],[(1,8),(9,18),(20,27)],
 [(1,8),(9,19),(20,27)],[(1,8),(9,18),(20,27)],[(1,8),(9,19),(20,27)],[(1,8),(9,18),(20,27)],
 [(2,8),(9,19),(20,26)],[(2,8),(9,18),(20,26)],[(2,8),(9,19),(20,26)],[None,(9,15),None]]
EXPECTED_2=[
 [(1,8),(9,19),(20,27)],[(1,8),(9,17),(20,27)],[(1,8),(9,19),(20,27)],
 [(2,8),(9,17),(20,26)],[(3,8),(9,19),(20,25)],[(4,8),(9,17),(20,24)],[None,(10,17),None]]
def geometry(d):
 pts=[];commands=[]
 for item in d["items"]:
  if item[0] not in ("l","c"):return None
  commands.append(item[0])
  pts.extend(complex(p.x,p.y) for p in item[1:])
 if not pts:return None
 origin=pts[0];dist=max(abs(p-origin) for p in pts)
 if not 7<math.hypot(d["rect"].width,d["rect"].height)<12:return None
 basis=next((p-origin for p in pts if abs(p-origin)>dist*.6),None)
 if not basis:return None
 return {"pts":pts,"commands":commands,"normalized":[(p-origin)/basis for p in pts],"basis":basis,"origin":origin,"rect":d["rect"]}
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
for source in json.loads(Path("seat-research/index.json").read_text()):
 if source["file"] not in ("40080085.pdf","40080016.pdf"):continue
 try:
  doc=fitz.open("seat-research/"+source["file"]);page=doc[0];drawings=page.get_drawings()
  possible=[]
  for d in drawings:
   if d["fill"] is None or max(d["fill"])>.4:continue
   g=geometry(d)
   if g:possible.append(g)
  calibration=sorted([g for g in possible if 265<g["rect"].x0<440 and 65<g["rect"].y0<90],key=lambda g:g["rect"].x0)
  sequence="".join(str(n) for n in range(9,20))
  print("JIYU_CALIBRATION "+json.dumps({"file":source["file"],"count":len(calibration),"expectedGlyphs":len(sequence),"rects":[list(g["rect"]) for g in calibration]}),flush=True)
  if len(calibration)!=len(sequence):raise RuntimeError("Official first-row calibration does not match")
  templates={}
  for char,g in zip(sequence,calibration):
   if char in templates and error(g,templates[char])>.025:raise RuntimeError("Inconsistent repeated numeral")
   templates[char]=g
  if set(templates)!=set("0123456789"):raise RuntimeError("Incomplete numeral calibration")
  if source["file"]=="40080085.pdf":
   pix=page.get_pixmap(matrix=fitz.Matrix(6,6),clip=fitz.Rect(265,62,442,90),alpha=False)
   print("JIYU_CALIBRATION_PREVIEW "+json.dumps({"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=90)).decode()}),flush=True)
  glyphs=[]
  for g in possible:
   matches=[]
   for char,t in templates.items():
    err,mx,my,ratio=affine(g,t)
    if .9<ratio<1.12 and err<.025:matches.append((char,t,mx))
   if len(matches)!=1:continue
   char,t,mx=matches[0];theta=cmath.phase(mx)
   cx=g["rect"].x0+g["rect"].width/2
   family=.245 if cx<264 else -.245 if cx>442 else 0
   glyphs.append(dict(g,char=char,theta=theta,family=family))
  print("JIYU_GLYPH_COUNTS "+json.dumps(collections.Counter(str(g["family"])+":"+g["char"] for g in glyphs)),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(4,4),colorspace=fitz.csGRAY,alpha=False);samples=pix.samples
  def visible(g):
   values=[samples[max(0,min(pix.height-1,round(p.imag*4)))*pix.stride+max(0,min(pix.width-1,round(p.real*4)))] for p in g["pts"]]
   return sum(v<180 for v in values)>len(values)*.35
  glyphs=[g for g in glyphs if visible(g)]
  seats=[];unbound=[];bands_by_block={}
  segments=[]
  for d in drawings:
   raw=[]
   for item in d["items"]:
    if item[0]=="re":
     r=item[1];p=[r.tl,r.tr,r.br,r.bl];raw.extend(("l",p[i],p[(i+1)%4]) for i in range(4))
    elif item[0]=="qu":
     q=item[1];p=[q.ul,q.ur,q.lr,q.ll];raw.extend(("l",p[i],p[(i+1)%4]) for i in range(4))
    else:raw.append(item)
   if d["closePath"] and raw and all(i[0] in ("l","c") for i in raw):
    raw.append(("l",raw[-1][-1],raw[0][1]))
   for item in raw:
    if item[0]=="l":
     a,b=complex(item[1].x,item[1].y),complex(item[2].x,item[2].y)
     if 16<abs(b-a)<26:segments.append((a,b))
  for family,block in ((.245,0),(0,1),(-.245,2)):
   members=[g for g in glyphs if g["family"]==family]
   angles=[]
   for a,b in segments:
    if b.imag<a.imag:a,b=b,a
    angle=cmath.phase((b-a)/1j);cx=(a.real+b.real)/2
    if abs(angle-family)<.02 and (cx<264 if block==0 else cx>442 if block==2 else 264<=cx<=442):angles.append(angle)
   theta=statistics.median(angles)
   print("JIYU_GRID_ANGLE "+json.dumps({"block":block,"theta":theta,"segments":len(angles)}),flush=True)
   turn=cmath.exp(-1j*theta)
   for g in members:
    local=[p*turn for p in g["pts"]];g["umin"]=min(p.real for p in local);g["umax"]=max(p.real for p in local);g["vmin"]=min(p.imag for p in local);g["vmax"]=max(p.imag for p in local)
   vertical=[]
   for a,b in segments:
    aa,bb=a*turn,b*turn
    if abs(aa.real-bb.real)<.8:
     if aa.imag>bb.imag:a,b,aa,bb=b,a,bb,aa
     if 16<bb.imag-aa.imag<26:vertical.append({"u":(aa.real+bb.real)/2,"top":aa.imag,"bottom":bb.imag,"a":a,"b":b})
   # Pair drawn neighbouring dividers only. Complete rows are checked against the official visual transcription; all recognized digits are independent cross-checks.
   cells=[]
   for left in vertical:
    rights=sorted([e for e in vertical if 12<e["u"]-left["u"]<17 and abs(e["top"]-left["top"])<1.5 and abs(e["bottom"]-left["bottom"])<1.5],key=lambda e:e["u"])
    if not rights:continue
    right=rights[0];pts=[left["a"],right["a"],right["b"],left["b"]];center=sum(pts)/4
    cx=center.real
    if not (cx<264 if block==0 else cx>442 if block==2 else 264<=cx<=442):continue
    chars=sorted([g for g in members if g["umin"]>left["u"]-.2 and g["umax"]<right["u"]+.2 and g["vmin"]>left["top"] and g["vmax"]<left["bottom"]],key=lambda g:g["umin"])
    if any(abs(center-c["center"])<.5 for c in cells):continue
    cells.append({"block":str(block+1),"points":[[round(p.real,3),round(p.imag,3)] for p in pts],"center":center,"top":(left["top"]+right["top"])/2,"chars":"".join(g["char"] for g in chars)})
   bands=[]
   for c in sorted(cells,key=lambda c:c["top"]):
    if not bands or c["top"]-statistics.median(x["top"] for x in bands[-1])>2:bands.append([])
    bands[-1].append(c)
   print("JIYU_ALL_CELL_BANDS "+json.dumps({"file":source["file"],"block":block,"bands":[[round(statistics.mean(c["center"].imag for c in b),1),len(b)] for b in bands]}),flush=True)
   bands=[b for b in bands if len(b)>=5]
   bands.sort(key=lambda b:statistics.mean(c["center"].imag for c in b))
   yy=[statistics.mean(c["center"].imag for c in b) for b in bands]
   gap=max(zip(yy,yy[1:]),key=lambda p:p[1]-p[0]);split=sum(gap)/2
   print("JIYU_CELL_ROWS "+json.dumps({"file":source["file"],"block":block,"counts":[[1 if y<split else 2,round(y,1),len(b),[c["chars"] for c in sorted(b,key=lambda c:c["center"].real)]] for y,b in zip(yy,bands)]}),flush=True)
   for floor,expected_rows in ((1,EXPECTED_1),(2,EXPECTED_2)):
    groups=[b for y,b in zip(yy,bands) if (1 if y<split else 2)==floor]
    expected=[(r+1,ranges[block]) for r,ranges in enumerate(expected_rows) if ranges[block] is not None]
    if len(groups)!=len(expected):raise RuntimeError(f"Official row count mismatch {floor} {block}: {len(groups)} vs {len(expected)}")
    for (row,limits),found in zip(expected,groups):
     wanted=list(range(limits[0],limits[1]+1));found.sort(key=lambda c:c["center"].real)
     if len(found)!=len(wanted):raise RuntimeError(f"Printed cell count mismatch {floor} {row} {block}: {len(found)} vs {len(wanted)}")
     for number,c in zip(wanted,found):
      text=c["chars"];digits=iter(str(number))
      if text and not all(any(v==x for v in digits) for x in text):raise RuntimeError(f"Printed digit mismatch {floor} {row} {block} {number}: {text}")
      seats.append({"number":str(number),"floor":str(floor),"row":str(row),"block":str(block+1),"points":c["points"]})
  print("JIYU_EXTRACTION_CHECK "+json.dumps({"file":source["file"],"seats":len(seats),"glyphs":len(glyphs),"unbound":unbound[:15]}),flush=True)
  print("JIYU_EXTRACTED_SEATS "+json.dumps({"source":source,"viewBox":list(page.rect),"seats":seats},ensure_ascii=False),flush=True)

 except Exception as exc:
  print("JIYU_RESEARCH_UNRESOLVED "+json.dumps({"file":source["file"],"reason":str(exc)}),flush=True)
