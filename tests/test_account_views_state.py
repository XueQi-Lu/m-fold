import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

from backend.account_views_state import LIMIT, change_account_views, preferred_account_view, read_account_views


SCOPE = {"group": "设计组", "search": " demo ", "status": "attention", "reason": "network", "sort": "quota"}


class AccountViewsStateTests(unittest.TestCase):
    def test_create_rename_remove_and_roundtrip(self):
        config = {"savedAccountViews": change_account_views([], {"type": "create", "name": "  设计组异常  ", "scope": SCOPE})}
        views = read_account_views(json.loads(json.dumps(config))["savedAccountViews"])
        [view] = views
        self.assertEqual(view["scope"], {**SCOPE, "search": "demo"})
        self.assertEqual(view["name"], "设计组异常")
        renamed = change_account_views(views, {"type": "rename", "id": view["id"], "name": "待排查"})
        self.assertEqual(renamed, [{**view, "name": "待排查"}])
        self.assertEqual(views, [view])
        self.assertEqual(change_account_views(renamed, {"type": "remove", "id": view["id"]}), [])

    def test_duplicate_and_cap_preserve_original(self):
        views = []
        for i in range(LIMIT):
            views = change_account_views(views, {"type": "create", "name": f"View {i}", "scope": SCOPE})
        with self.assertRaisesRegex(ValueError, "同名"):
            change_account_views(views, {"type": "rename", "id": views[1]["id"], "name": "view 0"})
        with self.assertRaisesRegex(ValueError, "最多"):
            change_account_views(views, {"type": "create", "name": "额外", "scope": SCOPE})
        self.assertEqual(len(views), LIMIT)
        self.assertEqual(views[1]["name"], "View 1")

    def test_only_supported_scope_is_retained(self):
        [view] = change_account_views([], {"type": "create", "name": "运行中",
            "scope": {**SCOPE, "status": "active", "unused": "ignore"}})
        self.assertEqual(view["scope"], {**SCOPE, "search": "demo", "status": "active", "reason": ""})
        self.assertEqual(read_account_views([None, {"name": "broken"}, view, dict(view)]), [view])
        with self.assertRaises(ValueError):
            change_account_views([view], {"type": "create", "name": "无效", "scope": {**SCOPE, "reason": []}})
        with self.assertRaises(ValueError):
            change_account_views([view], {"type": "remove", "id": "missing"})


    def test_default_and_legacy_view_modes(self):
        self.assertEqual(preferred_account_view(None), "detail")
        self.assertEqual(preferred_account_view(["grid"]), "detail")
        for name in ("detail", "grid", "list"):
            self.assertEqual(preferred_account_view(name), name)

    @unittest.skipUnless(sys.platform == "win32", "native workspace bridge requires Windows")
    def test_workspace_bridge_persists_views(self):
        from backend.workspace import Workspace

        with TemporaryDirectory() as folder:
            data_dir = Path(folder)
            first = Workspace(data_dir)
            reply = first.dispatch("saveUi", {"accountViewAction": {
                "type": "create", "name": "重新打开", "scope": SCOPE,
            }})
            self.assertTrue(reply["ok"], reply)
            [view] = reply["data"]["ui"]["savedAccountViews"]
            restarted = Workspace(data_dir)
            self.assertEqual(restarted.dispatch("snapshot")["data"]["ui"]["savedAccountViews"], [view])
            removed = restarted.dispatch("saveUi", {"accountViewAction": {"type": "remove", "id": view["id"]}})
            self.assertTrue(removed["ok"], removed)
            self.assertEqual(removed["data"]["ui"]["savedAccountViews"], [])
