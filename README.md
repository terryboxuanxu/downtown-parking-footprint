# Downtown Parking Footprint

How much downtown land do 50 U.S. cities give to surface parking, how much of it sits next to rail transit, and which parking rules apply?

**Live site:** https://terryboxuanxu.github.io/downtown-parking-footprint/ (a 13-slide guided story, then the interactive map)
**Case study:** https://terryboxuanxu.github.io/downtown-parking-footprint/case-study/

## Findings (data as of December 2026)
- **Footprint:** 13,346 mapped surface lots cover 5,407 acres in 50 downtowns. The median downtown gives 8.9% of its land to them; Albuquerque (20.0%), Birmingham (19.3%) and St. Louis (17.9%) the most.
- **Transit:** 30% of that parking (1,605 acres) is within 400 m (about a 5-minute walk) of a metro, light-rail, commuter-rail or people-mover station, 53% within 800 m. 18 downtowns have no such station.
- **Policy:** 45 downtowns have removed minimum parking requirements and 3 more removed them near transit; 17 cities removed them citywide (14 since 2017). Cities with citywide removal have a median share of 7.8% vs. 9.4% elsewhere, a gap that could be chance (permutation p = 0.20).
- **Patterns:** parking share falls as job density rises (Spearman ρ = −0.50, 95% bootstrap interval −0.69 to −0.24, 49 cities). Correlation, not cause.
- **Screening:** 98 lots pass all four default checks (≥ 1.5 acres, ≤ 0.5 mile from the job core, ≤ 0.25 mile from a transit stop, denser surroundings than the downtown median). Screening results, not recommendations.
- **Checks:** the Parking Reform Network's method applied to this data ranks cities like PRN's published figures (Spearman 0.86); growing or shrinking every downtown by one 250 m cell keeps rank agreement at 0.96 and 0.87.

All figures are lower bounds: only lots mapped in OpenStreetMap enter the main measurement.

## Method in brief
- **Downtown boundary (one rule for every city):** LODES 8 workplace jobs (2023; Michigan 2021) on 250 m cells, 3×3 mean ≥ 25 jobs/acre, the connected cluster containing the densest cell within 3 km of city hall, holes filled. Manhattan is a special case (whole borough).
- **Parking:** OSM `amenity=parking` with `parking=surface` or no type, clipped to the boundary. Garages, underground and street parking are excluded.
- **Rail walk zones:** OSM stations (metro, light rail, commuter rail, people movers) within 850 m of each downtown; streetcar stops reported separately; Amtrak-only stations, heritage/unbuilt lines, a private subway and Cleveland's game-day-only Waterfront Line excluded; same-name stations within 350 m merged. 400 m and 800 m straight-line buffers are unioned and clipped to the downtown; lot polygons are unioned too, so overlaps count once.
- **Policy:** Parking Reform Network reform map (MIT License), classed by the strongest reform covering downtown: removed (citywide or city center), removed near transit only, reduced, or required; maximums listed separately.
- **Statistics:** Spearman correlations with 2,000 bootstrap resamples; permutation test (10,000 shuffles) for the policy comparison; boundary sensitivity (erode/dilate one cell, PRN boundaries).
- **AI gap-filling:** a U-Net (MobileNet v1 encoder, 0.86 M parameters) trained in the browser with TensorFlow.js on USDA NAIP imagery, first on OSM lots, then over eight rounds of human review (2,082 proposals; real lots among proposals rose from 43% to 92%). Only lots a reviewer confirmed are reported (534 lots, 647 acres), separately from the main figure. Held-out pixel IoU 0.32: the model proposes, it does not measure. Details: `model/README.md`; review tool: `docs/review/`.

## Repository
```
python/fetch_data.py         re-downloads LODES + OSM for every city
python/build_data.py         measurement (Q1) and screening (Q2) -> docs/data/index.json, cities/*.json, summary.csv, manifest.json
python/transit_planning.py   rail walk zones, policy classes, correlations, sensitivity -> docs/data/transit.json, planning.json
python/prn_benchmark.py      Parking Reform Network benchmark -> docs/data/benchmark.json
tools/rail_stations.mjs      Overpass query and the cleanup/merge rules that produced raw/osm_rail_stations.json
notebooks/analysis.ipynb     the main tables again with pandas, GeoPandas and DuckDB SQL (executed, with outputs)
raw/                         inputs: OSM extracts, rail stations, PRN data (raw/prn/README.md), review answers
java/template/               SOURCE of the site: index.html, app.js (map), story.js (guided story), case-study.html
java/src/SiteBuilder.java    build step: stamps dates and script hashes, writes docs/
docs/                        GitHub Pages output (do not edit by hand; rebuild instead)
docs/vendor/gsap/            GSAP 3.15.1 (Standard "no charge" license), vendored, no CDN
model/                       trained U-Net (TensorFlow.js): final/ plus every round, metrics, detections
research/usability-test.md   a 20-minute usability test script for the story and the map
```

## Rebuild
```
pip install shapely numpy pyproj          # pyproj only for the benchmark
python3 python/confirmed_lots.py && python3 python/ai_candidates.py
python3 python/build_data.py
python3 python/prn_benchmark.py            # optional
python3 python/transit_planning.py
javac -d build java/src/SiteBuilder.java && java -cp build SiteBuilder
```
Rail stations: `node tools/rail_stations.mjs` prints the Overpass query; the fetched, cleaned list is committed as `raw/osm_rail_stations.json` (fetched 2026-12-24).

## Limitations
Lower bound (OSM coverage varies; 13 downtowns flagged as possibly under-mapped) · straight-line walk zones that ignore streets and service frequency · stations as mapped in OSM · policy records from one tracker, adoption dates only · no occupancy, ownership, zoning or contamination data, so a candidate is not a feasible site. The site's Limitations panel has the full list.

## Credits
Parking lots, buildings, transit stops and stations © OpenStreetMap contributors (ODbL). Jobs: U.S. Census Bureau LEHD LODES 8. Parking reforms and benchmark boundaries: Parking Reform Network (MIT License). Aerial imagery: USDA NAIP via Microsoft Planetary Computer. Base map: OpenFreeMap © OpenMapTiles. Libraries: MapLibre GL JS, TensorFlow.js, GSAP, Shapely.

## Author
Terry Xu (urban spatial analytics, University of Pennsylvania). Research questions, data decisions, the review of model proposals and the interpretation are the author's; the code was written with an AI coding assistant.
