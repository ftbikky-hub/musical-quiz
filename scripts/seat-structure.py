import fitz,json,collections,math
from pathlib import Path
for source in json.loads(Path("seat-research/index.json").read_text()):
 page=fitz.open("seat-research/"+source["file"])[0]
 drawings=page.get_drawings()
 dims=collections.Counter((round(d["rect"].width,1),round(d["rect"].height,1),len(d["items"])) for d in drawings)
 print("PDF_STRUCTURE "+json.dumps({"file":source["file"],"images":[{"width":i[2],"height":i[3],"bpc":i[4]} for i in page.get_images()],"drawingCount":len(drawings),"topSizes":dims.most_common(16),"sampleWords":page.get_text("words")[:8]},default=str),flush=True)
 if source["file"]=="40230084.pdf":
  covers=[{"seq":d["seqno"],"rect":list(d["rect"]),"fill":d["fill"],"items":str(d["items"])[:180]} for d in drawings if d["fill"] is not None and d["rect"].width*d["rect"].height>500 and d["rect"].width<500]
  print("PDF_COVERS "+json.dumps(covers),flush=True)
