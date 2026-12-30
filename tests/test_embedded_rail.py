from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from backend.account_views import AccountViews, TOP_PANEL_MAX_HEIGHT, TOP_TOOLS_HEIGHT


class EmbeddedRailTests(unittest.TestCase):
    def test_native_relayout_uses_measured_height_only_when_expanded(self):
        view = SimpleNamespace(rail_height=TOP_TOOLS_HEIGHT, rail_collapsed=False,
                               panel=object(), active="a", _invoke=lambda fn: fn(), _layout=Mock())
        AccountViews.set_rail_height(view, 86)
        self.assertEqual(view.rail_height, 86)
        view._layout.assert_called_once()
        AccountViews.set_rail_height(view, 86)
        view._layout.assert_called_once()
        view.rail_collapsed = True
        AccountViews.set_rail_height(view, 240)
        self.assertEqual(view.rail_height, TOP_PANEL_MAX_HEIGHT)
        view._layout.assert_called_once()

    def test_bad_measurements_cannot_resize_the_native_window(self):
        view = Mock()
        for height in [False, None, "84", 41, 84.5]:
            with self.subTest(height=height), self.assertRaises(ValueError):
                AccountViews.set_rail_height(view, height)
        view._invoke.assert_not_called()
