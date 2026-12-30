"""Check the shipped icon variants without importing the Windows host."""
import shutil
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from scripts.build_icons import DOC_MARK_SIZE, ROOT, SIZES, WEB_SIZE, build_icons, rounded_icon_frame

MASTER = "mfold.png"
ICO = "mfold.ico"


class IconTests(unittest.TestCase):
    def test_shipped_variants_match_the_master(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            master_path = Path("assets") / MASTER
            for folder in ("assets", "frontend/public", "docs"):
                (root / folder).mkdir(parents=True)
            shutil.copyfile(ROOT / master_path, root / master_path)
            build_icons(root)

            # The generator always writes assets/mfold.ico; compare it with
            # whichever icon file this checkout ships.
            for path in ("assets/mfold.ico", "frontend/public/favicon.png", "docs/m-fold-mark.png"):
                with Image.open(root / path) as regenerated, Image.open(ROOT / path) as shipped:
                    self.assertEqual(regenerated.tobytes(), shipped.tobytes())
            with (Image.open(ROOT / master_path) as artwork,
                  Image.open(ROOT / "assets" / ICO) as icon,
                  Image.open(ROOT / "frontend/public/favicon.png") as web):
                self.assertEqual((artwork.size, artwork.mode), ((256, 256), "RGBA"))
                self.assertEqual(icon.ico.sizes(), {(size, size) for size in SIZES})
                for size in SIZES:
                    expected = rounded_icon_frame(artwork, size)
                    pixels = icon.ico.getimage((size, size))
                    self.assertEqual(pixels.tobytes(), expected.tobytes())
                    self.assertEqual([pixels.getpixel((x, y))[3] for x in (0, size - 1) for y in (0, size - 1)], [0] * 4)
                    self.assertGreater(pixels.getpixel((size // 2, size // 2))[3], 250)
                inset = 54
                self.assertEqual(icon.ico.getimage(artwork.size).crop((inset, inset, 256 - inset, 256 - inset)).tobytes(),
                                 artwork.crop((inset, inset, 256 - inset, 256 - inset)).tobytes())
                with Image.open(ROOT / "docs/m-fold-mark.png") as doc:
                    self.assertEqual(doc.size, (DOC_MARK_SIZE, DOC_MARK_SIZE))
                    self.assertEqual(doc.tobytes(), rounded_icon_frame(artwork, DOC_MARK_SIZE).tobytes())
                    self.assertEqual(doc.getpixel((0, 0))[3], 0)
                self.assertEqual(web.size, (WEB_SIZE, WEB_SIZE))
                self.assertEqual(web.tobytes(), artwork.resize(web.size, Image.Resampling.LANCZOS).tobytes())


if __name__ == "__main__":
    unittest.main()
