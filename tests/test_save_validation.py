from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from backend.store import load, validate_workspace, write_json
from backend.workspace import Workspace


class SaveValidationTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.path = self.root / "workspace.json"
        self.account = dict(id="A_1-x", name="A", browser="edge", proxyId=None)
        self.key = self.account["id"]
        write_json(self.path, dict(accounts={self.key: self.account}, proxies={}, browsers={}))
        self.app = Workspace(self.root)

    def call(self, command, **payload):
        reply = self.app.dispatch(command, payload)
        self.assertTrue(reply["ok"], reply)
        return reply["data"]

    def test_invalid_fields_including_late_history_point(self):
        for field, bad in [("review", None), ("review", []), ("note", None), ("language", 1),
                           ("group", False), ("avatar", {}), ("quotaHistory", None),
                           ("quotaHistory", {}), ("quotaHistory", [{"day": "1"}, {"day": " "}]),
                           ("quotaHistory", [None]), ("browser", []), ("browser", "other"),
                           ("proxyId", "missing"), ("proxyId", [])]:
            with self.subTest(field=field, bad=bad), self.assertRaises(ValueError):
                validate_workspace(dict(accounts={self.key: {**self.account, field: bad}}, proxies={}, browsers={}))
        for key in ("../bad", "A\n", "é", self.key):
            account = dict(self.account, id=key)
            if key == self.key:
                del account["proxyId"]
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_workspace(dict(accounts={key: account}, proxies={}, browsers={}))

    def test_failed_replace_leaves_old_file_and_allows_retry(self):
        before = self.path.read_bytes()
        rev = self.call("snapshot")["syncRevision"]
        with patch("backend.store.os.replace", side_effect=PermissionError), self.assertLogs("mfold"):
            self.assertFalse(self.app.dispatch("saveUi", {"compact": True})["ok"])
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(self.call("runtimeState", since=rev)["changes"], {})
        self.assertEqual(self.app.pending_changes, 0)
        self.assertTrue(self.call("saveUi", compact=True)["compact"])
        self.assertTrue(load(self.root)["ui"]["compact"])

    def test_same_settings_apply_again_and_keep_external_edits(self):
        views = SimpleNamespace(active=None, sessions={}, set_theme=Mock(), set_rail_collapsed=Mock())
        self.app._account_views = views
        settings = dict(theme="dark", railCollapsed=False)
        self.call("saveUi", **settings)
        data = load(self.root)
        data["accounts"][self.key].update(note="external", review={}, quotaHistory=[{"day": "1"}],
                                          cliKeyEnv="obsolete")
        write_json(self.path, data)
        result = self.call("saveUi", **settings)
        self.assertEqual(result["accounts"][0]["note"], "external")
        self.assertEqual(views.set_theme.call_count, 2)
        self.assertEqual(views.set_rail_collapsed.call_count, 2)
        self.assertNotIn("cliKeyEnv", self.path.read_text(encoding="utf-8"))
        self.assertEqual(load(self.root)["accounts"][self.key]["quotaHistory"], [{"day": "1"}])

    def test_concurrent_edit_waits_for_replace_and_preserves_both_changes(self):
        replacing, waiting, release = Event(), Event(), Event()
        replace, lock = os.replace, self.app.lock

        class ObservedLock:
            def __enter__(self):
                if replacing.is_set():
                    waiting.set()
                lock.acquire()

            def __exit__(self, *args):
                lock.release()

        def pause_once(*args):
            if not replacing.is_set():
                replacing.set()
                if not release.wait(5):
                    raise TimeoutError
            replace(*args)

        with ThreadPoolExecutor(2) as pool, patch.object(self.app, "lock", ObservedLock()), \
                patch("backend.store.os.replace", pause_once):
            first = pool.submit(self.call, "pinAccount", id=self.key, pinned=True)
            try:
                self.assertTrue(replacing.wait(5))
                second = pool.submit(self.call, "editAccounts", ids=[self.key], action="group", group="new")
                self.assertTrue(waiting.wait(5))
                self.assertFalse(second.done())
            finally:
                release.set()
            first.result(timeout=5)
            result = second.result(timeout=5)
        for item in (load(self.root)["accounts"][self.key], result["accounts"][0]):
            self.assertTrue(item["pinned"])
            self.assertEqual(item["group"], "new")
