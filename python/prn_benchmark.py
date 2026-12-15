"""Benchmark against the Parking Reform Network (PRN) parking lot map.

PRN's published share for a city is
    parking area inside PRN's central-city boundary / (0.75 x boundary area)
where parking = surface lots + above-ground garages (underground excluded) and the
0.75 removes an assumed 25% for streets and sidewalks. Recomputing that ratio from
PRN's own lot polygons matches every published figure for our 49 shared cities
to within 0.5 points, so this script applies the same rule to OUR data:

    OSM amenity=parking (not parking=underground) + reviewer-confirmed AI lots,
    clipped to PRN's boundary, divided by 0.75 x boundary area.

Inputs : raw/prn/*, raw/dpf_boundaries*.json, raw/dpf_osm_<city>.json, raw/ai_confirmed.json
Output : docs/data/benchmark.json
Needs  : shapely, pyproj (pip install shapely pyproj)
"""
import json
import re
from pathlib import Path
from statistics import mean

import pyproj
from shapely import force_2d, make_valid
from shapely.geometry import Polygon, box, shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"
ROAD_SHARE = 0.25


def area_m2(g):
    g = force_2d(g)
    c = g.centroid
    aea = pyproj.CRS(proj="aea", lat_1=c.y - 1, lat_2=c.y + 1, lat_0=c.y, lon_0=c.x)
    return transform(pyproj.Transformer.from_crs(4326, aea, always_xy=True).transform, g).area


def decode(s):
    v = list(map(int, s.split()))
    x, y = v[0], v[1]
    pts = [(x / 1e5, y / 1e5)]
    for k in range(2, len(v), 2):
        x += v[k]
        y += v[k + 1]
        pts.append((x / 1e5, y / 1e5))
    return pts


def norm(n):
    return re.sub(r"[^a-z]", "", n.lower())


def ranks(vals):
    order = sorted(range(len(vals)), key=lambda i: -vals[i])
    r = [0] * len(vals)
    for k, i in enumerate(order):
        r[i] = k + 1
    return r


def spearman(a, b):
    ra, rb, n = ranks(a), ranks(b), len(a)
    return 1 - 6 * sum((x - y) ** 2 for x, y in zip(ra, rb)) / (n * (n * n - 1))


def main():
    stats = json.loads((RAW / "prn/city-stats.json").read_text())
    allstats = json.loads((RAW / "prn/city-stats-all.json").read_text())
    bounds = {f["properties"]["id"]: make_valid(force_2d(shape(f["geometry"])))
              for f in json.loads((RAW / "prn/city-boundaries.geojson").read_text())["features"]}
    prn_id = {norm(v["name"].split(",")[0]): k for k, v in stats.items()}
    ours = {}
    for f in ("dpf_boundaries.json", "dpf_boundaries_2.json", "dpf_boundaries_3.json"):
        d = json.loads((RAW / f).read_text())
        x = d["cities"] if "cities" in d else d
        for b in (x if isinstance(x, list) else x.values()):
            ours[b["city"]] = b
    ai = json.loads((RAW / "ai_confirmed.json").read_text())
    index = json.loads((ROOT / "docs/data/index.json").read_text())
    cities = index["cities"] if isinstance(index, dict) else index
    pct = lambda v: float(v["percentage"].rstrip("%"))
    national = sorted(allstats.values(), key=lambda v: -pct(v))

    rows = []
    for c in cities:
        pid = prn_id.get(norm(c["name"]))
        if not pid:
            continue
        cid, b = c["id"], ours[c["id"]]
        lat0, lon0, kx, ky, C = b["lat0"], b["lon0"], b["kx"], b["ky"], b["cell"]
        # area our OSM download covered (boundary cells dilated 2 cells, in 3x3 tiles)
        dil = {(i + a, j + e) for i, j in b["cells"] for a in range(-2, 3) for e in range(-2, 3)}
        cov = unary_union([box(lon0 + ti * 3 * C / kx, lat0 + tj * 3 * C / ky, lon0 + (ti + 1) * 3 * C / kx, lat0 + (tj + 1) * 3 * C / ky)
                           for ti, tj in {(i // 3, j // 3) for i, j in dil}])
        polys = []
        for lot in json.loads((RAW / f"dpf_osm_{cid}.json").read_text())["lots"]:
            if lot["tags"].get("parking") == "underground":
                continue
            try:
                outer = [Polygon(decode(s)) for s in lot["outer"]]
                g = Polygon(decode(lot["outer"][0]), [decode(s) for s in lot.get("inner", [])]) if len(outer) == 1 else unary_union(outer)
                polys.append(make_valid(g))
            except Exception:
                continue
        polys += [make_valid(Polygon(a["poly"])) for a in ai if a["city"] == cid]
        pb = bounds[pid]
        ab = area_m2(pb)
        share = area_m2(unary_union(polys).intersection(pb)) / (ab * (1 - ROAD_SHARE))
        rows.append({"id": cid, "name": c["name"], "prnId": pid,
                     "prnPublished": pct(stats[pid]) / 100, "prnMethodOurData": round(share, 4),
                     "siteShare": c["stats"]["share"], "prnBoundarySqMi": round(ab / 2589988.11, 2),
                     "coverage": round(area_m2(pb.intersection(cov)) / ab, 3),
                     "prnNationalRank": 1 + sum(pct(v) > pct(stats[pid]) for v in national)})  # ties share a rank
    p = [r["prnPublished"] for r in rows]
    for key, rk in (("prnPublished", "rankPrn"), ("prnMethodOurData", "rankPrnMethod"), ("siteShare", "rankSite")):
        for r, k in zip(rows, ranks([r[key] for r in rows])):
            r[rk] = k
    summary = {}
    for key in ("prnMethodOurData", "siteShare"):
        v = [r[key] for r in rows]
        summary[key] = {"spearman": round(spearman(p, v), 2),
                        "meanDiffPts": round(mean((a - b) * 100 for a, b in zip(v, p)), 1),
                        "meanAbsDiffPts": round(mean(abs(a - b) * 100 for a, b in zip(v, p)), 1)}
    out = {"source": "Parking Reform Network parking-lot-map (MIT), commit 39749fd, 2026-12-01",
           "rule": "parking (surface + above-ground garages) inside PRN central-city boundary / (0.75 x boundary area)",
           "nationalCount": len(national), "cities": rows, "summary": summary}
    (ROOT / "docs/data/benchmark.json").write_text(json.dumps(out, separators=(",", ":")))
    print(json.dumps(summary, indent=1))
    for r in sorted(rows, key=lambda r: r["rankPrn"])[:8]:
        print(r["rankPrn"], r["name"], r["prnPublished"], r["prnMethodOurData"], r["rankPrnMethod"])


if __name__ == "__main__":
    main()
