"""Run the desktop entry point with synthetic windows, routes and workspaces."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from importlib.util import module_from_spec, spec_from_file_location
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Event
import unittest
from unittest.mock import MagicMock, Mock, patch

from backend import continuity, updates
from backend.store import load, read_json, write_json


class ShutdownTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(TemporaryDirectory()))
        index = self.root / "frontend/dist/index.html"
        index.parent.mkdir(parents=True)
        index.touch()
        self.marker = self.root / "runtime/session.json"
        write_json(self.marker, dict(active=False, version=updates.VERSION))
        account = dict(id="a", name="A", browser="edge", proxyId=None)
        write_json(self.root / "workspace.json", dict(accounts={"a": account}, proxies={}, browsers={}))
        spec = spec_from_file_location("test_desktop", Path(__file__).resolve().parents[1] / "app_main.py")
        app = self.app = module_from_spec(spec)
        modules = {name: MagicMock() for name in ("webview", "win32event", "win32api", "winerror", "pystray")}
        with patch.dict(sys.modules, modules):
            spec.loader.exec_module(app)
        stack.enter_context(patch.dict(os.environ, LOCALAPPDATA=str(self.root)))
        stack.enter_context(patch.object(sys, "argv", ["app_main.py"]))
        stack.enter_context(patch.object(continuity, "start_log"))
        stack.enter_context(patch("backend.proxy_service.detect_core", return_value=""))
        stack.enter_context(patch("backend.snapshot.browser_paths", return_value={}))
        self.export = stack.enter_context(patch.object(continuity, "export_settings"))
        app.FROZEN = False
        app.DATA = app.ASSETS = self.root
        app.win32api.GetLastError.return_value = 0
        app.winerror.ERROR_ALREADY_EXISTS = 183
        app.resolve_dark_mode = lambda _: False
        self.window = app.webview.create_window.return_value
        self.window.native = None
        self.window.events.loaded.is_set.return_value = True
        self.mutex = app.win32event.CreateMutex.return_value
        self.tray = Mock(visible=True)
        app.start_tray = Mock(return_value=self.tray)
        app.register_launcher = Mock(return_value=Mock())
        self.pool = stack.enter_context(ThreadPoolExecutor(1))
        self.release = Event()
        stack.callback(self.release.set)

    def desktop(self, action):
        def run(init_tray, **kwargs):
            self.dispatch = self.window.expose.call_args.args[0]
            self.workspace = self.dispatch.__self__
            self.views = self.workspace._account_views
            self.views.bind_main_shortcuts = Mock()
            self.views.set_theme = Mock()
            init_tray()
            action()
        self.app.webview.start.side_effect = run
        self.app.main()

    def test_hide_keeps_bridge_alive_then_tray_exit_checkpoints_save(self):
        def act():
            self.assertTrue(self.dispatch("hideToTray")["ok"])
            self.window.hide.assert_called_once()
            self.assertTrue(self.dispatch("saveUi", {"compact": True})["ok"])
            self.app.start_tray.call_args.args[1]()
            self.window.destroy.assert_called_once()
        self.desktop(act)
        self.assertTrue(self.export.call_args.args[1]["ui"]["compact"])
        self.assertFalse(read_json(self.marker, {})["active"])
        self.tray.stop.assert_called_once()
        self.mutex.Close.assert_called_once()

    def test_route_failure_during_save_does_not_skip_remaining_cleanup(self):
        blocked = Event()
        replace = os.replace
        first, second = MagicMock(), MagicMock()
        first.__exit__.side_effect = ValueError("route cleanup failed")

        def pause(*args):
            if Path(args[1]).name != "workspace.json":
                return replace(*args)
            blocked.set()
            if not self.release.wait(5):
                raise TimeoutError
            replace(*args)

        def act():
            self.views.sessions.update(one={"route": first}, two={"route": second})
            self.worker = self.pool.submit(self.dispatch, "saveUi", {"compact": True})
            self.assertTrue(blocked.wait(5))
            self.assertEqual(self.workspace.pending_changes, 1)

        with patch("backend.store.os.replace", side_effect=pause):
            with self.assertRaisesRegex(ValueError, "route cleanup failed"):
                self.desktop(act)
            self.release.set()
            self.assertTrue(self.worker.result(5)["ok"])
        self.assertTrue(load(self.root)["ui"]["compact"])
        self.assertTrue(read_json(self.marker, {})["active"])
        self.export.assert_not_called()
        self.assertEqual(self.workspace.pending_changes, 0)
        second.__exit__.assert_called_once_with(None, None, None)
        self.assertFalse(self.views.sessions)
        self.tray.stop.assert_called_once()
        self.mutex.Close.assert_called_once()

    def test_cancel_during_exit_releases_reservation_and_keeps_recovery_marker(self):
        started = Event()

        def probe(*args, cancel_event, **kwargs):
            started.set()
            if not self.release.wait(5) or not cancel_event.is_set():
                raise AssertionError("expected cancellation")
            raise InterruptedError

        def act():
            self.views.inspect_quota = probe
            self.worker = self.pool.submit(self.dispatch, "refreshQuota", {"id": "a"})
            self.assertTrue(started.wait(5))
            self.assertTrue(self.dispatch("cancelQuotaRefresh")["ok"])
            self.assertTrue(self.workspace.runtime.reserved("a"))
        self.desktop(act)
        self.release.set()
        reply = self.worker.result(5)
        self.assertTrue(reply["ok"], reply)
        self.assertIn("停止", reply["data"]["notice"])
        self.assertFalse(self.workspace.runtime.reserved("a"))
        self.assertIsNone(self.workspace.quota_progress)
        self.assertEqual((self.workspace.pending, self.workspace.pending_changes), (0, 0))
        self.assertTrue(read_json(self.marker, {})["active"])
        self.export.assert_not_called()

    def test_timer_and_tray_failures_preserve_first_error_and_release_mutex(self):
        route = MagicMock()
        self.tray.stop.side_effect = OSError("synthetic detail")

        def act():
            self.views.timer = Mock()
            self.views.timer.Dispose.side_effect = ValueError("timer failure")
            self.views.reply_timer = Mock()
            self.views.sessions["a"] = {"route": route}

        with self.assertLogs("mfold", level="ERROR") as messages:
            with self.assertRaisesRegex(ValueError, "timer failure"):
                self.desktop(act)
        self.assertNotIn("synthetic detail", str(messages.output))
        self.views.reply_timer.Dispose.assert_called_once()
        route.__exit__.assert_called_once_with(None, None, None)
        self.app.register_launcher.return_value.assert_called_once()
        self.tray.stop.assert_called_once()
        self.mutex.Close.assert_called_once()

    def test_close_before_load_does_not_mark_session_clean(self):
        self.window.events.loaded.is_set.return_value = False
        self.desktop(lambda: None)
        self.assertTrue(read_json(self.marker, {})["active"])
        self.export.assert_not_called()
        self.tray.stop.assert_called_once()
        self.mutex.Close.assert_called_once()
