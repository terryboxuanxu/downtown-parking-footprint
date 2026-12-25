"""Transit and planning analysis for Downtown Parking Footprint.

Questions (descriptive, n = 50 downtowns):
  T1  How much downtown surface parking lies within a 5-minute (400 m) or 10-minute (800 m)
      walk of a rail transit station (metro, light rail, commuter rail, people mover)?
  T2  Which stations inside these downtowns are surrounded by the most surface parking?
  P1  What do the cities' parking rules say (Parking Reform Network reform map), and does the
      parking share differ between cities that removed minimums citywide and those that did not?
  P2  Which downtown characteristics move with parking share (rank correlations)?
  S1  How stable are the city ranks if the downtown boundary moves one 250 m cell in or out,
      or is replaced by PRN's zoning-based "central city" boundary?
  Q2  How many lots survive each step of the redevelopment screen (funnel)?

Inputs : raw/dpf_boundaries*.json, raw/dpf_cores.json, raw/dpf_osm_<city>.json (same as build_data.py),
         raw/osm_rail_stations.json (OpenStreetMap stations, see tools/rail_stations.mjs),
         raw/prn/* (Parking Reform Network, MIT), docs/data/index.json and docs/data/cities/*.json
Outputs: docs/data/transit.json, docs/data/planning.json
Needs  : shapely >= 2 (pip install shapely)

Distances are straight-line ("as the crow flies") in the local equirectangular projection that
build_data.py uses for areas, so acres here match the site's figures. Overlapping lot polygons are
unioned before measuring, so no ground is counted twice.
"""
import json
import math
import random
import statistics
import sys
from pathlib import Path

from shapely import make_valid
from shapely.geometry import Point, Polygon, box, shape
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_data as bd  # noqa: E402  (shared projection, lot classification, encoding)

RAW, OUT = bd.RAW, bd.OUT
M2_PER_ACRE, MILE = bd.M2_PER_ACRE, bd.MILE
WALK5, WALK10 = 400.0, 800.0       # metres: about 1/4 and 1/2 mile, a 5- and 10-minute walk
CIRCLE_ACRES = math.pi * WALK5 ** 2 / M2_PER_ACRE
KINDS = {"M": "metro", "L": "light rail", "C": "commuter rail", "P": "people mover", "S": "streetcar", "I": "intercity rail"}
RAPID = set("MLCP")                # main definition of "rail transit"; streetcar reported separately
SEED = 6950
# Mapped in OSM but without regular service: Cleveland's Waterfront Line runs only on Browns game days
# (GCRTA rider alerts, 2023-2026), so its stations are left out of the walk-zone figures.
NO_REGULAR_SERVICE = {("cleveland", n) for n in ("Flats East Bank", "Settlers Landing", "South Harbor",
                                                   "East 9th–North Coast", "West 3rd", "Amtrak")}


# ---------------------------------------------------------------- inputs
def load_boundaries():
    bounds = json.loads((RAW / "dpf_boundaries.json").read_text())["cities"]
    for extra in sorted(RAW.glob("dpf_boundaries_*.json")):
        for k, v in json.loads(extra.read_text()).items():
            v.pop("core", None)
            bounds[k] = v
    return bounds


def cells_polygon(cells, c):
    return unary_union([box(i * c, j * c, (i + 1) * c, (j + 1) * c) for i, j in cells])


def surface_lots(osm, proj):
    """Surface lots exactly as build_data.py classifies them, as shapely polygons in metres."""
    out = []
    for L in osm["lots"]:
        kind = L["tags"].get("parking") or "surface"
        if kind in bd.STRUCTURED or kind in bd.NOT_SURFACE:
            continue
        outer = [[proj.xy(*p) for p in bd.decode(r)] for r in L["outer"]]
        inner = [[proj.xy(*p) for p in bd.decode(r)] for r in L.get("inner", [])]
        outer = [r for r in outer if len(r) >= 3]
        if not outer:
            continue
        g = unary_union([make_valid(Polygon(r)) for r in outer])
        holes = [make_valid(Polygon(r)) for r in inner if len(r) >= 3]
        if holes:
            g = g.difference(unary_union(holes))
        if not g.is_empty:
            out.append({"id": L["id"], "geom": g})
    return out


