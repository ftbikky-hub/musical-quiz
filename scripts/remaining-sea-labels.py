import fitz,json,math,statistics,unicodedata,collections
from pathlib import Path
from remaining_masks import dark_masks,white_masks,covered
source=next(s for s in json.loads(Path("seat-research/index.json").read_text()) if s["file"]=="09050077.pdf")
page=fitz.open("seat-research/"+source["file"])[0]
masks=dark_masks(page);erasures=white_masks(page)
digits={chr(0xf6b1+i):str(i) for i in range(10)}
def decode(s):return "".join(digits.get(c,unicodedata.normalize("NFKC",c)) for c in s)
pix=page.get_pixmap(matrix=fitz.Matrix(5,5),colorspace=fitz.csGRAY,alpha=False);pixels=pix.samples
def gray(x,y):return pixels[max(0,min(pix.height-1,round(y*5)))*pix.stride+max(0,min(pix.width-1,round(x*5)))]
def visible(origin,u,size):
 v=(-u[1],u[0]);x,y=origin
 samples=[gray(x+u[0]*size*a+v[0]*size*b,y+u[1]*size*a+v[1]*size*b) for a in (.05,.15,.25,.35,.45) for b in (-.7,-.55,-.4,-.25,-.1)]
 return sum(c<180 for c in samples)>=2
labels=[];words=[]
for b in page.get_text("rawdict")["blocks"]:
 for line in b.get("lines",[]):
  u=tuple(line["dir"]);v=(-u[1],u[0])
  for span in line["spans"]:
   size=span["size"];text=decode("".join(c["c"] for c in span["chars"])).strip()
   if 9.4<size<9.9 and text.isdecimal() and 1<=int(text)<=30 and visible(span["origin"],u,size):labels.append({"row":text,"origin":span["origin"]})
   if 7.4<size<9.4:print("SEA_FONT_REVIEW "+json.dumps({"size":size,"text":text,"origin":span["origin"]}),flush=True)
   if 6.6<size<8.2 and (size<7 or 100<span["origin"][0]<235 and 235<span["origin"][1]<290):print("SEA_RAW_REVIEW "+json.dumps({"size":size,"text":text,"origin":span["origin"],"u":u}),flush=True)
   if not 6.6<size<8.2:continue
   chars=[dict(c,text=decode(c["c"])) for c in span["chars"] if decode(c["c"]).isdecimal()]
   groups=[]
   for c in chars:
    proj=c["origin"][0]*u[0]+c["origin"][1]*u[1]
    if not groups or proj-groups[-1][-1][0]>size*.65:groups.append([])
    groups[-1].append((proj,c))
   for group in groups:
    text="".join(c["text"] for _,c in group)
    if not text.isdecimal() or not 1<=int(text)<=43:continue
    # Retain printed labels under category overlays; explicit source masks decide availability.
    first=group[0][1]["origin"];last=group[-1][1]["origin"]
    points=[(first[0]-v[0]*size*.8-u[0],first[1]-v[1]*size*.8-u[1]),(last[0]-v[0]*size*.8+u[0]*size*.55,last[1]-v[1]*size*.8+u[1]*size*.55),(last[0]+v[0]+u[0]*size*.55,last[1]+v[1]+u[1]*size*.55),(first[0]+v[0]-u[0],first[1]+v[1]-u[1])]
    cx=sum(p[0] for p in points)/4;cy=sum(p[1] for p in points)/4
    if covered((cx,cy),masks) or covered((cx,cy),erasures):continue

    words.append({"number":text,"origin":first,"u":u,"points":points,"size":size})
ys=sorted(set(round(w["origin"][1],2) for w in words))
gap=max(zip(ys,ys[1:]),key=lambda p:p[1]-p[0]);split=sum(gap)/2
output=[]
for floor in (1,2):
 labs=[l for l in labels if (1 if l["origin"][1]<split else 2)==floor]
 xs=[]
 for x in sorted(l["origin"][0] for l in labs):
  if not xs or x-xs[-1][-1]>25:xs.append([])
  xs[-1].append(x)
 if len(xs)!=2:raise RuntimeError("Expected two visible row-label columns")
 cuts=[statistics.median(x) for x in xs]
 for block in range(3):
  members=[w for w in words if (1 if w["origin"][1]<split else 2)==floor and sum(w["origin"][0]>x for x in cuts)==block]
  adjacent=[l for l in labs if block==1 or abs(l["origin"][0]-cuts[0 if block==0 else 1])<15]
  offsets=[]
  for w in members:
   v=(-w["u"][1],w["u"][0]);p=sum(w["origin"][i]*v[i] for i in (0,1))
   closest=min((sum(l["origin"][i]*v[i] for i in (0,1)) for l in adjacent),key=lambda q:abs(q-p))
   offsets.append(p-closest)
  offset=statistics.median(offsets)
  actual=[]
  for w in members:
   v=(-w["u"][1],w["u"][0]);p=sum(w["origin"][i]*v[i] for i in (0,1))
   scores=sorted((abs(p-sum(l["origin"][i]*v[i] for i in (0,1))-offset),l["row"]) for l in adjacent)
   if scores[0][0]>4:
    print("SEA_UNMATCHED "+json.dumps({"floor":floor,"block":block,"word":w,"scores":scores[:2]}),flush=True)
    raise RuntimeError("Unmatched source seat after explicit overlay exclusion")
   row=scores[0][1]
   if floor==1 and row=="22" and block==1 and int(w["number"])<18:continue # official rear wheelchair bay replaces seats 14–17
   actual.append((row,w["number"]))
   output.append({"floor":str(floor),"row":row,"number":w["number"],"block":str(block+1),"points":w["points"]})
  print("SEA_TEXT_ROW_REVIEW "+json.dumps({"floor":floor,"block":block,"cuts":cuts,"offset":offset,"rows":sorted(set(row for row,n in actual),key=int),"seats":actual}),flush=True)
keys=[(s["floor"],s["row"],s["number"]) for s in output]
if len(keys)!=len(set(keys)):raise RuntimeError("Duplicate sea identity")
result={"source":source,"viewBox":list(page.rect),"seats":output,"unavailableSeats":[]}
Path("seat-research/sea-candidate.json").write_text(json.dumps(result))
print("SEA_TEXT_RESEARCH_CANDIDATE "+json.dumps(result),flush=True)
