"""Independent, issuer-side readback of a teaching candidate into a new folder.

The caller provides the ZIP digest separately. This check compares the nested
tool tree with the original standard ZIP, not with the assembler's file map.
"""
from collections import Counter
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


# Release expectations for this inventory. Validate the shipped ZIP, never
# import the builder or rely on its reported asset and part counts.
WORKBOOKS = {
    "artvip": ("AV", 563), "grab3d-cozy": ("CZ", 625),
    "marso-simready": ("MS", 91), "neoworld-10k": ("NW", 1324),
    "nvidia-simready": ("SR", 3285), "robocasa365-glb": ("RC", 1576),
}


def check_art(full):
    prefix = "art-resources/"
    allowed = {"README.md", "catalog.json"} | {s + "/catalog.xls" for s in WORKBOOKS}
    require({n[len(prefix):] for n in full.namelist() if n.startswith(prefix)} == allowed, "E_ART_SCOPE")
    index = json.loads(full.read(prefix + "catalog.json"))
    sources = {s["id"]: s for s in index["sources"]}
    require(sources.keys() == WORKBOOKS.keys() and len(index["sources"]) == 6, "E_ART_LIBRARIES")
    items = {r["id"]: r for r in index["items"]}
    require(len(items) == len(index["items"]) == 7464, "E_ART_ITEMS")
    assets = json.loads(full.read("author/runtime/catalog/assets.json"))["assets"]
    by_hash = {a["sha256"]: a for a in assets if a["pack"] != "nvidia-simready"}
    by_url = {a["source"]: a for a in assets if a["pack"] == "nvidia-simready"}
    counts = Counter()
    for lib, (code, count) in WORKBOOKS.items():
        src = sources[lib]
        book = lib + "/catalog.xls"
        require(src["file"] == book and src["prefix"] == code and src["count"] == count, "E_ART_BOOK")
        require(digest(full.read(prefix + book)) == src["sha256"], "E_ART_DIGEST")
        for number in range(1, count + 1):
            key = f"{code}-{number:04d}"
            row = items[key]
            require(row["source"] == lib and row["row"] == number + 1, "E_ART_POSITION " + key)
            require(all(row[k].startswith("https://") for k in ("sourceUrl", "downloadUrl")), "E_ART_LINK")
            asset = None
            if code == "CZ":
                asset = by_hash.pop(row["modelSha256"], None)
            elif code == "SR":
                asset = by_url.pop(row["sourceUrl"], None)
            status = "external-glb" if code in {"CZ", "RC", "NW"} else "convert"
            if "待核实" in row["license"]:
                status = "review"
                require(asset is None, "E_ART_PERMISSION " + key)
            info = row["builtIn"]
            if asset:
                status = "installed"
                require(asset["source"] == row["sourceUrl"] and
                        all(info[f] == asset[f] for f in ("id", "sha256", "bytes", "style")), "E_ART_ASSET " + key)
                if info["partStatus"] == "verified":
                    counts["calibrated"] += 1
                for part in info["parts"]:
                    counts["parts"] += 1
                    if part["actions"]:
                        require(info["partStatus"] == part["status"] == "verified"
                                and part["access"] == "drive", "E_ART_ACTION " + key)
                        counts["drivable"] += 1
            else:
                require(info is None, "E_ART_EXTERNAL " + key)
            require(row["status"] == status, "E_ART_STATUS " + key)
            counts[status] += 1
    require(not by_hash and not by_url, "E_ART_ORPHAN")
    require(counts == {"installed": 515, "convert": 3697, "external-glb": 3026, "review": 226,
                       "calibrated": 11, "parts": 37, "drivable": 32}, "E_ART_TOTALS")
    print("art", dict(counts))


def load(folder, target, trusted):
    report = json.loads((folder / "build.json").read_bytes())
    require(report["state"] == "engineering-candidate", "E_STATE")
    require(re.fullmatch(r"\d+\.\d+\.\d+-rc\.[1-9]\d*", report["version"]), "E_VERSION")
    inspect_zip(folder, report, trusted, target)


def inspect_zip(folder, report, trusted, target=None):
    """Shared content checks. The two callers enforce distinct admission policies."""
    if target is not None:
        require(not target.exists(), "E_EXISTS")
        require(not any((p / ".git").exists() for p in target.parents), "E_CHECKOUT")
    version = report["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+(-rc\.[1-9]\d*)?", version), "E_VERSION")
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
            elif name.startswith("art-resources/"):
                pass  # Exact set and content checked below before extraction.
            else:
                require(name in {"CONTENTS.sha256", "README.md", "AGENTS.md"}, "E_SCOPE " + name)
            if name != "CONTENTS.sha256":
                actual[name] = digest(content)
        manifest = full.read("CONTENTS.sha256")
        require(digest(manifest) == report["contents"], "E_MANIFEST")
        require(manifest == "".join(f"{h}  {p}\n" for p, h in sorted(actual.items())).encode(), "E_SUMS")
        check_art(full)
        if target is None:
            return actual
        target.mkdir(parents=True)
        full.extractall(target)
    for name, checksum in actual.items():
        require(digest((target / name).read_bytes()) == checksum, "E_FILE " + name)
    print(trusted, len(paths), len(author), target)
    return actual


if __name__ == "__main__":
    load(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3])