def load_stations(bounds):
    """OSM stations, already classified and merged (tools/rail_stations.mjs). Returns {city: [station]}."""
    raw = json.loads((RAW / "osm_rail_stations.json").read_text())
    out = {}
    for cid, name, lat, lon, kinds, network in raw["stations"]:
        if cid not in bounds or (cid, name) in NO_REGULAR_SERVICE:
            continue
        proj = bd.Proj(bounds[cid])
        x, y = proj.xy(lon, lat)
        kind = "rapid" if set(kinds) & RAPID else ("streetcar" if "S" in kinds else "intercity")
        out.setdefault(cid, []).append({"name": name, "lat": lat, "lon": lon, "x": x, "y": y, "kind": kind,
                                        "modes": [KINDS[k] for k in kinds if k != "I"] or ["intercity rail"],
                                        "network": network, "pt": Point(x, y)})
    return out, raw.get("fetched")


# ---------------------------------------------------------------- helpers
def acres(g):
    return g.area / M2_PER_ACRE


def rank(v):
    order = sorted(range(len(v)), key=lambda i: v[i])
    r = [0.0] * len(v)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and v[order[j + 1]] == v[order[i]]:
            j += 1
        for k in range(i, j + 1):
            r[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return r


def spearman(a, b):
    ra, rb = rank(a), rank(b)
    ma, mb = statistics.mean(ra), statistics.mean(rb)
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = math.sqrt(sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb))
    return num / den if den else float("nan")


def boot_ci(a, b, n=2000):
    rnd = random.Random(SEED)
    idx = list(range(len(a)))
    vals = []
    for _ in range(n):
        s = [rnd.choice(idx) for _ in idx]
        v = spearman([a[i] for i in s], [b[i] for i in s])
        if not math.isnan(v):
            vals.append(v)
    vals.sort()
    return vals[int(0.025 * len(vals))], vals[int(0.975 * len(vals)) - 1]


def perm_test_median(x, y, n=10000):
    """Two-sided permutation test for a difference in medians."""
    rnd = random.Random(SEED)
    obs = abs(statistics.median(x) - statistics.median(y))
    pool, k, hits = x + y, len(x), 0
    for _ in range(n):
        rnd.shuffle(pool)
        if abs(statistics.median(pool[:k]) - statistics.median(pool[k:])) >= obs - 1e-12:
            hits += 1
    return (hits + 1) / (n + 1)


def ranks_desc(d):
    order = sorted(d, key=lambda k: -d[k])
    return {k: i + 1 for i, k in enumerate(order)}


def encode_geom(g, proj, tol=6.0):
    """Union polygon (metres) -> list of encoded lon/lat exterior rings, as the site's city files use."""
    g = g.simplify(tol)
    polys = [g] if g.geom_type == "Polygon" else list(getattr(g, "geoms", []))
    rings = []
    for p in polys:
        if p.is_empty or p.area < 100:
            continue
        rings.append(bd.encode([proj.ll(x, y) for x, y in list(p.exterior.coords)[:-1]]))
    return rings


def policy_summary(rec):
    def adopted(kind, scopes):
        return [e for e in rec.get(kind, []) if e.get("status") == "adopted" and set(e.get("scope") or []) & scopes]
    dt = {"citywide", "city center / business district"}
    rm_dt, rm_city = adopted("rm_min", dt), adopted("rm_min", {"citywide"})
    rd_dt = adopted("reduce_min", dt)
    mx = adopted("add_max", {"citywide", "city center / business district", "transit-oriented", "main street / special"})
    years = lambda es: sorted(int(e["date"][:4]) for e in es if e.get("date"))
    tod = adopted("rm_min", {"transit-oriented"})
    return {
        # "near transit": PRN lists a removal for transit-oriented areas only; a downtown is usually, not certainly, inside one
        "downtownMinimums": "removed" if rm_dt else ("removed near transit" if tod else ("reduced" if rd_dt else "required")),
        "downtownRemovalYear": (years(rm_dt) or [None])[0],
        "citywideRemoval": bool(rm_city),
        "citywideRemovalYear": (years(rm_city) or [None])[0],
        "todRemoval": bool(tod),
        "maximums": sorted({s for e in mx for s in e.get("scope") or []}),
    }


