# Where each state's bridge numbers come from

All 50 states searched on 2026-12-24 for a live service of the state's own, for posted weights and for clearances. Searched: every map server of a state transportation department that could be found, and ArcGIS Online. **live** = the state keeps the source up to date itself. The app doesn't ask these services on the road: the lists are made from them and have to be made again to pick up changes.

"Federal file" is the National Bridge Inventory 2026 (data of 2026-08-04). Links, terms and rules: [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md) and [BRIDGE_UPDATES.md](BRIDGE_UPDATES.md). For clearances, the federal file is the base everywhere, and a state list only lowers or adds.

| State | Weights | Clearances |
|---|---|---|
| Alabama | ALDOT report of 2022, federal file; nothing live found | federal file |
| Alaska | federal file; the state only marks bridges as posted | federal file |
| Arizona | federal file; no state tons found | federal file |
| Arkansas | **live** | federal file |
| California | federal file; no state tons found | federal file |
| Colorado | federal file; the state's map shows colors, no tons | the state's list (no dates by row) for tunnels and for bridges the federal file still has and doesn't call clear |
| Connecticut | **live** | **live** |
| Delaware | **live** (new) | **live** (new) |
| Florida | federal file; a layer with limits for one district only | federal file |
| Georgia | **live** | federal file |
| Hawaii | federal file; the state's layer is an old federal copy | federal file |
| Idaho | federal file; no state tons found | federal file |
| Illinois | **live**, local bridges new | federal file; the state's list has no bridge numbers |
| Indiana | federal file; no state tons found | **live** (new) |
| Iowa | **live** status; tons from the federal file (read by Iowa's own truck names) and the state's older service of 2026-09 | **live** (new) |
| Kansas | **live**, state roads; other roads only as percent | **live** (new), under 15 ft |
| Kentucky | **live** | **live** (new) |
| Louisiana | **live** | **live** (new) |
| Maine | federal file; no state tons found | federal file |
| Maryland | federal file; no state tons found | federal file |
| Massachusetts | federal file; the state only marks bridges as posted | federal file |
| Michigan | federal file; no state tons found | federal file |
| Minnesota | **live** | **live** |
| Mississippi | federal file; no state service found | federal file |
| Missouri | **live**; the 2018 list only warns, for 30 bridges the live one lacks | federal file; the state's rows are older |
| Montana | **live** (new) | federal file |
| Nebraska | **live** (new) | federal file |
| Nevada | federal file; no state tons found | federal file |
| New Hampshire | federal file; no state service found | federal file |
| New Jersey | federal file; no state service found | federal file |
| New Mexico | federal file; no state tons found | federal file |
| New York | **live** | federal file |
| North Carolina | **live** (new, all roads; was a PDF of primary roads) | federal file |
| North Dakota | **live** (new) | federal file |
| Ohio | federal file; the state gives percent of the legal load | **live** |
| Oklahoma | **live** | **live** |
| Oregon | **live** | federal file |
| Pennsylvania | **live** | **live**, above the deck |
| Rhode Island | federal file; the state says posted or not, no tons | federal file |
| South Carolina | federal file; no tons by kind of truck. The state's [road conditions page](https://ris.scdot.org/RoadConditionsForm.aspx?bridge=on) lists 868 load restricted bridges with tons, but its [terms](https://www.scdot.org/disclaimer.html) forbid passing it on without written permission: not used (2026-12-29) | federal file |
| South Dakota | federal file; no state tons found | federal file |
| Tennessee | federal file; the state's PDFs refuse automated reading | federal file |
| Texas | **live**; the 2025-09 bridge layer fills gaps | federal file; the 2025-09 bridge layer fills gaps, mostly railroad bridges |
| Utah | federal file; no state tons found | **live** (new) |
| Vermont | VTrans layer of 2021, only warns; the newer layer has no tons | federal file |
| Virginia | **live** | **live** (new) |
| Washington | **live** for state roads, federal file for the rest | **live** |
| West Virginia | **live** (new) | federal file |
| Wisconsin | **live** | federal file |
| Wyoming | federal file; no state service found | federal file |

Puerto Rico: federal file for both. District of Columbia: live clearances, no tons.

## Worth looking at again

- **Iowa** should fill its table of posted tons (table 6 of its nightly bridge service). It would replace the tons used now. Still 0 rows on 2026-12-24; `gen-bridge-weights.js` looks at every rebuild and says so when it has rows. The link isn't broken: whether a bridge is posted, and since when, is live in table 2. The service names siims.support@iowadot.us for questions.
- **Tennessee, Alabama, Colorado:** the federal file has tons for 446, 258 and 79 more posted bridges, under the states' own truck names. Not used yet, see [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md), "Other states with trucks of their own".
- **West Virginia** has a second service with 2026 fields, [Bridges](https://services2.arcgis.com/xLpB90lOmCXYDAWo/arcgis/rest/services/Bridges/FeatureServer/3), that wasn't compared.
- **Missouri**'s bridge layer has posting codes (S-1, SW-1, S-5 and others) without an explanation.
- **Massachusetts**: a regional planning agency (Pioneer Valley) lists tons for 308 bridges. Not used: not the state's own.
- The servers of Mississippi, New Jersey, New Mexico, Rhode Island and Wyoming didn't answer or weren't found. Another day may bring more.

"Not found" means not found in this search, not that it doesn't exist.
