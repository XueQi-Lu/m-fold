import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from backend.account_runtime import AccountRuntime
from backend.account_service import AccountService
from backend.account_views import AccountViews
from backend.store import load
from backend.system_proxy import parse_system_proxy


class SystemProxyTests(unittest.TestCase):
    def test_fixed_proxy_parser(self):
        self.assertEqual(parse_system_proxy("127.0.0.1:7890"), {
            "scheme": "http", "host": "127.0.0.1", "port": 7890, "secret": None,
        })
        for invalid in ("", "http://localhost:0", "https://localhost:7890",
                        "http://u:p@localhost:7890", "socks5://localhost:7890"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                parse_system_proxy(invalid)

    def test_per_account_selection_persists_and_cannot_change_while_reserved(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            runtime = AccountRuntime(root)
            service = AccountService(runtime, lambda _: False)
            service.save({"name": "Alice", "browser": "edge", "systemProxy": True}, None)
            account = next(iter(load(root)["accounts"].values()))
            self.assertTrue(account["systemProxy"])
            self.assertIsNone(account["proxyId"])
            with runtime.reserve(account["id"]):
                with self.assertRaisesRegex(ValueError, "先关闭"):
                    service.save({**account, "systemProxy": False}, None)
            service.save({**account, "systemProxy": False}, None)
            self.assertNotIn("systemProxy", load(root)["accounts"][account["id"]])

    def test_proxy_failure_never_launches_direct(self):
        views = SimpleNamespace(sessions={}, _invoke=lambda fn: fn())
        verify = Mock()
        with patch("backend.account_views.windows_system_proxy", side_effect=ValueError("关闭代理")):
            with self.assertRaisesRegex(ValueError, "关闭代理"):
                AccountViews.open(views, {"id": "a", "systemProxy": True}, None, None, verify)
        verify.assert_not_called()

    def test_system_route_uses_same_loopback_relay_for_preflight_and_webview(self):
        from contextlib import nullcontext
        proxy = parse_system_proxy("127.0.0.1:7890")
        verify = Mock()
        def create(_profile, port, _language, state, ready):
            verify.assert_called_once_with(port)
            state["success"] = True
            ready.set()
        with tempfile.TemporaryDirectory() as folder:
            views = SimpleNamespace(sessions={}, staging={"a"}, _invoke=lambda fn: fn(),
                                    _create=create, data_dir=Path(folder))
            with patch("backend.account_views.windows_system_proxy", return_value=proxy), \
                    patch("backend.account_views.proxy_port", return_value=nullcontext(5555)) as relay:
                AccountViews.open(views, {"id": "a", "systemProxy": True}, None, None, verify)
            relay.assert_called_once_with(proxy, None)
            self.assertIn("a", views.sessions)
