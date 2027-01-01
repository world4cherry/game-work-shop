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


# Read only issuer-side expectations, never data from the ZIP as its own oracle.
HERE = Path(__file__).resolve().parent
EXPECTED = json.loads((HERE / "art-inventory.json").read_bytes())
CONTRACT = json.loads((HERE.parents[1] / "qa/workshop/plan.json").read_bytes())
WORKBOOKS = EXPECTED["sources"]


def check_glbs(full, items, sources):
    modes, budgets = Counter(), Counter()
    probes, conflicts = EXPECTED["reductions"], EXPECTED["conflicts"]
    runtime = full.read("author/runtime/tools/project-assets.mjs")
    approved = set(re.findall(rb"[a-f0-9]{64}", runtime))
    catalogue = digest(full.read("art-resources/catalog.json")).encode()
    reducer = full.read("author/runtime/tools/project-reducer.mjs")
    require(catalogue in runtime and catalogue not in reducer and b"project-reducer.mjs" in runtime,
            "E_PROJECT_CATALOG")
    require(set(probes) | set(conflicts) <= items.keys(), "E_MISSING_PROBE")
    model_dir = "author/runtime/catalog/"
    archived = json.loads(full.read(model_dir + "legacy.json"))["assets"]
    reserve = {a["sha256"]: a for a in archived}
    policy = EXPECTED["archive"]
    require(len(archived) == len(reserve) == policy["count"]
            and sum(a["bytes"] for a in archived) == policy["bytes"]
            and digest(("\n".join(sorted(a["id"] for a in archived)) + "\n").encode()) == policy["ids"],
            "E_LEGACY_SCOPE")
    promoted = json.loads(full.read(model_dir + "manifest.json"))["records"]
    require([r["code"] for r in promoted] == EXPECTED["promoted"], "E_PROMOTIONS")
    for entry in promoted:
        row = items[entry["code"]]
        model, source = entry["model"], entry["intake"]
        require(row["status"] == "installed" and row["builtIn"]["id"] == model["id"] and
                model["sha256"] == source["sha256"] == row["builtIn"]["sha256"] and
                model["source"] == row["sourceUrl"] and model["original"] == row["downloadUrl"] and
                source["route"] == "original" and source["license"] == model["license"] and
                source["workbook"] == sources[row["source"]]["sha256"], "E_PROMOTED_IDENTITY")
        prior = dict(row, status="external-glb", builtIn=None,
                     intake={k: v for k, v in source.items() if k != "workbook"})
        require(digest(json.dumps(prior, ensure_ascii=False, separators=(",", ":")).encode()).encode()
                in approved, "E_ORIGINAL_IDENTITY")
    for key, row in items.items():
        if row["status"] != "external-glb":
            require("intake" not in row, "E_INTAKE_SCOPE " + key)
            continue
        file, source = row["intake"], sources[row["source"]]
        rule = WORKBOOKS[row["source"]]
        route, admission = file["route"], rule.get("admission", "catalog")
        require(file["workbook"] == source["sha256"], "E_WORKBOOK " + key)
        modes[route] += 1
        if admission == "exact" and row.get("modelSha256") in reserve:
            model = reserve.pop(row["modelSha256"])
            require(file == {"workbook": source["sha256"], "route": "catalog-only"} and
                    model["bytes"] == row["sourceBytes"] and model["source"] == row["sourceUrl"] and
                    model["license"] == row["license"] and
                    model_dir + "objects/" + model["sha256"] + ".glb" not in full.namelist(),
                    "E_LEGACY_IDENTITY " + key)
            continue
        if admission == "catalog":
            require(route == "catalog-only" and set(file) == {"route", "workbook"}, "E_CATALOG_ONLY " + key)
            continue
        size, sha = file["bytes"], file["sha256"]
        require(type(size) == int and size > 0, "E_SIZE " + key)
        require(sha is None or re.fullmatch("[a-f0-9]{64}", sha), "E_MODEL_DIGEST " + key)
        budgets["large" if size > 12000000 else "missing" if sha is None else "fits"] += 1
        require(file["declaration"].endswith(rule["declaration"]), "E_DECLARATION " + key)
        if admission == "exact":
            require((size, sha) == (row["sourceBytes"], row["modelSha256"]) and sha
                    and route == ("source-changed" if key in conflicts else "exact-match"), "E_EXACT " + key)
            if key in conflicts:
                require([file["observed"]["bytes"], file["observed"]["sha256"]] == conflicts[key],
                        "E_SOURCE_CHANGED " + key)
        else:
            rev = source["upstream"].split("/")[-1]
            require(file["revision"] == rev and re.fullmatch("[a-f0-9]{40}", rev) and
                    row["downloadUrl"].startswith(source["upstream"].replace("/tree/", "/resolve/") + "/")
                    and row["downloadUrl"].endswith(".glb?download=true"), "E_UPSTREAM " + key)
            if admission == "hold":
                require(route == "license-review" and "license" not in file and
                        "/" + rule["directory"] + "/" in row["downloadUrl"], "E_HOLD " + key)
            else:
                expected = ("digest-review" if not sha else "original" if size <= 12000000 else
                            "optimize" if key in probes else "source-limit" if size > 67108864 else "needs-optimization")
                require(admission == "file" and route == expected, "E_FILE " + key)
        if admission in {"exact", "file"}:
            require(file["license"] == rule["license"] and file["author"] == rule["author"] and
                    row["license"] == rule["license"].replace("CC-BY-4.0", "CC BY 4.0"), "E_CREDIT " + key)
        if key in probes:
            out = file["reduced"]
            require([size, sha, out["bytes"], out["sha256"]] == probes[key] and
                    out["inputSha256"] == sha and out["recipe"] == "png-data-2048-v1", "E_RECIPE " + key)
        else:
            require("reduced" not in file, "E_UNREVIEWED " + key)
        # Only the workbook container is outside the per-object commitment.
        record = dict(row, intake={k: v for k, v in file.items() if k != "workbook"})
        fingerprint = digest(json.dumps(record, ensure_ascii=False, separators=(",", ":")).encode()).encode()
        eligible = route in {"original", "exact-match", "optimize"}
        require((fingerprint in approved) == eligible, "E_PROJECT_PROOF " + key)
        if eligible:
            require(file.get("reduced", file)["sha256"].encode() in approved, "E_PROJECT_OUTPUT " + key)
    require(not reserve, "E_UNMATCHED_ARCHIVE")
    require(modes == EXPECTED["modes"], "E_GLB_CLASS")
    require(budgets == EXPECTED["budgets"], "E_GLB_BUDGET")
    for key, size in EXPECTED["bytes"].items():
        require(items[key]["intake"]["bytes"] == size, "E_GLB_FILE_SIZE " + key)
    print("intake", dict(modes), dict(budgets))


