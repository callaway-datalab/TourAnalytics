"""
Shrink a course_images folder for upload (update 972).

Every hole image is made at most 2400 pixels wide (the site shrinks anything wider to that anyway) and saved as
JPEG, quality 85. The corners json files are copied as they are: they still fit, because the whole image is
scaled (nothing is cropped). (update 987) A shrunk image also gets <name>.orig.json with its original size, so
x_pix / y_pix measured on the original still land in the right place. The result is zipped, ready for Upload
Data > Strategy Maps > Hole images.

Use:  python shrink_images.py "C:\\path\\to\\course_images"
Makes: course_images_small\\ (next to it) and course_images_small.zip
Needs: pip install pillow
"""
import json
import os
import shutil
import sys
import zipfile

from PIL import Image

Image.MAX_IMAGE_PIXELS = None  # (big aerial images are fine)
MAX_W = 2400
QUALITY = 85


def main(src):
    src = os.path.abspath(src.rstrip("\\/"))
    if not os.path.isdir(src):
        sys.exit(f"Not a folder: {src}")
    dst = src + "_small"
    n_img = n_json = 0
    before = after = 0
    for root, _, files in os.walk(src):
        out_dir = os.path.join(dst, os.path.relpath(root, src))
        os.makedirs(out_dir, exist_ok=True)
        for f in files:
            p = os.path.join(root, f)
            low = f.lower()
            if low.endswith(".orig.json"):
                continue  # (an earlier run's; made again below)
            if low.endswith(".json"):
                shutil.copy2(p, os.path.join(out_dir, f))
                n_json += 1
            elif low.endswith((".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff")):
                before += os.path.getsize(p)
                im = Image.open(p)
                im = im.convert("RGB")  # (JPEG has no transparency)
                if im.width > MAX_W:
                    # (update 987) the original size, for the pixels (x_pix, y_pix) measured on it
                    with open(os.path.join(out_dir, os.path.splitext(f)[0] + ".orig.json"), "w") as fh:
                        json.dump({"originalWidth": im.width, "originalHeight": im.height}, fh)
                    im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
                q = os.path.join(out_dir, os.path.splitext(f)[0] + ".jpg")
                im.save(q, "JPEG", quality=QUALITY, optimize=True)
                after += os.path.getsize(q)
                n_img += 1
    if not n_img:
        sys.exit("No images found in that folder.")
    zpath = dst + ".zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(dst):
            for f in files:
                p = os.path.join(root, f)
                z.write(p, os.path.join(os.path.basename(src), os.path.relpath(p, dst)))
    mb = lambda b: b / 1048576
    print(f"{n_img} images: {mb(before):.1f} MB -> {mb(after):.1f} MB. {n_json} corner files copied.")
    print(f"Zip: {zpath} ({mb(os.path.getsize(zpath)):.1f} MB)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit('Use: python shrink_images.py "path\\to\\course_images"')
    main(sys.argv[1])
