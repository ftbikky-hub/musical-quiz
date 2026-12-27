def dark_masks(page):
 masks=[]
 for d in page.get_drawings():
  if d["fill"] is None or max(d["fill"])>.3:continue
  items=d["items"];p=None
  if len(items)==1 and items[0][0]=="re":
   r=items[0][1];p=[tuple(r.tl),tuple(r.tr),tuple(r.br),tuple(r.bl)]
  elif len(items)==1 and items[0][0]=="qu":
   q=items[0][1];p=[tuple(q.ul),tuple(q.ur),tuple(q.lr),tuple(q.ll)]
  elif len(items)==4 and all(i[0]=="l" for i in items):p=[tuple(i[1]) for i in items]
  if p and abs(sum(p[i][0]*p[(i+1)%4][1]-p[(i+1)%4][0]*p[i][1] for i in range(4)))/2>80:masks.append(p)
 return masks
def covered(point,masks):
 for p in masks:
  signs=[(p[(i+1)%4][0]-p[i][0])*(point[1]-p[i][1])-(p[(i+1)%4][1]-p[i][1])*(point[0]-p[i][0]) for i in range(4)]
  if all(v>=-.01 for v in signs) or all(v<=.01 for v in signs):return True
 return False
