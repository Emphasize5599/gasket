# Route elevation for hills

Research and a small test, 2026-12-22. For TODO 76 (trips while towing). Nothing here is in the app yet.

## Recommendation

Use the free **Terrain Tiles** on AWS (zoom 12), then clean up bridges and tunnels, then compute grade. Use USGS's own
service to check results, not to plan trips.

| Source | Cost and key | Detail | Fit |
|---|---|---|---|
| Terrain Tiles (AWS Open Data, built by Mapzen) | free, no key, allows web-page requests | US tiles tested came from USGS 1/3 arc-second (about 10 m) data | **Best for the app** |
| USGS 3DEP `getSamples` | free, no key | best available, down to 1 m in places | Best reference; slow |
| USGS 3DEP files (`prd-tnm` on AWS) | free, public domain | 10 m nationwide, 1 m in many areas | Good if Gasket ever hosts its own data |
| Open Topo Data public API | free | same 10 m US data | Limits on the public server; not needed |
| FHWA HPMS | free | grade by category, not checked further | Possible later cross-check |

USGS puts the vertical error of its 10 m product at about 0.82 m RMSE nationally, and says it varies by area:
https://data.usgs.gov/datacatalog/data/USGS:3a81321b-c153-416f-98b7-cc8e5f0e17c3

### Sites suggested by the owner

- **havenbound.co**: lists GEBCO as its terrain source. GEBCO is free, but it is a coarse world grid made for oceans
  (about 450 m per cell), too coarse for road grade. Reports cost credits ($7 each).
- **geoscore.world**: scores a place by elevation and distance to water. It names no elevation source, calls its values
  estimates and says not to use it for navigation.
- **x.com/polewanderer**: the posts visible without signing in were about pole-shift simulations. No dataset was named.

## Test

Three routes, a point every 50 m, compared with the USGS service after the same clean-up.

| Route | USGS raw: steepest 1/4 mile | USGS cleaned | Tiles z12 cleaned | Climb, USGS / tiles | Tile data |
|---|---|---|---|---|---|
| I-40, Cumberland Plateau TN, 24.6 mi | 9.2% | 6.8% | 6.9% | 2,163 / 2,194 ft | 747 KB |
| US-19, New River Gorge Bridge WV, 4.9 mi | **63.4%** | 6.2% | 5.6% | 256 / 262 ft | 256 KB |
| I-24, Monteagle TN, 12.0 mi | 6.4% | 4.7% | 5.0% | 475 / 506 ft | 496 KB |

- 1/4-mile grade differed from USGS by 0.3-0.5 percentage points (RMS). Zoom 13 and 14 were no better and used two to
  four times the data. Zoom 11 was worse at the gorge (358 ft of climb instead of 256).
- The tiles loaded in under 0.4 s per route. The USGS service took 1-19 s.
- At this rate a 1,000-mile trip is roughly 30-40 MB of tiles, fewer on the way back. They can be kept on the phone.

**Clean-up is required.** The data shows the ground, not the road, so a bridge looks like a cliff: the New River Gorge
Bridge read as a 63% grade. NREL's GradeIT (BSD-3-Clause, https://github.com/NREL/gradeit) has a published bridge filter and
smoothing method that can be ported to JavaScript.

### Limits of this test

- Both sources come from USGS, so this shows the tiles lose little, not that either matches the real road.
- The clean-up was a simple version written for this test. Tunnels and long mountain cuts were not tested.
- The sampled tile dates from November 2017, so newer road cuts may be missing.
- One published method, checked against measured grades, had errors of about 0.21-0.23 points on highways and 0.5-0.58 on
  local roads (from a search summary; paper not read): https://trid.trb.org/View/1495843

## Credit to show in the app

"Terrain Tiles (Mapzen, AWS Open Data). United States 3DEP and global GMTED2010 and SRTM terrain data courtesy of the
U.S. Geological Survey." Outside the US other credits apply:
https://github.com/tilezen/joerd/blob/master/docs/attribution.md

## Blocked reports

`research/get-blocked-reports.ps1` opens the reports whose sites refuse automated downloads in the user's own browser and
files what they save. It does not get around those blocks. Saved reports go outside this repository.
