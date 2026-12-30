"""Offline bridge benchmark. Run from repo root with PYTHONPATH=."""
import ctypes
import sys
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter
from types import SimpleNamespace
from unittest.mock import MagicMock


def prepare_offline():
    """Install Windows stand-ins only in a dedicated benchmark/test process."""
    if sys.platform != "win32":
        ctypes.windll = MagicMock()
        for mod in "pythoncom win32crypt winreg win32con win32gui win32process winerror win32com win32com.client".split():
            sys.modules[mod] = MagicMock()
        sys.modules["pywintypes"] = SimpleNamespace(error=OSError)

    from backend import proxy_service, snapshot

    proxy_service.detect_core = lambda: ""
    snapshot.browser_paths = lambda _: {}


def run(n):
    from backend.store import write_json
    from backend.workspace import Workspace

    with TemporaryDirectory() as folder:
        root = Path(folder)
        accounts = {str(i): dict(id=str(i), name=str(i), browser="edge", proxyId=None) for i in range(n)}
        write_json(root / "workspace.json", dict(accounts=accounts, proxies={}, browsers={}))
        (root / "runtime").mkdir()
        app = Workspace(root)
        views = SimpleNamespace(active=None, sessions={"0": {"unread": False}})
        app._account_views = views
        rev = app.dispatch("snapshot")["data"]["syncRevision"]
        for mode, count in [("idle", 200), ("toggle", 200), ("saveUi", 5)]:
            samples = []
            for trial in range(8):
                start = perf_counter()
                for i in range(count):
                    if mode == "saveUi":
                        data = app.dispatch(mode, {"compact": bool(i % 2)})["data"]
                    else:
                        if mode == "toggle":
                            views.sessions["0"]["unread"] = not views.sessions["0"]["unread"]
                        data = app.dispatch("runtimeState", {"since": rev})["data"]
                        if mode == "toggle":
                            assert data["states"]["0"]["unread"] == views.sessions["0"]["unread"]
                        else:
                            assert data == {"syncRevision": rev, "changes": {}}
                    rev = data["syncRevision"]
                samples.append(round((perf_counter() - start) * 1e6 / count, 1))
            print(n, mode, median(samples[1:]), samples[1:])


if __name__ == "__main__":
    prepare_offline()
    for size in (10, 500, 1000):
        run(size)
