import json,sys
from pathlib import Path
file=sys.argv[1]
text=Path("seat-research/"+file+".svg").read_text()
for i in range(0,len(text),16000):print("SVG_PART "+json.dumps({"file":file,"index":i//16000,"content":text[i:i+16000]}),flush=True)
print("SVG_COMPLETE "+json.dumps({"file":file,"length":len(text)}),flush=True)
