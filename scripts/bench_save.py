"""Synthetic end-to-end command times in ms. See docs/save-review.md."""
from argparse import ArgumentParser
from collections import defaultdict
from contextlib import ExitStack
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter_ns
from unittest.mock import patch

from bench_feed import prepare_offline


COLUMNS = "total read check encode atomic wait snapshot".split()


def run(n, history):
    from backend import account_runtime, store
    from backend.workspace import Workspace

    times = defaultdict(int)

    def measure(name, fn):
        def timed(*args, **kwargs):
            start = perf_counter_ns()
            try:
                return fn(*args, **kwargs)
            finally:
                times[name] += perf_counter_ns() - start
        return timed

    with TemporaryDirectory() as folder, ExitStack() as stack:
        root = Path(folder)
        accounts = {str(i): dict(id=str(i), name=str(i), browser="edge", proxyId=None) for i in range(n)}
        if history:
            for account in accounts.values():
                account.update(note="test", language="en-US", group="A", avatar="a", review={},
                               quotaHistory=[{"day": str(i), "used": i} for i in range(history)])
        store.write_json(root / "workspace.json", dict(accounts=accounts, proxies={}, browsers={}))
        (root / "runtime").mkdir()
        app = Workspace(root)
        assert app.dispatch("snapshot")["ok"]
        lock = app.lock

        class Meter:
            def __enter__(self):
                acquire()

            def __exit__(self, *args):
                lock.release()

        acquire = measure("wait", lock.acquire)
        app.lock = app.runtime.lock = Meter()
        for obj, attr, key in [(store, "read_json", "read"), (store, "validate_workspace", "check"),
                               (account_runtime, "validate_workspace", "check"),
                               (store.json, "dumps", "encode"), (store, "write_bytes", "atomic"),
                               (app, "_snapshot", "snapshot")]:
            stack.enter_context(patch.object(obj, attr, measure(key, getattr(obj, attr))))
        ids = list(accounts)[:100]
        for cmd, payload in [
            ("saveUi", lambda b: dict(compact=b)),
            ("pinAccount", lambda b: dict(id="0", pinned=b)),
            ("editAccounts", lambda b: dict(ids=ids, action="group", group="A" if b else "B")),
        ]:
            samples = []
            for i in range(32):
                times.clear()
                reply = measure("total", app.dispatch)(cmd, payload(bool(i % 2)))
                assert reply["ok"], reply
                if i >= 2:
                    samples.append(times.copy())
            print(n, cmd, *(round(median(s[k] for s in samples) / 1e6, 4) for k in COLUMNS))


if __name__ == "__main__":
    prepare_offline()
    parser = ArgumentParser()
    parser.add_argument("--history", type=int, default=0)
    parser.add_argument("--size", type=int, nargs="+", default=[10, 500, 1000])
    args = parser.parse_args()
    print("size command", *COLUMNS)
    for size in args.size:
        run(size, args.history)
