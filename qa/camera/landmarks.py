"""Measure static image landmarks in an already verified G10 engineering run.

    python -IB -X utf8 qa/camera/landmarks.py ABSOLUTE_G10_DIR

Write stdout JSON outside the input tree. No capture, image files or caches
are created. Requires Python 3.10+, NumPy and OpenCV with WebP decoding.
Run g10.mjs --audit separately for the complete capture and source audit.
"""

import hashlib
import json
import math
import os
from itertools import combinations
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, urlsplit

os.environ["OPENBLAS_NUM_THREADS"] = os.environ["OMP_NUM_THREADS"] = "1"
import cv2
import numpy as np

cv2.setNumThreads(1)
cv2.ocl.setUseOpenCL(False)

SIZES = [(390, 844), (1280, 720), (360, 800), (430, 932)]
CASES = [f"gallery@{i}-{v}" for i in (1, 2, 3) for v in ("legacy", "A", "B", "C")]
RADIUS = 8
LIMIT = 1.0
MIN_NCC, MIN_GAP = .97, .02
MIN_STD, MIN_SPAN, MIN_COLOR, MIN_EIGEN = 15, 80, .1, 10
SHIFTS = [(2, 0), (-2, 0), (0, 2), (0, -2), (1, 1)]
WINDOW_OFFSETS = [(1, 0), (-1, 0), (0, 1), (0, -1), *SHIFTS[:4], (-1, 1)]

# The same two front placements and physical crop size across every camera,
# size and revision. Center at half the displayed model height, derived from
# extent * catalog.size[1] / max(catalog.size). The rear row is intersected
# by the table collider in perspective. Never search candidates for a box.
HALF_WIDTH, HALF_HEIGHT = .24, .40
ROBOT = ("robot", 6, "cozy-kids-room-toys/toy-robot@1", .65)
MARKERS = {
    1: [
        ROBOT,
        ("crayons", 5, "cozy-kids-room-toys/crayon-set@1", .625),
    ],
    2: [
        ("teacup", 6, "cozy-kitchen-food/tea-cup@1", .30342384),
        ("milk", 5, "cozy-kitchen-food/milk-bottle@1", .625),
    ],
    3: [
        ROBOT,
        ("rocket", 5, "cozy-kids-room-toys/toy-rocket@1", .625),
    ],
}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def region(marker, art, matrix, size):
    name, index, asset, half_height = marker
    placement = art["placements"][index]
    require(placement["asset"] == asset and placement["pivot"] == "base", name)
    p = np.add(placement["position"], (0, half_height, 0))
    require("bind" not in placement, name + " must be static")

    # Projection ONLY seeds the reference crop. Candidate locations, peak
    # quality and displacement come from decoded pixels, never re-projection.
    w, h = size
    mat = np.array(matrix).reshape(4, 4).T
    x, y, z, depth = mat @ [*p, 1]
    require(depth > 0 and abs(z) < depth, "clipped " + name)
    scale = w * .5 * mat[0, 0] / depth
    cx = round((1 + x / depth) * w * .5 - .5)
    cy = round((1 - y / depth) * h * .5 - .5)
    dx, dy = round(HALF_WIDTH * scale), round(HALF_HEIGHT * scale)
    require(min(dx, dy) >= 4, "undersized " + name)
    return cx - dx, cy - dy, cx + dx + 1, cy + dy + 1


def texture(tile, name):
    b, g, r = tile.astype(np.int16).transpose(2, 0, 1)
    chroma = np.maximum(np.maximum(b, g), r) - np.minimum(np.minimum(b, g), r)
    color = (chroma > 28) | ((g < 140) & (r < 160) & (b < 150))
    y = cv2.cvtColor(tile, cv2.COLOR_BGR2GRAY).astype(np.float64)
    gx = (y[1:-1, 2:] - y[1:-1, :-2]) * .5
    gy = (y[2:, 1:-1] - y[:-2, 1:-1]) * .5
    grad = np.column_stack((gx.ravel(), gy.ravel()))
    tensor = grad.T @ grad
    strength = float(np.linalg.eigvalsh(tensor)[0] / len(grad))
    metrics = dict(std=float(y.std()), span=int(np.ptp(y)),
                   colorShare=float(color.mean()), minEigen=strength)
    require(metrics["std"] >= MIN_STD and metrics["span"] >= MIN_SPAN
            and metrics["colorShare"] >= MIN_COLOR and strength >= MIN_EIGEN,
            f"empty, unexpected or poorly localized {name}: {metrics}")
    return y, grad, tensor, metrics


