# Downtown Parking Footprint

How much downtown land do U.S. cities give to surface parking, and which lots screen as redevelopment candidates?

Live site: https://terryboxuanxu.github.io/downtown-parking-footprint/
- **Q1 · Footprint (measurement):** surface parking area and share of downtown land in 50 downtowns.
- **Q2 · Candidates (screening):** each lot is scored on four open-data criteria (size ≥ 1.5 acres, ≤ 0.5 mile from the downtown core, transit stop ≤ 0.25 mile, building coverage above the downtown median). Zoning is not verified yet. Scores are screening results, not recommendations.

## Downtown boundary
One rule for every city: LODES 8 workplace jobs (2023; Detroit 2021) aggregated to 250 m cells, 3×3 mean ≥ 25 jobs/acre, the connected cluster containing the densest cell within 3 km of city hall, holes filled. Manhattan is a special case (whole borough).

## AI: finding lots missing from OSM
A U-Net (MobileNet v1 encoder, 0.86 M parameters) trained in the browser with TensorFlow.js on the GPU, on NAIP aerial imagery, first with OSM lots as labels and then over eight rounds of human review (each round the model proposed lots, a person answered, the answers became training data). Real lots among proposals rose from 43% (round 1) to 92–94% (rounds 7–8); outline acceptance was about 60% under a strict standard. Only lots a person confirmed are counted, as a separate figure; a final run over all 50 downtowns found no confident lots beyond those already mapped, confirmed or reviewed. Final model: `model/final/`; full history: `model/README.md`; review tool: https://terryboxuanxu.github.io/downtown-parking-footprint/review/

## Layout
```
raw/                     downloads made in the browser (LODES boundaries, OSM extracts, review answers)
python/fetch_data.py     re-downloads LODES + OSM for every city (one command)
python/build_data.py     computes Q1 metrics and Q2 scores -> docs/data/
java/src/SiteBuilder.java  stamps build/data dates into java/template/index.html -> docs/index.html
docs/                    GitHub Pages site (MapLibre GL JS + OpenFreeMap tiles)
model/                   trained U-Net (TensorFlow.js): final/ plus every round, metrics, detections
docs/review/             review tool, in-browser training pipeline (pipeline.js), figure helper
archive/local-downloads/  files moved off the project laptop (checksums in archive/)
docs/data/manifest.json  counts, totals and SHA-256 of every data file
```

## Rebuild
```
python3 python/confirmed_lots.py && python3 python/ai_candidates.py
python3 python/build_data.py
python3 python/prn_benchmark.py   # optional: Parking Reform Network benchmark -> docs/data/benchmark.json (needs shapely, pyproj)
javac -d build java/src/SiteBuilder.java && java -cp build SiteBuilder
```

## Data and credits
Parking lots, buildings and transit stops © OpenStreetMap contributors (ODbL). Jobs: U.S. Census Bureau LEHD LODES 8. Base map: OpenFreeMap © OpenMapTiles. Aerial imagery: USDA NAIP via Microsoft Planetary Computer. Rendering: MapLibre GL JS; model: TensorFlow.js.
OSM figures are a lower bound: unmapped lots are not counted.
