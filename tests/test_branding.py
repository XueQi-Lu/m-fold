import unittest

from backend.branding import APP_NAME
from backend.window_layout import window_title


class BrandingTests(unittest.TestCase):
    def test_visible_window_title_and_compact_caption(self):
        account = {"name": "账号 A", "group": "组 B"}
        self.assertEqual(APP_NAME, "M Fold")
        self.assertEqual(window_title(account), "账号 A · 组 B · M Fold")
        self.assertEqual(window_title(account, include_app_name=False), "账号 A · 组 B")
        self.assertEqual(window_title({"name": "账号 A"}), "账号 A · M Fold")
