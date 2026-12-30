import ssl
from contextlib import contextmanager
from http.client import RemoteDisconnected
from unittest import TestCase
from unittest.mock import Mock, patch

from backend import proxy

PRIMARY = "api.ipify.org"
BACKUP = "checkip.amazonaws.com"


def connection(status=200, body=b"192.0.2.42\n"):
    conn = Mock()
    conn.getresponse.return_value.status = status
    conn.getresponse.return_value.read.return_value = body
    return conn


class ExitFallbackTests(TestCase):
    def test_primary_success_does_not_use_backup(self):
        primary = connection()
        with patch.object(proxy, "HTTPSConnection", return_value=primary) as direct:
            self.assertEqual(proxy.check_exit_port(None), "192.0.2.42")
        direct.assert_called_once_with(PRIMARY, timeout=12)
        primary.request.assert_called_once_with("GET", "/", headers={"Host": PRIMARY})
        primary.close.assert_called_once()

    def test_direct_tls_eof_uses_backup(self):
        primary, backup = connection(), connection(body=b"198.51.100.7")
        primary.request.side_effect = ssl.SSLEOFError(8, "test TLS EOF")
        with patch.object(proxy, "HTTPSConnection", side_effect=[primary, backup]) as direct:
            self.assertEqual(proxy.check_exit_port(None), "198.51.100.7")
        self.assertEqual([call.args[0] for call in direct.call_args_list], [PRIMARY, BACKUP])
        primary.close.assert_called_once()
        backup.close.assert_called_once()

    def test_bound_proxy_uses_same_port_on_both_attempts(self):
        calls = []

        @contextmanager
        def tunneled(port, host, timeout):
            calls.append((port, host, timeout))
            if host == PRIMARY:
                raise RemoteDisconnected()
            yield connection()

        with patch.object(proxy, "https_via_port", tunneled), patch.object(proxy, "HTTPSConnection") as direct:
            self.assertEqual(proxy.check_exit_port(9123), "192.0.2.42")
        self.assertEqual(calls, [(9123, PRIMARY, 12), (9123, BACKUP, 5)])
        direct.assert_not_called()

    def test_refused_socks_auth_is_not_retried(self):
        with patch.object(proxy, "https_via_port", side_effect=proxy.SocksFailure("SOCKS_AUTH")) as tunnel:
            with self.assertRaisesRegex(proxy.SocksFailure, "SOCKS_AUTH"):
                proxy.check_exit_port(9123)
            tunnel.assert_called_once_with(9123, PRIMARY, 12)

    def test_no_valid_response_does_not_allow_launch(self):
        rejected = connection(status=503)
        invalid = connection(body=b"not an IP")
        with patch.object(proxy, "HTTPSConnection", side_effect=[rejected, invalid]) as direct:
            with self.assertRaisesRegex(OSError, "Invalid exit IP"):
                proxy.check_exit_port(None)
        self.assertEqual(direct.call_count, 2)
