import base64
import io
import json
import os
import sys

MODEL_NAME = os.environ.get("YOLO_MODEL", "yolov8n.pt")

try:
    from ultralytics import YOLO
    from PIL import Image
except Exception:
    YOLO = None
    Image = None

model = None
if YOLO:
    try:
        model = YOLO(MODEL_NAME)
    except Exception:
        model = None


def decode_image(data_url: str):
    if not Image:
        return None
    if "," in data_url:
        _, data = data_url.split(",", 1)
    else:
        data = data_url
    raw = base64.b64decode(data)
    return Image.open(io.BytesIO(raw)).convert("RGB")


def detect(image):
    if not model or not image:
        return {"ready": False, "boxes": [], "message": "NO MODEL", "width": 0, "height": 0}
    results = model.predict(image, imgsz=320, conf=0.35, verbose=False)
    boxes = []
    if not results:
        return {"ready": True, "boxes": [], "width": image.width, "height": image.height}
    r = results[0]
    for b in r.boxes:
        cls_id = int(b.cls[0]) if b.cls is not None else -1
        conf = float(b.conf[0]) if b.conf is not None else 0.0
        x1, y1, x2, y2 = [float(v) for v in b.xyxy[0].tolist()]
        label = r.names.get(cls_id, "object") if hasattr(r, "names") else "object"
        boxes.append({
            "label": label,
            "conf": conf,
            "x1": x1,
            "y1": y1,
            "x2": x2,
            "y2": y2,
        })
    return {"ready": True, "boxes": boxes, "width": image.width, "height": image.height}


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        payload = json.loads(line)
        img = decode_image(payload.get("dataUrl", payload.get("image", "")))
        result = detect(img)
        sys.stdout.write(json.dumps(result) + "\n")
        sys.stdout.flush()
    except Exception as exc:
        sys.stdout.write(json.dumps({"ready": False, "boxes": [], "message": f"ERROR: {exc.__class__.__name__}"}) + "\n")
        sys.stdout.flush()
