"""Independent, issuer-side readback of a teaching candidate into a new folder.

The caller provides the ZIP digest separately. This check compares the nested
tool tree with the original standard ZIP, not with the assembler's file map.
"""
import hashlib
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load(folder, target, trusted):
    require(not target.exists(), "E_EXISTS")
    require(not any((p / ".git").exists() for p in target.parents), "E_CHECKOUT")
    report = json.loads((folder / "build.json").read_bytes())
    require(report["state"] == "engineering-candidate", "E_STATE")
    version = report["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+-rc\.[1-9]\d*", version), "E_VERSION")
    archive = folder / f"AI-Workshop-v{version}.zip"
    base = folder / "standard" / f"AI-Level-Authoring-v{version}.zip"
    require(digest(archive.read_bytes()) == trusted == report["sha256"], "E_ZIP")
    require(digest(base.read_bytes()) == report["standard"], "E_STANDARD")
    with ZipFile(archive) as full, ZipFile(base) as kit:
        paths = full.namelist()
        require(len(paths) == len({n.casefold() for n in paths}) == report["files"], "E_COUNT")
        author = {n[7:] for n in paths if n.startswith("author/")}
        require(author == set(kit.namelist()), "E_AUTHOR")
        actual = {}
        for item in full.infolist():
            name = item.filename
            require(re.fullmatch(r"[\w.-]+(?:/[\w.-]+)*", name, re.ASCII)
                    and not any(p.endswith(".") for p in name.split("/"))
                    and not item.is_dir() and item.external_attr >> 28 != 10, "E_PATH " + name)
            content = full.read(item)
            if name.startswith("author/"):
                require(kit.read(name[7:]) == content, "E_NESTED " + name)
            elif name.startswith("reference-library/"):
                require(not re.search(r"(/(?:checks|qa|\.git|evidence|node_modules|workshop|private|production|projects)/|\.(ts|map|log|zip)$)", name), "E_LEAK " + name)
                if name.endswith(".mjs"):
                    require(name.endswith("/demo/start.mjs"), "E_SCRIPT " + name)
            else:
                require(name in {"CONTENTS.sha256", "README.md", "AGENTS.md"}, "E_SCOPE " + name)
            if name != "CONTENTS.sha256":
                actual[name] = digest(content)
        manifest = full.read("CONTENTS.sha256")
        require(digest(manifest) == report["contents"], "E_MANIFEST")
        require(manifest == "".join(f"{h}  {p}\n" for p, h in sorted(actual.items())).encode(), "E_SUMS")
        target.mkdir(parents=True)
        full.extractall(target)
    for name, checksum in actual.items():
        require(digest((target / name).read_bytes()) == checksum, "E_FILE " + name)
    print(trusted, len(paths), len(author), target)


if __name__ == "__main__":
    load(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3])
