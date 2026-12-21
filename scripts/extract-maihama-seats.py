import fitz,json,math,statistics,collections
from pathlib import Path
for source in json.loads(Path("seat-research/index.json").read_text()):
 if source["file"]!="15730073.pdf":continue
 try:
  page=fitz.open("seat-research/"+source["file"])[0];polys=[]
  for d in page.get_drawings():
   items=d["items"];points=None
   if len(items)==1 and items[0][0]=="re":
    r=items[0][1];points=[tuple(r.tl),tuple(r.tr),tuple(r.br),tuple(r.bl)]
   elif len(items)==1 and items[0][0]=="qu":
    q=items[0][1];points=list(map(tuple,[q.ul,q.ur,q.lr,q.ll]))
   elif len(items)==4 and all(i[0]=="l" for i in items):points=[tuple(i[1]) for i in items]
   if not points:continue
   sides=[math.dist(points[i],points[(i+1)%4]) for i in range(4)]
   if min(sides)<2.5 or max(sides)>11:continue
   center=tuple(sum(p[k] for p in points)/4 for k in (0,1))
   if any(math.dist(p["center"],center)<.3 for p in polys):continue
   polys.append({"points":points,"center":center,"chars":[]})
  def inside(pt,points):
   crosses=[(points[(i+1)%4][0]-points[i][0])*(pt[1]-points[i][1])-(points[(i+1)%4][1]-points[i][1])*(pt[0]-points[i][0]) for i in range(4)]
   return all(v>=-.3 for v in crosses) or all(v<=.3 for v in crosses)
  digits={chr(0xf6b1+i):str(i) for i in range(10)}|{str(i):str(i) for i in range(10)}
  unassigned=[]
  for b in page.get_text("rawdict")["blocks"]:
   for line in b.get("lines",[]):
    dx,dy=line["dir"]
    for span in line["spans"]:
     if not 4.3<span["size"]<5:continue
     for ch in span["chars"]:
      if ch["c"] not in digits:continue
      origin=ch["origin"];pt=(origin[0]+dy*span["size"]*.2,origin[1]-dx*span["size"]*.2)
      matches=[p for p in polys if inside(pt,p["points"])]
      if len(matches)==1:matches[0]["chars"].append({"c":digits[ch["c"]],"pt":origin,"dir":line["dir"]})
      else:unassigned.append([digits[ch["c"]],origin,len(matches)])
  numbered=[]
  for p in polys:
   if not p["chars"]:continue
   dx,dy=p["chars"][0]["dir"];p["chars"].sort(key=lambda c:c["pt"][0]*dx+c["pt"][1]*dy)
   value="".join(c["c"] for c in p["chars"])
   if value.isdecimal() and 1<=int(value)<=150:p["number"]=str(int(value));p["direction"]=(dx,dy);numbered.append(p)
  # Text baselines are the source's actual chair tangent directions.
  aa=ab=bb=ac=bc=0
  for p in numbered:
   dx,dy=p["direction"];x,y=p["center"];v=x*dx+y*dy
   aa+=dx*dx;ab+=dx*dy;bb+=dy*dy;ac+=dx*v;bc+=dy*v
  determinant=aa*bb-ab*ab
  cx=(ac*bb-bc*ab)/determinant;cy=(bc*aa-ac*ab)/determinant
  residuals=[abs((p["center"][0]-cx)*p["direction"][0]+(p["center"][1]-cy)*p["direction"][1]) for p in numbered]
  print("MAIHAMA_CIRCLE_CHECK "+json.dumps({"polygons":len(polys),"numbered":len(numbered),"center":[cx,cy],"medianResidual":statistics.median(residuals),"p95Residual":sorted(residuals)[int(len(residuals)*.95)],"unassigned":unassigned[:12]}),flush=True)
  if statistics.median(residuals)>2:raise RuntimeError("Source chair tangents are not concentric")
  for p in numbered:p["radius"]=math.dist(p["center"],(cx,cy))
  bands=[]
  for p in sorted(numbered,key=lambda p:p["radius"]):
   if not bands or p["radius"]-statistics.median(q["radius"] for q in bands[-1])>3:bands.append([])
   bands[-1].append(p)
  print("MAIHAMA_ROW_BANDS "+json.dumps([[round(min(p["radius"] for p in b),2),round(max(p["radius"] for p in b),2),len(b)] for b in bands]),flush=True)
  if len(bands)!=24:raise RuntimeError(f"Expected 24 source bands including the removed first row, found {len(bands)}")
  seats=[]
  for row,band in zip(range(1,25),bands):
   if row==1:continue  # Hidden base-PDF row 1 is absent from the official visible chart.
   if max(p["radius"] for p in band)-min(p["radius"] for p in band)>3:raise RuntimeError(f"Non-concentric printed row {row}")
   for p in band:
    # On the rendered official figure only B/C/D exist in front rows 2–9.
    # Other base-PDF numerals and wheelchair bay labels are covered/removed.
    if row<=9 and not 21<=int(p["number"])<=75:continue
    seats.append({"floor":"1","row":str(row),"number":p["number"],"block":"","points":[[round(x,3),round(y,3)] for x,y in p["points"]]})
  if len({(s["row"],s["number"]) for s in seats})!=len(seats):raise RuntimeError("Duplicate printed seat identities")
  first=sorted(int(s["number"]) for s in seats if s["row"]=="2" and 39<=int(s["number"])<=57)
  if first!=list(range(39,48)):raise RuntimeError(f"Printed C-block row 2 calibration mismatch: {first}")
  pix=page.get_pixmap(matrix=fitz.Matrix(4,4),colorspace=fitz.csGRAY,alpha=False);pixels=pix.samples
  def gray(x,y):return pixels[max(0,min(pix.height-1,round(y*4)))*pix.stride+max(0,min(pix.width-1,round(x*4)))]
  visible=[];masked=[]
  for s in seats:
   x=sum(p[0] for p in s["points"])/4;y=sum(p[1] for p in s["points"])/4
   values=[gray(x+(px-x)*a,y+(py-y)*a) for px,py in s["points"] for a in (.15,.35,.55)]
   (masked if sum(v>180 for v in values)<3 else visible).append(s)
  review=json.loads(Path("docs/seat-review/maihama-15730073.json").read_text())
  if source["sha256"]!=review["sourceSha256"]:raise RuntimeError("Official source changed; visual transcription must be reviewed again")
  wanted={(row,str(n)) for row,ranges in review["normalRanges"].items() for start,end in ranges for n in range(start,end+1)}
  indexed={(s["row"],s["number"]):s for s in seats}
  missing=sorted(wanted-set(indexed))
  if missing:raise RuntimeError("Transcribed normal cells missing from PDF: "+str(missing))
  raster_false_negatives=[{"row":s["row"],"number":s["number"]} for s in masked if (s["row"],s["number"]) in wanted]
  visible=[s for s in seats if (s["row"],s["number"]) in wanted]
  masked=[s for s in seats if (s["row"],s["number"]) not in wanted]
  print("MAIHAMA_TRANSCRIPTION_CHECK "+json.dumps({"visible":len(visible),"unavailableCandidates":len(masked),"rasterFalseNegatives":raster_false_negatives,"missing":missing}),flush=True)
  print("MAIHAMA_REVIEW_CANDIDATE "+json.dumps({"source":source,"viewBox":list(page.rect),"seats":visible,"unavailableSeats":masked},ensure_ascii=False),flush=True)
 except Exception as exc:print("MAIHAMA_RESEARCH_UNRESOLVED "+json.dumps({"reason":str(exc)}),flush=True)