def locate(image, box, name, template, shift=(0, 0)):
    # A translated read window is a synthetic shift: at logical (x,y) read
    # image[y-shiftY,x-shiftX]. No retouching, interpolation or file mutation.
    x0, y0, x1, y1 = box
    sx, sy = shift
    l, t = x0 - RADIUS - sx, y0 - RADIUS - sy
    r, b = x1 + RADIUS - sx, y1 + RADIUS - sy
    require(0 <= l < r <= image.shape[1] and 0 <= t < b <= image.shape[0],
            f"clipped search {name} {box}")
    window = image[t:b, l:r]
    ref, grad, tensor, _ = template
    scores = cv2.matchTemplate(cv2.cvtColor(window, cv2.COLOR_BGR2GRAY),
                               ref.astype(np.uint8), cv2.TM_CCOEFF_NORMED)
    require(np.isfinite(scores).all(), "nonfinite correlation")
    _, best, _, (u, v) = cv2.minMaxLoc(scores)
    gap = best - float(np.partition(scores.ravel(), -2)[-2])
    require(0 < u < 2 * RADIUS and 0 < v < 2 * RADIUS
            and best >= MIN_NCC and gap >= MIN_GAP,
            f"weak or ambiguous {name}: NCC={best}, peak gap={gap}, peak={(u,v)}")

    hit = window[v:v + ref.shape[0], u:u + ref.shape[1]]
    actual, _, _, metrics = texture(hit, name)
    # One Lucas-Kanade translation refinement using only the patch interior,
    # so a nearby collider line cannot pull its peak toward the overlay.
    error = (ref - actual)[1:-1, 1:-1].ravel()
    residual = np.linalg.solve(tensor, grad.T @ error)
    require(np.isfinite(residual).all() and max(abs(residual)) <= .5,
            "unresolved subpixel translation " + name)
    xy = [(x0 + x1) / 2 + u - RADIUS, (y0 + y1) / 2 + v - RADIUS]
    return dict(grid=xy, css=(xy + residual).tolist(), ncc=best, gap=gap, **metrics)


def distance(a, b):
    return max(math.dist(a[k], b[k]) for k in ("grid", "css"))


class PositionError(ValueError):
    """Identifiable landmarks, but pairwise displacement exceeds the limit."""


def check_marker(images, name, box):
    x0, y0, x1, y1 = box
    patch = images["view"][y0:y1, x0:x1]
    template = texture(patch, name)
    hits, controls = {}, {}
    for key, image in images.items():
        hit = hits[key] = locate(image, box, name, template)
        if key == "view":
            require(hit["grid"] == [(x0 + x1) / 2, (y0 + y1) / 2], "reference")
            continue
        controls[key] = []
        for shift in SHIFTS:
            shifted = locate(image, box, name, template, shift)
            measured = np.subtract(shifted["css"], hit["css"])
            require(np.allclose(measured, shift, atol=1e-8, rtol=0), "control not detected")
            # Use the same unshifted candidate as the control baseline. A real
            # one-pixel offset relative to the reference must still be allowed.
            delta = distance(hit, shifted)
            require(delta > LIMIT, f"accepted control {name} {key} {shift}")
            controls[key].append(delta)
    deltas = {a + "/" + b: distance(hits[a], hits[b]) for a, b in combinations(hits, 2)}
    if max(deltas.values()) > LIMIT:
        raise PositionError(f"over 1 CSS px: {name} {deltas}")
    return dict(name=name, referenceBox=box, hits=hits, pairwisePx=deltas,
                rejectedControlPx=controls)


def check_boundary(image, name, box):
    # Exercise the full decision using two offset views of real pixels. This
    # injection is separate from locate's simulated translation. Weak texture,
    # a failed crop or any error except the position threshold MUST propagate.
    h, w = image.shape[:2]
    inner = [v - 2 for v in box]
    accepted = []
    for sx, sy in WINDOW_OFFSETS:
        pair = dict(view=image[2:-2, 2:-2], layout=image[2-sy:h-2-sy, 2-sx:w-2-sx])
        try:
            result = check_marker(pair, name, inner)
        except PositionError:
            require(math.hypot(sx, sy) > LIMIT, "rejected boundary control")
            accepted.append(False)
        else:
            require(result["pairwisePx"]["view/layout"] == math.hypot(sx, sy) == LIMIT,
                    "accepted out-of-range control")
            accepted.append(True)
    return accepted


