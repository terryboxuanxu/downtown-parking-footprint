# Parking Reform Network benchmark inputs

Copied from https://github.com/ParkingReformNetwork/parking-lot-map
(commit 39749fd8590761101d2bb0c64608afd45198185e, 2026-12-01, `packages/primary/data/`), MIT License,
Copyright (c) 2023 ParkingReformNetwork.

- `city-boundaries.geojson`: PRN "central city" boundaries (zoning-based) for the 49 of our 50 cities that PRN covers (no Manhattan).
- `city-stats.json`: PRN's published parking percentage for those 49 cities.
- `city-stats-all.json`: PRN's published percentage for all 108 cities (for national rank).

Used by `python/prn_benchmark.py` and `python/transit_planning.py`.
- `reforms.json`: parking-policy records for our 50 cities from PRN's reform map
  (https://github.com/ParkingReformNetwork/reform-map, commit 2c4a30d, 2026-12-20, `data/core.json`, MIT License): removed minimums (`rm_min`),
  reduced minimums (`reduce_min`), parking maximums (`add_max`), with status, scope and date where known.
