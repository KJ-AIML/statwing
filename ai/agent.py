import json
import math
import os
import sys
import time

TARGET_ALT = 6.0
MODEL_PATH = os.environ.get("ONNX_MODEL", "")


def clamp(value, min_v=-1.0, max_v=1.0):
    return max(min_v, min(max_v, value))


def compute_action(obs, t):
    pos = obs.get("position", [0, 0, 0])
    vel = obs.get("velocity", [0, 0, 0])

    altitude_error = TARGET_ALT - pos[1]
    vertical_damping = -vel[1] * 0.12
    thrust = clamp(altitude_error * 0.2 + vertical_damping, -0.6, 0.6)

    pitch = 0.18
    roll = math.sin(t * 0.3) * 0.15
    yaw = math.sin(t * 0.6) * 0.2

    return {
        "thrust": thrust,
        "pitch": clamp(pitch),
        "roll": clamp(roll),
        "yaw": clamp(yaw),
    }


def build_onnx_session():
    if not MODEL_PATH:
        return None
    try:
        import onnxruntime as ort
    except Exception:
        return None
    try:
        return ort.InferenceSession(MODEL_PATH)
    except Exception:
        return None


def onnx_action(session, obs):
    # Expecting a single input vector [pos, vel, rot, modeFlag]
    try:
        import numpy as np
    except Exception:
        return None

    pos = obs.get("position", [0, 0, 0])
    vel = obs.get("velocity", [0, 0, 0])
    rot = obs.get("rotation", [0, 0, 0, 1])
    mode = 1.0 if obs.get("mode") == "realistic" else 0.0
    features = np.array([*pos, *vel, *rot, mode], dtype=np.float32)[None, :]

    input_name = session.get_inputs()[0].name
    outputs = session.run(None, {input_name: features})
    if not outputs:
        return None
    raw = outputs[0][0]
    if len(raw) < 4:
        return None
    return {
        "thrust": clamp(float(raw[0])),
        "pitch": clamp(float(raw[1])),
        "roll": clamp(float(raw[2])),
        "yaw": clamp(float(raw[3])),
    }


def main():
    start = time.time()
    session = build_onnx_session()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            obs = json.loads(line)
        except json.JSONDecodeError:
            continue

        action = None
        if session:
            action = onnx_action(session, obs)

        if not action:
            t = time.time() - start
            action = compute_action(obs, t)

        sys.stdout.write(json.dumps(action) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
