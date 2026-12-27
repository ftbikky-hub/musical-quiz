import math,cmath
from scipy.spatial import cKDTree
def boundary(g):
 if "_boundary" in g:return g["_boundary"]
 pts=[]
 for item in g["drawing"]["items"]:
  if item[0]=="l":
   a,b=map(lambda p:complex(p.x,p.y),item[1:])
   pts.extend(a+(b-a)*i/24 for i in range(25))
  elif item[0]=="c":
   a,b,c,d=map(lambda p:complex(p.x,p.y),item[1:])
   pts.extend((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d for t in [i/24 for i in range(25)])
 g["_boundary"]=pts
 return pts
def normalized(pts):
 lo=complex(min(p.real for p in pts),min(p.imag for p in pts));w=max(p.real for p in pts)-lo.real;h=max(p.imag for p in pts)-lo.imag
 if min(w,h)<.01:return None,None
 return [((p.real-lo.real)/w,(p.imag-lo.imag)/h) for p in pts],w/h
def match_boundary(g,t):
 T,tr=normalized(boundary(t))
 if T is None:return 1e9
 if "_tree" not in t:t["_tree"]=cKDTree(T)
 best=1e9
 for angle in g.get("angles",(0,-math.atan(.267),math.atan(.267))):
  G,gr=normalized([p*cmath.exp(1j*angle) for p in boundary(g)])
  if G is None or not .8<gr/tr<1.25:continue
  err=max(max(t["_tree"].query(G)[0]),max(cKDTree(G).query(T)[0]))
  best=min(best,float(err))
 return best