def walk_metrics(pts, dt, lots_in, park_acres, r):
    if not pts:
        return {"parkingAcres": 0.0, "shareOfDowntownParking": 0.0, "landAcres": 0.0, "parkingShareOfLand": None}, None
    walk = unary_union([p.buffer(r, 32) for p in pts])
    w_dt = walk.intersection(dt)
    pa, wa = acres(lots_in.intersection(w_dt)), acres(w_dt)
    return {"parkingAcres": round(pa, 1), "shareOfDowntownParking": round(pa / park_acres, 4) if park_acres else 0.0,
            "landAcres": round(wa, 1), "parkingShareOfLand": round(pa / wa, 4) if wa else None}, walk


def shape_ll(geom, proj):
    """GeoJSON geometry in lon/lat -> shapely geometry in the city's local metres."""
    import numpy as np
    import shapely
    return shapely.transform(shapely.force_2d(shape(geom)),
                             lambda c: np.column_stack(((c[:, 0] - proj.lon0) * proj.kx, (c[:, 1] - proj.lat0) * proj.ky)))


# ---------------------------------------------------------------- main
def main():
    bounds = load_boundaries()
    stations, fetched = load_stations(bounds)
    index = {c["id"]: c for c in json.loads((OUT / "index.json").read_text())["cities"]}
    reforms = json.loads((RAW / "prn" / "reforms.json").read_text())["cities"]
    bench = {c["id"]: c for c in json.loads((OUT / "benchmark.json").read_text())["cities"]}
    prn_geo = {f["properties"]["id"]: f["geometry"] for f in json.loads((RAW / "prn" / "city-boundaries.geojson").read_text())["features"]}

    transit, top, planning, drivers = {}, [], {}, {}
    var_share = {"site": {}, "eroded": {}, "dilated": {}, "prnBoundary": {}}
    tot = {"park": 0.0, "w5": 0.0, "w10": 0.0, "w5s": 0.0}
    funnel = [0, 0, 0, 0, 0]
    for cid in sorted(index):
        b, osm = bounds[cid], json.loads((RAW / f"dpf_osm_{cid}.json").read_text())
        proj, c = bd.Proj(b), b["cell"]
        cells = {tuple(x) for x in b["cells"]}
        dt = cells_polygon(cells, c)
        lots = surface_lots(osm, proj)
        lot_union = unary_union([l["geom"] for l in lots])
        lots_in = lot_union.intersection(dt)
        park_acres = acres(lots_in)

        # ---- T1: parking within walking distance of stations (main: rapid; secondary: + streetcar)
        st = stations.get(cid, [])
        near = [s for s in st if s["kind"] != "intercity" and dt.distance(s["pt"]) <= WALK10]
        rapid = [s for s in near if s["kind"] == "rapid"]
        w5, walk5 = walk_metrics([s["pt"] for s in rapid], dt, lots_in, park_acres, WALK5)
        w10, walk10 = walk_metrics([s["pt"] for s in rapid], dt, lots_in, park_acres, WALK10)
        w5s, _ = walk_metrics([s["pt"] for s in near], dt, lots_in, park_acres, WALK5)
        inside = [s for s in rapid if dt.contains(s["pt"])]
        rec = {"parkingAcres": round(park_acres, 1), "rapidInside": len(inside), "rapidNear": len(rapid),
               "streetcarInside": sum(1 for s in near if s["kind"] == "streetcar" and dt.contains(s["pt"])),
               "modes": sorted({m for s in inside for m in s["modes"]}),
               "w5": w5, "w10": w10, "w5WithStreetcar": w5s,
               "walk400": encode_geom(walk5, proj) if walk5 is not None else [],
               "walk800": encode_geom(walk10, proj) if walk10 is not None else [],
               "excludedIntercity": sorted({s["name"] for s in st if s["kind"] == "intercity" and dt.distance(s["pt"]) <= WALK10})}
        tot["park"] += park_acres
        tot["w5"] += w5["parkingAcres"]
        tot["w10"] += w10["parkingAcres"]
        tot["w5s"] += w5s["parkingAcres"]

        # ---- T2: station areas (all mapped surface lots within 400 m, also beyond the downtown edge)
        slist = []
        for s in near:
            circ = s["pt"].buffer(WALK5, 64)
            hit = [l for l in lots if l["geom"].intersects(circ)]
            a = acres(unary_union([l["geom"] for l in hit]).intersection(circ)) if hit else 0.0
            rowd = {"name": s["name"] or "Unnamed station", "modes": s["modes"], "kind": s["kind"], "network": s["network"],
                    "lon": round(s["lon"], 5), "lat": round(s["lat"], 5), "inside": dt.contains(s["pt"]),
                    "parkingAcres400": round(a, 2), "parkingShare400": round(a / CIRCLE_ACRES, 4),
                    "lots400": len(hit), "lotsOver1Acre": sum(1 for l in hit if acres(l["geom"]) >= 1.0)}
            slist.append(rowd)
            if s["kind"] == "rapid" and rowd["inside"]:
                top.append({"city": cid, "cityName": index[cid]["name"], **{k: v for k, v in rowd.items() if k not in ("kind", "inside")}})
        slist.sort(key=lambda s: (s["kind"] != "rapid", -s["parkingAcres400"]))
        rec["stations"] = slist
        transit[cid] = rec

        # ---- S1: boundary sensitivity
        def share_of(poly):
            return lot_union.intersection(poly).area / poly.area
        nb = lambda i, j: ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1))
        eroded = {q for q in cells if all(n in cells for n in nb(*q))}
        dilated = cells | {n for q in cells for n in nb(*q)}
        var_share["site"][cid] = index[cid]["stats"]["share"]
        if eroded:
            var_share["eroded"][cid] = share_of(cells_polygon(eroded, c))
        var_share["dilated"][cid] = share_of(cells_polygon(dilated, c))
        pid = bench.get(cid, {}).get("prnId")
        if pid in prn_geo:
            var_share["prnBoundary"][cid] = share_of(make_valid(shape_ll(prn_geo[pid], proj)))

        # ---- P1 / P2 inputs
        pol = policy_summary(reforms[cid])
        stops_in = sum(1 for la, lo, _ in osm["stops"] if dt.contains(Point(*proj.xy(lo / 1e5, la / 1e5))))
        sqmi = dt.area / MILE ** 2
        drivers[cid] = {
            "share": index[cid]["stats"]["share"],
            "jobsPerAcre": b["jobs"] / acres(dt) if b.get("jobs") else None,
            "railStationsPerSqMi": len(inside) / sqmi,
            "transitStopsPerSqMi": stops_in / sqmi,
            "downtownSqMi": sqmi,
            "cityPopulation": reforms[cid].get("pop"),
            "citywideRemoval": pol["citywideRemoval"],
        }
        planning[cid] = {"policy": pol}

        # ---- Q2 funnel (site data, default thresholds, same order as the map's checks)
        d = json.loads((OUT / "cities" / f"{cid}.json").read_text())
        med = d["stats"]["medianBldgCoverage"]
        for L in d["lots"]:
            funnel[0] += 1
            if L["acres"] >= bd.MIN_ACRES:
                funnel[1] += 1
                if L["coreMi"] <= 0.5:
                    funnel[2] += 1
                    if L.get("transitMi") is not None and L["transitMi"] <= 0.25:
                        funnel[3] += 1
                        if L["bldgCoverage"] > med:
                            funnel[4] += 1
        print(f"{cid:14s} rapid in={len(inside):3d} near={len(rapid):3d}  400m={w5['parkingAcres']:6.1f} ac "
              f"({w5['shareOfDowntownParking'] * 100:4.0f}%)  800m={w10['shareOfDowntownParking'] * 100:4.0f}%  "
              f"+streetcar={w5s['shareOfDowntownParking'] * 100:4.0f}%  policy={pol['downtownMinimums']}")

    # ---- S1 summary: ranks under each boundary, and their agreement with the site's ranking
    rk = {v: ranks_desc(dd) for v, dd in var_share.items()}
    for cid in planning:
        rs = [rk[v][cid] for v in rk if cid in rk[v]]
        planning[cid]["sensitivity"] = {v: {"share": round(var_share[v][cid], 4), "rank": rk[v][cid]} for v in rk if cid in var_share[v]}
        planning[cid]["sensitivity"]["rankRange"] = [min(rs), max(rs)]
    sens = {}
    for v in ("eroded", "dilated", "prnBoundary"):
        ks = [k for k in var_share[v] if k in var_share["site"]]
        shifts = sorted(abs(rk[v][k] - rk["site"][k]) for k in ks if k in rk[v])
        sens[v] = {"n": len(ks), "spearman": round(spearman([var_share["site"][k] for k in ks], [var_share[v][k] for k in ks]), 3),
                   "medianRankShift": statistics.median(shifts), "maxRankShift": max(shifts)}

    # ---- P1 summary
    yes = [drivers[k]["share"] for k in drivers if drivers[k]["citywideRemoval"]]
    no = [drivers[k]["share"] for k in drivers if not drivers[k]["citywideRemoval"]]
    pols = [p["policy"] for p in planning.values()]
    pol_summary = {
        "downtownRemoved": sum(p["downtownMinimums"] == "removed" for p in pols),
        "downtownNearTransit": sum(p["downtownMinimums"] == "removed near transit" for p in pols),
        "downtownReduced": sum(p["downtownMinimums"] == "reduced" for p in pols),
        "downtownRequired": sum(p["downtownMinimums"] == "required" for p in pols),
        "citywide": sum(p["citywideRemoval"] for p in pols),
        "citywideSince2017": sum(1 for p in pols if p["citywideRemoval"] and (p["citywideRemovalYear"] or 0) >= 2017),
        "withMaximums": sum(1 for p in pols if p["maximums"]),
        "shareCitywide": {"n": len(yes), "median": round(statistics.median(yes), 4)},
        "shareOthers": {"n": len(no), "median": round(statistics.median(no), 4)},
        "permutationP": round(perm_test_median(yes, no), 3),
    }

    # ---- P2: rank correlations with bootstrap 95% intervals
    corr = {}
    for var in ("jobsPerAcre", "railStationsPerSqMi", "transitStopsPerSqMi", "downtownSqMi", "cityPopulation"):
        ks = [k for k in drivers if drivers[k][var] is not None]
        a, x = [drivers[k]["share"] for k in ks], [drivers[k][var] for k in ks]
        lo, hi = boot_ci(a, x)
        corr[var] = {"n": len(ks), "rho": round(spearman(a, x), 3), "ci95": [round(lo, 3), round(hi, 3)]}

    top.sort(key=lambda s: -s["parkingAcres400"])
    n_rail = sum(1 for t in transit.values() if t["rapidNear"])
    summary = {
        "parkingAcres": round(tot["park"], 1),
        "w5ParkingAcres": round(tot["w5"], 1), "w5Share": round(tot["w5"] / tot["park"], 4),
        "w10ParkingAcres": round(tot["w10"], 1), "w10Share": round(tot["w10"] / tot["park"], 4),
        "w5WithStreetcarShare": round(tot["w5s"] / tot["park"], 4),
        "citiesWithRail": n_rail, "citiesWithoutRail": len(transit) - n_rail,
        "rapidStationsInside": sum(t["rapidInside"] for t in transit.values()),
        "radiiMetres": [WALK5, WALK10],
        "stations": "OpenStreetMap stations (metro, light rail, commuter rail, people mover) fetched " + str(fetched) +
                    "; streetcar stops reported separately; Amtrak-only stations excluded; same-name stations within 350 m merged",
    }
    (OUT / "transit.json").write_text(json.dumps({"summary": summary, "cities": transit, "topStations": top[:30]},
                                                 separators=(",", ":")), encoding="utf-8")
    assert funnel[4] == sum(c["stats"]["candidates"]["4"] for c in index.values()), funnel
    (OUT / "planning.json").write_text(json.dumps({
        "policySummary": pol_summary, "sensitivitySummary": sens, "correlations": corr,
        "funnel": {"steps": ["All mapped surface lots", "At least 1.5 acres", "Within 0.5 mile of the downtown core",
                             "Within 0.25 mile of a transit stop", "Denser surroundings than the downtown median"], "counts": funnel},
        "drivers": {k: {kk: (round(vv, 4) if isinstance(vv, float) else vv) for kk, vv in v.items()} for k, v in drivers.items()},
        "cities": planning,
        "sources": {"policy": "Parking Reform Network, Parking Reform Map (MIT license), reforms adopted as of 2026-12-20",
                    "prnBoundary": "Parking Reform Network parking lot map boundaries (MIT license), 2026-12-01"},
    }, separators=(",", ":")), encoding="utf-8")
    print(json.dumps(summary, indent=1))
    print("policy", json.dumps(pol_summary))
    print("sensitivity", json.dumps(sens))
    print("correlations", json.dumps(corr))
    print("funnel", funnel)
    for s in top[:12]:
        print(f"  {s['parkingAcres400']:6.1f} ac {s['parkingShare400'] * 100:4.0f}%  {s['name']} ({s['cityName']}, {'/'.join(s['modes'])})")


if __name__ == "__main__":
    main()
