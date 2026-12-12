"""Create the 0.2.1 URL-only patch from the pinned published stable archive."""
import base64
import hashlib
import io
import json
import pathlib
import sys
import tarfile

root = pathlib.Path(sys.argv[1])
source = root / "openadminjs-0.2.0.tgz"
target = root / "openadminjs-0.2.1.tgz"
expected = "7HKUWt0UhPh9E0RjKflTL8cpRzOyUODho/2TvR2PGtG6twWJ5IfTsOzwEwKRxiJus50qe8T9RwaGCl3YovMPpA=="
assert base64.b64encode(hashlib.sha512(source.read_bytes()).digest()).decode() == expected, "Unexpected original archive"
old = b"https://js-senpai.github.io/open-admin-js/"
new = b"https://openadminjs.pages.dev/"
allowed = {"package/README.md", "package/template/README.md"}
manifest = "package/package.json"
changed = set()
expected_files = {}
with tarfile.open(source, "r:gz") as src, tarfile.open(target, "w:gz", format=tarfile.PAX_FORMAT) as dst:
    for member in src:
        assert member.isfile() or member.isdir(), f"Unexpected archive entry: {member.name}"
        if member.isdir():
            dst.addfile(member)
            continue
        assert member.name not in expected_files, "Duplicate entry"
        data = src.extractfile(member).read()
        original = data
        if member.name == manifest:
            pkg = json.loads(data)
            assert pkg["name"] == "openadminjs" and pkg["version"] == "0.2.0"
            assert pkg["homepage"] == old.decode()
            pkg["version"] = "0.2.1"
            pkg["homepage"] = new.decode()
            data = (json.dumps(pkg, indent=2, ensure_ascii=False) + "\n").encode()
            original_pkg = json.loads(original)
            assert {k for k in pkg if pkg[k] != original_pkg[k]} == {"version", "homepage"}
        elif member.name in allowed:
            data = data.replace(old + b"docs.html", new + b"docs").replace(old, new)
        if data != original:
            changed.add(member.name)
        member.size = len(data)
        expected_files[member.name] = hashlib.sha256(data).hexdigest()
        dst.addfile(member, io.BytesIO(data))
assert manifest in changed and "package/README.md" in changed, f"Missing expected changes: {changed}"
assert changed <= allowed | {manifest}
with tarfile.open(target, "r:gz") as result:
    actual = {m.name: hashlib.sha256(result.extractfile(m).read()).hexdigest() for m in result if m.isfile()}
assert actual == expected_files, "Archive content mismatch"
print("Verified documentation-only patch; changed:", ", ".join(sorted(changed)))
print("Verified file count:", len(actual))
