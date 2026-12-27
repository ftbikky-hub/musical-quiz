import json,sys
from pathlib import Path
candidate=json.loads(Path("seat-research",sys.argv[1]).read_text())
layouts=json.loads(Path("lib/theater-seats/official-layouts.json").read_text())
layout=next((l for l in layouts if l["sourceUrl"]==candidate["source"]["url"]),None)
if layout is None:raise RuntimeError("Verified edition is not registered in the application")
def index(seats):
 result={(s["floor"],s["row"],s["number"]):s for s in seats}
 if len(result)!=len(seats):raise RuntimeError("Duplicate seat identity")
 return result
def compare(actual,source):
 a,b=index(actual),index(source)
 if set(a)!=set(b):raise RuntimeError("Seat identities differ from the current official source")
 for key,seat in a.items():
  original=b[key]
  for field in ("block","path","kind"):
   if seat.get(field)!=original.get(field):raise RuntimeError("Source metadata mismatch "+str(key)+" "+field)
  if len(seat["points"])!=4 or len(original["points"])!=4:raise RuntimeError("Invalid source seat polygon")
  # Stored coordinates have three decimals. Compare to full-precision PDF coordinates,
  # avoiding the difference between Python and JavaScript rounding of exact halves.
  if any(abs(x-y)>.000501 for p,q in zip(seat["points"],original["points"]) for x,y in zip(p,q)):
   raise RuntimeError("Source coordinate mismatch "+str(key))
compare(layout["seats"],candidate["seats"])
compare(layout.get("unavailableSeats",[]),candidate.get("unavailableSeats",[]))
if layout["sha256"]!=candidate["source"]["sha256"]:raise RuntimeError("Source provenance mismatch")
print("OFFICIAL_APP_PARITY_OK "+layout["id"]+" seats="+str(len(layout["seats"])))
