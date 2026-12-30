"""Reduce failed per-account runtime-file opens during workspace refresh."""
from os import scandir
from pathlib import Path


def _needs_probe(name, names):
    if name.lower() in names:
        return True
    # A plain filename ending in .json is already its own basename. Keep
    # pathlib's platform-specific check for separators and drive prefixes.
    return ("/" in name or "\\" in name or ":" in name) and Path(name).name != name


def running_accounts(data_dir, identifiers, probe):
    """Check likely active accounts, leaving PID validation to the existing probe."""
    identifiers = tuple(identifiers)
    # For a short list, opening each record is cheaper than listing the folder.
    if len(identifiers) >= 8:
        try:
            with scandir(data_dir / "runtime") as entries:
                names = {entry.name.lower() for entry in entries}
        except FileNotFoundError:
            return set()
        except OSError:
            # Preserve the previous per-record behavior if enumeration fails.
            pass
        else:
            identifiers = tuple(key for key in identifiers
                                if _needs_probe(f"{key}.json", names))
    return {key for key in identifiers if probe(data_dir, key) is not None}
