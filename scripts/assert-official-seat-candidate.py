import json,sys
from pathlib import Path
candidate=json.loads(Path("seat-research",sys.argv[1]).read_text())
layouts=json.loads(Path("lib/theater-seats/official-layouts.json").read_text())
layout=next((l for l in layouts if l["sourceUrl"]==candidate["source"]["url"]),None)
if layout is None:raise RuntimeError("Verified edition is not registered in the application")
def normalize(seats):
 return sorted([(s["floor"],s["row"],s["number"],s["block"],[[round(x,3),round(y,3)] for x,y in s["points"]],s.get("path"),s.get("kind")) for s in seats],key=lambda s:s[:3])
if normalize(layout["seats"])!=normalize(candidate["seats"]):raise RuntimeError("App seat data differs from the current hashed official source")
if normalize(layout.get("unavailableSeats",[]))!=normalize(candidate.get("unavailableSeats",[])):raise RuntimeError("Non-sale seat data differs from the source")
if layout["sha256"]!=candidate["source"]["sha256"]:raise RuntimeError("Source provenance mismatch")
print("OFFICIAL_APP_PARITY_OK "+layout["id"]+" seats="+str(len(layout["seats"])))