def check_art(full):
    prefix = "art-resources/"
    allowed = {"README.md", "catalog.json"} | {s + "/catalog.xls" for s in WORKBOOKS}
    require({n[len(prefix):] for n in full.namelist() if n.startswith(prefix)} == allowed, "E_ART_SCOPE")
    index = json.loads(full.read(prefix + "catalog.json"))
    sources = {s["id"]: s for s in index["sources"]}
    source_bytes = (HERE.parent / "art-resources/sources.json").read_bytes()
    require(digest(source_bytes) == CONTRACT["sources"]["reference-library/art-resources/sources.json"]
            and index["sources"] == json.loads(source_bytes), "E_ART_SOURCES")
    scope = CONTRACT["inventory"]["art"]
    require(sources.keys() == WORKBOOKS.keys() and len(index["sources"]) == scope["sources"], "E_ART_LIBRARIES")
    items = {r["id"]: r for r in index["items"]}
    require(len(items) == len(index["items"]) == scope["items"], "E_ART_ITEMS")
    assets = json.loads(full.read("author/runtime/catalog/assets.json"))["assets"]
    page_packs = {rule["pack"] for rule in WORKBOOKS.values() if rule.get("match") == "page"}
    by_hash = {a["sha256"]: a for a in assets if a["pack"] not in page_packs}
    by_url = {a["source"]: a for a in assets if a["pack"] in page_packs}
    require(len(by_hash) + len(by_url) == len(assets), "E_ART_DUPLICATE")
    counts = Counter()
    for lib, rule in WORKBOOKS.items():
        code, count = rule["prefix"], sum(rule["statuses"].values())
        src, book, observed = sources[lib], lib + "/catalog.xls", Counter()
        require(src["file"] == book and src["prefix"] == code and src["count"] == count, "E_ART_BOOK")
        require(digest(full.read(prefix + book)) == src["sha256"], "E_ART_DIGEST")
        for number in range(1, count + 1):
            key = f"{code}-{number:04d}"
            row = items[key]
            require(row["source"] == lib and row["row"] == number + 1, "E_ART_POSITION " + key)
            require(all(row[k].startswith("https://") for k in ("sourceUrl", "downloadUrl")), "E_ART_LINK")
            asset = None
            if rule.get("match") == "digest":
                asset = by_hash.pop(row["modelSha256"], None)
            elif rule.get("match") == "page":
                asset = by_url.pop(row["sourceUrl"], None)
            status = "external-glb" if "GLB" in row["format"].split("、") else "convert"
            if row["license"] not in ("CC0-1.0", "CC BY 4.0", "Apache 2.0"):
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
            observed[status] += 1
        require(observed == rule["statuses"], "E_ART_DISTRIBUTION " + lib)
        counts.update(observed)
    require(not by_hash and not by_url, "E_ART_ORPHAN")
    totals = {k: v for k, v in scope.items() if k not in ("items", "sources")}
    require(counts == {**totals, **EXPECTED["mechanics"]}, "E_ART_TOTALS")
    check_glbs(full, items, sources)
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
