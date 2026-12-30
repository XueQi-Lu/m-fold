"""Generate the documentation mark, favicon, and Windows ICO from the supplied artwork."""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
PUBLIC = ROOT / "frontend" / "public"
MASTER = ASSETS / "mfold.png"
ICO_NAME = "mfold.ico"
SIZES = (16, 24, 32, 48, 64, 128, 256)
WEB_SIZE = 96
CORNER_RADIUS = 54
DOC_MARK_SIZE = 176


def rounded_icon_frame(master, size):
    # Round the icon resource itself. Explorer does not apply CSS or clip a
    # square icon, and PNG-encoded ICO frames carry the coverage in alpha.
    scale = 4
    edge = size * scale
    mask = Image.new("L", (edge, edge))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, edge - 1, edge - 1),
                                          radius=round(CORNER_RADIUS * edge / 256), fill=255)
    alpha = mask.resize((size, size), Image.Resampling.BOX)
    icon = master.resize((size, size), Image.Resampling.LANCZOS)
    icon.putalpha(ImageChops.multiply(icon.getchannel("A"), alpha))
    return icon


def build_icons(root: Path = ROOT):
    assets = root / ASSETS.relative_to(ROOT)
    public = root / PUBLIC.relative_to(ROOT)
    master_path = assets / "mfold.png"
    if not master_path.is_file():
        raise ValueError("Missing assets/mfold.png.")
    with Image.open(master_path) as source:
        if source.size != (256, 256):
            raise ValueError("The icon master must be 256 × 256 pixels.")
        master = source.convert("RGBA")

    master.resize((WEB_SIZE, WEB_SIZE), Image.Resampling.LANCZOS).save(public / "favicon.png", optimize=True)
    rounded_icon_frame(master, DOC_MARK_SIZE).save(root / "docs" / "m-fold-mark.png", optimize=True)
    icon = rounded_icon_frame(master, SIZES[-1])
    icon.save(assets / ICO_NAME, sizes=[(size, size) for size in SIZES],
              append_images=[rounded_icon_frame(master, size) for size in SIZES[:-1]],
              optimize=True)


if __name__ == "__main__":
    build_icons()
