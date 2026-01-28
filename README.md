# Statwing Drone Sim

A desktop drone simulation built with Electron + Babylon.js. It features a third?person main camera, an FPV mini?view for computer vision, arcade/realistic flight modes, and a simple AI autopilot hook.

## Features
- Third?person main view + independent FPV mini view
- Arcade/realistic flight physics
- Keyboard controls + HUD
- Procedural terrain with obstacles and props
- YOLO object detection on FPV feed (Python)
- Optional ONNX autopilot (Python)

## Controls
- W/S: forward/back
- A/D: yaw left/right (turn)
- Q/E: roll left/right
- Space / Shift: up / down
- M: auto/manual
- F: arcade/realistic
- R: reset
- P: pause
- H: toggle help
- G: invert pitch

## Requirements
- Node.js (LTS recommended)
- Python 3.10+ (for CV / AI features)

## Setup
```powershell
npm install
```

Optional (for CV + AI):
```powershell
py -m pip install ultralytics pillow numpy onnxruntime
```

## Run
```powershell
npm run dev
```

## CV / AI configuration
- YOLO model path (optional): set `YOLO_MODEL` to a local `.pt` file.
- ONNX autopilot path (optional): set `ONNX_MODEL` to a local `.onnx` file.

If you do not provide a YOLO model, the HUD will show `NO MODEL` and CV stays off.

## Notes
- The FPV feed uses a render target + readback, which can be CPU heavy on low?end GPUs.
- See `CREDITS.md` for asset licenses.