class Evidence:
    """Tie every file consumed here to the exact run and its payload inventory."""

    def __init__(self, root):
        require(root.is_absolute(), "absolute evidence path required")
        self.root = root.resolve(strict=True)
        summary = (self.root / "summary.json").read_bytes()
        self.summary_sha = sha(summary)
        self.summary = json.loads(summary)
        payload = (self.root / "payload.tsv").read_bytes()
        require(self.summary["status"] == "verified" and sha(payload) == self.summary["payload"],
                "incomplete run or stale payload inventory")
        self.files = {}
        for line in payload.decode().splitlines():
            digest, n, key = line.split("\t")
            require(key not in self.files, "duplicate payload entry " + key)
            self.files[key] = digest, int(n)
        self.binding = json.loads(self.read("binding.json"))
        require(self.binding == self.summary["binding"]
                and self.binding["scope"] == "local-engineering-g10", "binding")
        require(sorted(row["name"] for row in self.summary["results"]) == sorted(CASES),
                "all twelve trials required")

    def read(self, key, expected=None):
        path = self.root / key
        require(path.resolve(strict=True) == path and path.is_relative_to(self.root), key)
        data = path.read_bytes()
        digest, n = self.files[key]
        require(len(data) == n and sha(data) == digest and expected in (None, digest),
                "size or SHA-256 mismatch " + key)
        return data

    def trial(self, row):
        name = row["name"]
        key, variant = name.rsplit("-", 1)
        ident, version = key.split("@")
        revision = int(version)
        data_dir = f"data/levels/{ident}/{version}/"

        def load(path, expected=None):
            return json.loads(self.read(name + "/" + path, expected))

        audit = load("audit.json", row["audit"])
        views = load("views/visual-views.json", audit["manifest"])
        require(row["status"] == "verified" and audit["name"] == name
                and views["key"] == key and row["hash"] == views["hash"] == audit["hash"]
                and all(self.binding[k] == views[k] == audit[k] for k in ("kitHash", "players")),
                "trial identity " + name)
        level, art = load(data_dir + "level.json"), load(data_dir + "art.json")
        profile = dict(A="parallel@1", B="mild@1", C="natural@1", legacy=None)[variant]
        require(level["scene"].get("framing", {}).get("profile") == profile
                and level["id"] == ident and level["revision"] == revision
                and any(entry["revision"] == revision for entry in art["navigation"]),
                "camera trial " + name)
        requests = load("cover/requests.json")
        require([req["build"] for req in requests] == ["dist", "dist-test"]
                and all(not req["errors"] and parse_qs(urlsplit(req["url"]).query)
                        == {"id": [ident], "v": [version], "nav": ["1"]} for req in requests),
                "gallery layout " + name)
        for w, h in SIZES:
            size = f"{w}x{h}"
            viewport = dict(width=w, height=h)
            shot, = (s for s in views["views"] if s["view"] == "default"
                     and s["objectId"] is None and s["viewport"] == viewport)
            audit_size, = (s for s in audit["layouts"] if s["size"] == size)
            obs = load(f"cover/inspection-{size}.json")["observation"]
            matrix = shot["camera"]["matrix"]
            require(shot["tick"] == 0 and obs["raw"] == dict(id=ident, revision=revision)
                    and obs["seed"] == views["seed"] == level["seed"]
                    and obs["viewport"] == viewport and obs["projection"] == dict(
                        viewport, left=0, top=0, matrix=matrix), "unknown viewport or camera " + size)
            if profile:
                require(views["collection"] is False and obs["viewReady"] and obs["framing"]["pixelRatio"] == 1
                        and obs["framing"]["profile"] == profile, "framing " + size)

            images, records = {}, {}

            def decode(label, path, digest):
                key = name + "/" + path
                raw = self.read(key, digest)
                webp = label == "webp"
                valid = (raw[:4] == b"RIFF" and raw[8:12] == b"WEBP") if webp else (
                    raw[:8] == b"\x89PNG\r\n\x1a\n")
                require(valid, "unexpected image format " + key)
                image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_UNCHANGED)
                require(image is not None and image.shape == (h, w, 3) and image.dtype == np.uint8,
                        "invalid or non-opaque image " + key)
                images[label] = image
                records[label] = dict(path=key, bytes=len(raw), sha256=digest)

            require(re.fullmatch(r"view-[1-9]\d*\.png", shot["image"]["file"])
                    and shot["overlay"]["file"] == shot["image"]["file"][:-4] + "-overlay.png",
                    "view names " + name)
            for label, kind in (("view", "image"), ("viewOverlay", "overlay")):
                decode(label, "views/" + shot[kind]["file"], shot[kind]["sha256"])
            decode("layout", f"cover/layout-{size}.png", audit_size["layout"])
            decode("layoutOverlay", f"cover/overlay-{size}.png", audit_size["overlay"])
            if (w, h) == SIZES[0]:
                decode("webp", "cover/release.webp", audit["cover"])
                self.read(name + "/" + data_dir + "preview.webp", audit["cover"])
            for clean in ("view", "layout"):
                require(not np.array_equal(images[clean], images[clean + "Overlay"]),
                        "missing overlay " + name + " " + size)

            marks = []
            for spec in MARKERS[revision]:
                box = region(spec, art, matrix, (w, h))
                try:
                    mark = check_marker(images, spec[0], box)
                    mark["windowAccepted"] = check_boundary(images["view"], spec[0], box)
                    marks.append(mark)
                except ValueError as exc:
                    raise ValueError(f"{name} {size} {spec[0]}: {exc}") from exc
            yield dict(trial=name, size=size, profile=profile, levelHash=row["hash"],
                       viewTick=shot["tick"], inspectionTick=obs["tick"],
                       images=records, markers=marks)


