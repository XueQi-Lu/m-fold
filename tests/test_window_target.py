from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from backend.window_layout import target_screen, tiles


MAIN = {"id": "main", "primary": True, "area": [0, 0, 1600, 900]}
LEFT = {"id": "left", "primary": False, "area": [-1920, 0, 1920, 1040]}


class WindowTargetTests(unittest.TestCase):
    def test_explicit_display_uses_its_work_area(self):
        self.assertIs(target_screen([MAIN, LEFT], "left"), LEFT)
        positions = tiles(target_screen([MAIN, LEFT], "left")["area"], 3)
        self.assertTrue(all(-1920 <= x and x + w <= 0 for x, _, w, _ in positions))

    def test_disconnected_display_does_not_silently_fall_back(self):
        with self.assertRaisesRegex(ValueError, "所选显示器已断开"):
            target_screen([MAIN], "left")

    def test_default_and_recovery_can_use_primary(self):
        self.assertIs(target_screen([LEFT, MAIN]), MAIN)
        self.assertIs(target_screen([MAIN], "left", recover=True), MAIN)
        self.assertIs(target_screen([LEFT, MAIN], "left", recover=True), LEFT)

    def test_empty_monitor_inventory_does_not_raise_index_error(self):
        for requested, recover in [(None, False), ("left", False), ("left", True)]:
            with self.subTest(requested=requested, recover=recover):
                with self.assertRaisesRegex(ValueError, "没有可用显示器"):
                    target_screen([], requested, recover=recover)


    @unittest.skipUnless(sys.platform == "win32", "native workspace requires Windows")
    def test_manual_arrange_stops_before_touching_accounts(self):
        from backend.workspace import Workspace

        with TemporaryDirectory() as folder:
            workspace = Workspace(Path(folder))
            result = workspace.dispatch("saveAccount", {"name": "Demo", "browser": "edge"})
            self.assertTrue(result["ok"], result)
            [account] = result["data"]["accounts"]
            with (patch("backend.window_layout.screens", return_value=[MAIN]),
                  patch.object(workspace, "_float_account") as detach,
                  patch.object(workspace, "_start_embedded") as start):
                with self.assertRaisesRegex(ValueError, "所选显示器已断开"):
                    workspace._arrange({"ids": [account["id"]], "screen": "left"})
                detach.assert_not_called()
                start.assert_not_called()
