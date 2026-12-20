import fitz,json,collections,base64
from pathlib import Path
for source in json.loads(Path("seat-research/index.json").read_text()):
 doc=fitz.open("seat-research/"+source["file"])
 print("PDF_META "+json.dumps(dict(source,pages=len(doc)),ensure_ascii=False),flush=True)
 for i,page in enumerate(doc):
  fonts=collections.Counter()
  for block in page.get_text("dict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     fonts[(span["font"],round(span["size"],2),span["color"])]+=len(span["text"])
  words=[[round(v,2) if isinstance(v,float) else v for v in w] for w in page.get_text("words")]
  print("PDF_FONTS "+json.dumps({"file":source["file"],"page":i,"fonts":[[list(k),v] for k,v in fonts.items()]},ensure_ascii=False),flush=True)
  print("PDF_WORDS "+json.dumps({"file":source["file"],"page":i,"rect":list(page.rect),"words":words},ensure_ascii=False),flush=True)
  pix=page.get_pixmap(matrix=fitz.Matrix(1.6,1.6),alpha=False)
  print("PDF_PREVIEW "+json.dumps({"file":source["file"],"page":i,"jpeg":base64.b64encode(pix.tobytes("jpeg",jpg_quality=85)).decode()},ensure_ascii=False),flush=True)

 if source["file"]=="40230084.pdf":
  page=doc[0]
  drawing=page.get_drawings()
  counts=collections.Counter((round(p["rect"].width,1),round(p["rect"].height,1),len(p["items"])) for p in drawing)
  print("DRAWING_STATS "+json.dumps(counts.most_common(25)),flush=True)
  samples=[p for p in drawing if 3<p["rect"].width<16 and 3<p["rect"].height<16]
  def serial(o):
   if hasattr(o,"__iter__"):return list(o)
   return str(o)
  print("DRAWING_SAMPLE "+json.dumps(samples[:5],default=serial),flush=True)
  chars=[]
  for block in page.get_text("rawdict")["blocks"]:
   for line in block.get("lines",[]):
    for span in line["spans"]:
     for ch in span["chars"]:chars.append({"c":ch["c"],"origin":ch["origin"],"bbox":ch["bbox"],"font":span["font"],"size":span["size"],"dir":line["dir"]})
  print("CHAR_SAMPLE "+json.dumps(chars[4:45],ensure_ascii=False),flush=True)
