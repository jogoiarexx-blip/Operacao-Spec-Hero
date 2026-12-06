"""Build the runtime glTF from the unchanged original GLB. Requires Pillow + WebP."""
from io import BytesIO
import json
from pathlib import Path
import struct

from PIL import Image


ROOT = Path(__file__).resolve().parent.parent / "dist/client/assets"
TEXTURES = {
    "normal": ("normal.webp", {"quality": 92}),
    "texture_0": ("basecolor.webp", {"quality": 90}),
    "texture_0_metallic_roughness": ("metallic_roughness.webp", {"quality": 92}),
}
MAX_TEXTURE_SIZE = 1024


def main():
    source = (ROOT / "iris.glb").read_bytes()
    magic, version, length, json_size, json_type = struct.unpack_from("<4sIII4s", source)
    if (magic, version, length, json_type) != (b"glTF", 2, len(source), b"JSON"):
        raise ValueError("Expected the original glTF 2 binary container.")
    document = json.loads(source[20:20 + json_size])
    start = 28 + json_size
    views = document["bufferViews"]
    images = document["images"]
    image_views = {image["bufferView"] for image in images}
    layout = {}
    geometry = []
    binary = bytearray()
    for index, view in enumerate(views):
        if index in image_views:
            continue
        binary.extend(b"\0" * (-len(binary) % 4))
        offset = start + view.get("byteOffset", 0)
        layout[index] = len(geometry)
        geometry.append({**view, "byteOffset": len(binary)})
        binary.extend(source[offset:offset + view["byteLength"]])
    for accessor in document["accessors"]:
        accessor["bufferView"] = layout[accessor["bufferView"]]
    out = ROOT / "iris-runtime"
    out.mkdir(exist_ok=True)
    for image in images:
        view = views[image.pop("bufferView")]
        offset = start + view.get("byteOffset", 0)
        pixels = Image.open(BytesIO(source[offset:offset + view["byteLength"]]))
        if max(pixels.size) > MAX_TEXTURE_SIZE:
            pixels.thumbnail((MAX_TEXTURE_SIZE, MAX_TEXTURE_SIZE), Image.Resampling.LANCZOS)
        filename, settings = TEXTURES[image["name"]]
        pixels.save(out / filename, format="WEBP", method=5, **settings)
        image.update(uri=filename, mimeType="image/webp")
    for texture in document["textures"]:
        texture.setdefault("extensions", {})["EXT_texture_webp"] = {
            "source": texture.pop("source"),
        }
    document["extensionsUsed"] = ["EXT_texture_webp"]
    document["extensionsRequired"] = ["EXT_texture_webp"]
    (out / "model.bin").write_bytes(binary)
    document["bufferViews"] = geometry
    document["buffers"] = [{"uri": "model.bin", "byteLength": len(binary)}]
    (out / "iris.gltf").write_text(json.dumps(document, separators=(",", ":")) + "\n")
    print(sum(p.stat().st_size for p in out.iterdir()), "bytes")


if __name__ == "__main__":
    main()
