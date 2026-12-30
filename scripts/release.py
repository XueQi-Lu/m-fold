"""Version resources and portable release validation for build-windows.ps1."""
import hashlib
from pathlib import Path
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.branding import APP_NAME, VERSION
from backend.updates import PACKAGE, unpack

tag = "v" + VERSION
log = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
heading = f"\n## [{VERSION}] - "
_, found, section = log.partition(heading)
if not found or heading in section:
    sys.exit(f"Expected exactly one changelog entry for {VERSION}")
notes = section.partition("\n")[2].split("\n## ", 1)[0].strip()
if not notes:
    sys.exit("Missing release notes")
build = ROOT / "build"
if sys.argv[1] == "metadata":
    if len(sys.argv) > 2 and sys.argv[2] and sys.argv[2] != tag:
        sys.exit("Git tag does not match application version")
    numbers = (*map(int, VERSION.split(".")), 0)
    (build / "version.txt").write_text(f"""VSVersionInfo(
 ffi=FixedFileInfo(filevers={numbers}, prodvers={numbers}, mask=63, flags=0, OS=262148, fileType=1, subtype=0, date=(0,0)),
 kids=[StringFileInfo([StringTable('040904B0', [
 StringStruct('FileDescription', '{APP_NAME}'), StringStruct('ProductName', '{APP_NAME}'),
 StringStruct('OriginalFilename', 'MFold.exe'), StringStruct('FileVersion', '{VERSION}'),
 StringStruct('ProductVersion', '{VERSION}')])]), VarFileInfo([VarStruct('Translation', [1033,1200])])])
""", encoding="utf-8")
elif sys.argv[1] == "verify":
    package = ROOT / "release" / PACKAGE
    with package.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    with tempfile.TemporaryDirectory(dir=build) as stage:
        path = Path(stage) / PACKAGE
        shutil.copyfile(package, path)
        unpack(path, "sha256:" + digest)
        app = path.parent / "MFold"
        license_file = app / "LICENSE"
        if not license_file.is_file() or license_file.read_bytes() != (ROOT / "LICENSE").read_bytes():
            sys.exit("Missing or modified LICENSE")
        if not (app / "_internal/frontend/dist/index.html").is_file():
            sys.exit("Missing frontend assets")
    package.with_suffix(".zip.sha256").write_text(f"{digest}  {PACKAGE}\n", encoding="ascii")
    (build / "release-notes.md").write_text(f"{notes}\n\nSHA-256 `{digest}`\n", encoding="utf-8")
    print(tag, digest)
else:
    sys.exit("Expected metadata or verify")
