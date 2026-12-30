from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, call, patch

from backend.runtime_files import running_accounts


class RuntimeFilesTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.ids = [f"account-{i}" for i in range(250)]

    def test_large_roster_only_probes_existing_records_and_reflects_next_scan(self):
        runtime = self.root / "runtime"
        runtime.mkdir()
        (runtime / "account-8.json").touch()
        stale = runtime / "account-24.json"
        stale.touch()
        (runtime / "session.json").touch()
        probe = Mock(side_effect=lambda _, identifier: 42 if identifier == "account-8" else None)
        self.assertEqual(running_accounts(self.root, self.ids, probe), {"account-8"})
        self.assertEqual(probe.call_args_list, [call(self.root, "account-8"), call(self.root, "account-24")])
        (runtime / "account-8.json").unlink()
        stale.unlink()
        (runtime / "account-50.json").touch()
        probe.reset_mock(side_effect=True)
        probe.return_value = 47
        self.assertEqual(running_accounts(self.root, self.ids, probe), {"account-50"})
        probe.assert_called_once_with(self.root, "account-50")

    def test_small_roster_preserves_direct_probes(self):
        probe = Mock(return_value=None)
        with patch("backend.runtime_files.scandir") as scan:
            self.assertEqual(running_accounts(self.root, self.ids[:2], probe), set())
        scan.assert_not_called()
        self.assertEqual(probe.call_count, 2)

    def test_missing_folder_skips_probes_but_permission_errors_fall_back(self):
        probe = Mock(return_value=None)
        self.assertEqual(running_accounts(self.root, self.ids, probe), set())
        probe.assert_not_called()
        with patch("backend.runtime_files.scandir", side_effect=PermissionError):
            self.assertEqual(running_accounts(self.root, self.ids, probe), set())
        self.assertEqual(probe.call_count, 250)

    def test_plain_misses_skip_path_construction_and_preserve_special_names(self):
        runtime = self.root / "runtime"
        runtime.mkdir()
        (runtime / "ACCOUNT-7.JSON").touch()
        keys = self.ids + ["nested/key", r"nested\key", "D:key", "a_b"]
        expected = [key for key in keys if key == "account-7" or Path(f"{key}.json").name != f"{key}.json"]
        probe = Mock(return_value=None)
        with patch("backend.runtime_files.Path", wraps=Path) as construct:
            self.assertEqual(running_accounts(self.root, keys, probe), set())
        self.assertEqual(probe.call_args_list, [call(self.root, key) for key in expected])
        self.assertEqual(construct.call_count, 3)
