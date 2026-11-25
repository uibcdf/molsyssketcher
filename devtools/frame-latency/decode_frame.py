"""Decode lossless compositor frames for the developer timing receiver."""

import base64
from hashlib import sha256
from io import BytesIO
import json
import sys

from PIL import Image


def frame_pixels(request):
    with Image.open(BytesIO(base64.b64decode(request["data"], validate=True))) as image:
        if image.format != "PNG" or image.width > 1280 or image.height > 900:
            raise ValueError("Expected a bounded PNG screencast frame")
        rgb = image.convert("RGB")
    width = rgb.width / request["viewport"]["width"]
    height = rgb.height / request["viewport"]["height"]
    marker = request["marker"]
    px = round((marker["x"] + marker["width"] / 2) * width)
    py = round((marker["y"] + marker["height"] / 2) * height)
    crops = []
    for view in request["views"]:
        # Sample the drawing interior separately from the marker and controls.
        left, top = round((view["x"] + 2) * width), round((view["y"] + 2) * height)
        right = round((view["x"] + view["width"] - 2) * width)
        bottom = round((view["y"] + view["height"] - 2) * height)
        if not (0 <= left < right <= rgb.width and 0 <= top < bottom <= rgb.height):
            raise ValueError("A measured SVG must be visible in the frame")
        crop = rgb.crop((left, top, right, bottom))
        crops.append({
            "sha256": sha256(crop.tobytes()).hexdigest(),
            "drawn": any(low != high for low, high in crop.getextrema()),
        })
    return {"marker": rgb.getpixel((px, py)), "views": crops}


for line in sys.stdin:
    print(json.dumps(frame_pixels(json.loads(line)), allow_nan=False), flush=True)
