"""Long-lived Windows coverage for non-destructive workbench restore/rollback."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest


@unittest.skipUnless(sys.platform == "win32", "needs Windows DPAPI and the desktop workspace")
class RestoreRoundtripTests(unittest.TestCase):
    def test_legacy_configuration_can_restore_and_roll_back(self):
        from backend.backup import export_settings, read_settings
        from backend.store import load
        from backend.workspace import Workspace

        with TemporaryDirectory() as folder:
            root = Path(folder)
            data_dir = root / "MFoldData"
            current = Workspace(data_dir)
            for command, payload in (
                    ("saveAccount", {"name": "Current", "browser": "edge"}),
                    ("saveUi", {"accountView": "detail"}),
            ):
                result = current.dispatch(command, payload)
                self.assertTrue(result["ok"], result)

            legacy_root = root / "legacy-data"
            legacy = Workspace(legacy_root)
            for command, payload in (
                    ("saveAccount", {"name": "Legacy", "browser": "edge"}),
                    ("saveUi", {"accountView": "grid"}),
            ):
                result = legacy.dispatch(command, payload)
                self.assertTrue(result["ok"], result)
            legacy_path = export_settings(root / "roundtrip.mfold", load(legacy_root))

            profile_root = data_dir / "profiles"
            profile_root.mkdir(parents=True, exist_ok=True)
            marker = profile_root / "unchanged.txt"
            marker.write_text("profile survives", encoding="utf-8")

            current.choose_backup = lambda _: legacy_path
            restored = current.dispatch("restoreBackup", {})
            self.assertTrue(restored["ok"], restored)
            self.assertEqual(restored["data"]["ui"]["accountView"], "grid")
            self.assertEqual([a["name"] for a in restored["data"]["accounts"]], ["Legacy"])
            [undo] = (data_dir / "backups").glob("MFold-*.mfold")
            self.assertEqual(read_settings(undo)["ui"]["accountView"], "detail")

            current.choose_backup = lambda _: undo
            rolled_back = current.dispatch("restoreBackup", {})
            self.assertTrue(rolled_back["ok"], rolled_back)
            self.assertEqual(rolled_back["data"]["ui"]["accountView"], "detail")
            self.assertEqual([a["name"] for a in rolled_back["data"]["accounts"]], ["Current"])
            self.assertEqual(marker.read_text(encoding="utf-8"), "profile survives")
