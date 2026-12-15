# Parking Reform Network benchmark inputs

Copied from https://github.com/ParkingReformNetwork/parking-lot-map
(commit 39749fd8590761101d2bb0c64608afd45198185e, 2026-12-01, `packages/primary/data/`), MIT License,
Copyright (c) 2023 ParkingReformNetwork.

- `city-boundaries.geojson`: PRN "central city" boundaries (zoning-based) for the 49 of our 50 cities that PRN covers (no Manhattan).
- `city-stats.json`: PRN's published parking percentage for those 49 cities.
- `city-stats-all.json`: PRN's published percentage for all 108 cities (for national rank).

Used only by `python/prn_benchmark.py`.