def main(root):
    ev = Evidence(root)
    groups = [g for row in ev.summary["results"] for g in ev.trial(row)]
    marks = [m for g in groups for m in g["markers"]]
    hits = [hit for m in marks for hit in m["hits"].values()]
    pairs = [d for m in marks for d in m["pairwisePx"].values()]
    controls = [ctrl for m in marks for ctrl in m["rejectedControlPx"].values()]
    windows = [passed for m in marks for passed in m["windowAccepted"]]
    counts = dict(groups=len(groups), images=sum(len(g["images"]) for g in groups),
                  covers=sum("webp" in g["images"] for g in groups), markers=len(marks),
                  layout=sum("layout" in m["hits"] for m in marks),
                  overlayEach=sum("viewOverlay" in m["hits"] for m in marks),
                  webp=sum("webp" in m["hits"] for m in marks),
                  pairwise=len(pairs), rejectedTwoPx=4 * len(controls), rejectedDiagonal=len(controls),
                  windowAcceptedOnePx=windows.count(True), windowRejected=windows.count(False))
    require(counts == dict(groups=48, images=204, covers=12, markers=96, layout=96,
                           overlayEach=96, webp=24, pairwise=672, rejectedTwoPx=1248,
                           rejectedDiagonal=312, windowAcceptedOnePx=384, windowRejected=480),
            f"unexpected coverage {counts}")
    return dict(
        status="verified", scope="CA13 static image landmarks in local G10 gallery captures",
        scriptSha256=sha(Path(__file__).read_bytes()), summarySha256=ev.summary_sha,
        payloadSha256=ev.summary["payload"], binding=ev.binding,
        versions=dict(python=sys.version.split()[0], numpy=np.__version__, opencv=cv2.__version__),
        counts=counts, maxPairwisePx=max(pairs),
        minMeasured={k: min(hit[k] for hit in hits) for k in
                     ("ncc", "gap", "std", "span", "minEigen", "colorShare")},
        minimum=dict(ncc=MIN_NCC, gap=MIN_GAP, std=MIN_STD, span=MIN_SPAN,
                     minEigen=MIN_EIGEN, colorShare=MIN_COLOR),
        searchRadiusPx=RADIUS, limitPx=LIMIT, controlShifts=SHIFTS, windowOffsets=WINDOW_OFFSETS,
        method=[
            "Reference is each default scene PNG. Only the crop seed uses the recorded matrix.",
            "A box is [left,top,right,bottom) on the decoded CSS pixel grid. Points are patch centers.",
            "Luma ZNCC, unique local peak vs all runners-up, then one Lucas-Kanade refinement.",
            "Check every pair using the larger of integer and refined Euclidean distances, before rounding.",
            "Re-localize each non-reference image at translated read coordinates. Control distances are against that same image's unshifted hit, in controlShifts order.",
            "Separately test the full decision on offset windows of each default PNG. windowAccepted follows windowOffsets.",
        ],
        limits=[
            "Two static decorations per revision, shared across all cameras and sizes. Local uniqueness only.",
            "Moving objects and orbit shots are outside this landmark comparison.",
            "Release ticks are unknown. View and inspection ticks describe their respective diagnostics only.",
            "WebP tested only at 390x844. No other layouts, live input, reopen, ZIP, device or approval claim.",
        ], groups=groups)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    print(json.dumps(main(Path(sys.argv[1])), ensure_ascii=True, allow_nan=False, indent=2))
