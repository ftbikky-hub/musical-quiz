def filled_masks(page,white=False):
 masks=[]
 for d in page.get_drawings():
  if d["fill"] is None or (min(d["fill"])<.95 if white else max(d["fill"])>.3):continue
  p=[]
  for item in d["items"]:
   if item[0]=="re":
    r=item[1];p.extend([tuple(r.tl),tuple(r.tr),tuple(r.br),tuple(r.bl)])
   elif item[0]=="qu":
    q=item[1];p.extend([tuple(q.ul),tuple(q.ur),tuple(q.lr),tuple(q.ll)])
   elif item[0]=="l":
    if not p:p.append(tuple(item[1]))
    p.append(tuple(item[2]))
   elif item[0]=="c":
    a,b,c,e=[tuple(v) for v in item[1:]]
    if not p:p.append(a)
    for j in range(1,9):
     t=j/8;p.append(tuple((1-t)**3*a[k]+3*(1-t)**2*t*b[k]+3*(1-t)*t*t*c[k]+t**3*e[k] for k in (0,1)))
  if len(p)>2 and abs(sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p))))/2>80:masks.append(p)
 return masks
def covered(point,masks):
 x,y=point
 for p in masks:
  inside=False
  for i,a in enumerate(p):
   b=p[(i+1)%len(p)]
   if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:inside=not inside
  if inside:return True
 return False

def dark_masks(page):return filled_masks(page)
def white_masks(page):return filled_masks(page,True)
