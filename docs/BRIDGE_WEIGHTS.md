# Bridge weight limits on main roads (proposal, nothing built yet)

Measured 2026-12-23. Federal list: National Bridge Inventory (NTAD copy, edited 2025-08-11), bridges marked "posted for load" (item 41 = P). OpenStreetMap: every road with a weight limit tag. State lists: read the same day.

## The gap

"Covered" means a road with a weight limit in OpenStreetMap within 150 m. By chance alone that happens for 1.7% of points.

| Road class | Posted | Covered | Not covered | ...and rated below legal loads |
|---|---|---|---|---|
| 01 interstate, rural | 172 | 16 | 156 | 54 |
| 11 interstate, urban | 275 | 135 | 140 | 76 |
| 12 other freeway | 168 | 69 | 99 | 58 |
| 02 principal, rural | 415 | 91 | 324 | 221 |
| 14 principal, urban | 670 | 194 | 476 | 302 |
| 06 minor arterial, rural | 1,137 | 261 | 876 | 683 |
| 16 minor arterial, urban | 1,551 | 412 | 1,139 | 770 |
| **Main roads** | **4,388** | **1,178 (27%)** | **3,210** | **2,164** |
| 07 major collector, rural | 9,830 | 1,096 | 8,734 | 7,193 |
| 17 collector, urban | 1,947 | 484 | 1,463 | 1,032 |

Six main road bridges and three on class 07 have no usable position. Where OpenStreetMap and a state both give tons (164 main road bridges), 127 agree within a ton.

Most uncovered and rated below legal loads: Georgia 206, Puerto Rico 192, Kentucky 163, Arkansas 125, Mississippi 112, Louisiana 109, Washington 95, Texas 92, Oregon 76, Virginia 66, Michigan 65, South Carolina 65, Illinois 61, Tennessee 55, Ohio 52, Pennsylvania 50, Missouri 43, New York 41.

## "Posted" is not one thing

- Arkansas, I-55: 34 tons for 4-axle single trucks, no limit listed for tractor-trailers.
- Montana: most signs on state roads are for emergency vehicles only (sign R12-6).
- Missouri: 450 of 500 are rated for full legal loads (item 70 = 5). Its 2018 list says many bridges are restricted by axles or speed instead.
- The federal rating doesn't settle it: in 12 states, 30 of 264 bridges rated for full legal loads have a combination limit under 40 tons.

## Sources with posted tons

Matched to a federal bridge within 200 m. All tons are US short tons.

| Source | Main road bridges with tons | Truck types | Terms | Use |
|---|---|---|---|---|
| Kentucky, KYTC Bridge Weight Limits | 73 | one gross limit, or 4 types | CC0, public domain | yes |
| Pennsylvania, PennDOT Pennsylvania Bridges | 90 | single, combination | "informational and planning purposes" | yes |
| Minnesota, MnDOT Bridges | 26 | single, semi, double | no restriction, credit appreciated | yes |
| Illinois, IDOT State Ton Structures | 38 | single, 3S1, 3S2 | liability disclaimer only | yes |
| Wisconsin, WisDOT Weight Restricted Bridges | 9 | one limit for all | liability disclaimer, "not intended to be used for navigation" | yes, with that caveat |
| Kansas, KDOT Posted Bridges | 5 | three limits, A to C | liability disclaimer | yes, once A to C are confirmed |
| Georgia, GDOT Restricted Bridges | 202 | H, tandem, HS, 3S2, timber, piggyback | none stated | coordinator decides |
| Arkansas, ARDOT Bridges_WeightRestrictions | 96 | 2-axle to 4-axle, truck-trailer | none stated | coordinator decides |
| New York, NYSDOT Structures | 59 | one limit for all | none stated | coordinator decides |
| North Carolina, NCDOT primary list, Dec 2026 | 9 | single, tractor-trailer | none found | coordinator decides |
| Oregon, Route Map 8, 2026-05-13 | not matched | SU4-SU7, 3, 3S2, 3-3 | site terms, nothing about the list | coordinator decides |
| Mississippi, State Aid county files | not matched, county bridges | gross, H, HS | not checked | later |
| Alabama, report of 2020-11-15 | not matched, 2 pages | seven types | "All rights reserved" on the site | leave out |
| Missouri, list of 2018-09-21 | not matched | one limit | none found | warn only |
| Virginia, VDOT | 81 | single, semi | "for use in performing the official business of the Commonwealth" | leave out unless VDOT agrees |
| Texas, TxDOT | - | - | passing it on is forbidden | leave out |
| Louisiana, DOTD | - | - | needs a login | leave out |

"None stated" is not permission. Ten bridges matched a list from a neighboring state (7 in New Jersey), so state borders need a check when the list is made.

No list with tons found yet: Puerto Rico, Mississippi state roads, Washington, Michigan, South Carolina (its public list has no tons), Tennessee, Ohio (percent of legal load only), Massachusetts, West Virginia, Vermont, Wyoming.

OpenStreetMap stays out of the app's list. Its license (ODbL) would make a list built from it share-alike, and the router already obeys those limits.

## Proposed design

**List.** A new `assets/web/bridgeweights-data.js`, made by `tools/gen-bridge-weights.js` from the federal positions and names plus the state tons. Per bridge: position, length, names, tons for a 2-axle truck, a single truck with 3 or more axles and a combination (blank = no limit for that type), source and year.

**Which limit applies.**

| Vehicle in the app | Limit |
|---|---|
| Tractor with its trailer | combination |
| Tractor alone, box, dump, tanker, motorhome, bus up to 33,000 lb | 2-axle, else single |
| The same over 33,000 lb | single, 3 or more axles |
| Pickup or single truck with a trailer | combination for the whole weight; warn if only a single limit is known and the whole weight is over it |

A limit for all vehicles applies to everyone. Emergency-vehicle limits are never used. Blank never stops anyone. Over the limit is avoided, exactly at it passes, nothing is rounded up.

**What the app does.**

1. Limit known and the rig is over it: keep off, like a low bridge. If every route crosses one, say so.
2. Tons unknown: say nothing, except when the federal operating rating is under 20 metric tons, the road isn't a freeway and the rig is heavier than the rating. That is 312 of the 2,675 main road bridges with no tons anywhere (before leaving out Virginia). In five states with good lists, 130 of the 154 such bridges with known tons had a combination limit under 40, and 150 had a single limit under 27. Another 105 had no tons, so some warnings will be wrong. Freeways are left out because ratings there look unreliable (I-24 over the Tennessee River: 15.6).
3. Data from 2020 or older: warn, never avoid, and only while the federal list still says posted and shows no rebuild since.

**Matching.** Use `crossing()` in lowbridges.js, which already decides whether a route drives over a listed bridge. It needs two small changes by its owner: export `crossing`, and let `near()` take a test instead of comparing `cm`. A weight limit has no best lane, so `laneCm` stays empty. `sure` is avoided, `likely` warns, the rest is silent.

## Size and gain

| | Bridges with tons | Combination limit under 40 | ...not in OpenStreetMap | Size, zipped |
|---|---|---|---|---|
| Main roads | 697 (616 without Virginia) | 290 | 183 | 33 KB, 16 KB |
| Adding 07 and 17 | +1,332 | +676 | +445 | +61 KB, +27 KB |
| Every posted bridge, main roads | 4,388 | | | 185 KB, 82 KB |
| Every posted bridge, 07 and 17 | +11,777 | | | +491 KB, +202 KB |

Recommended: main roads and classes 07 and 17, but only bridges with tons. The smaller roads add more real limits than the main ones for little space. No unknown-tons warnings there: 1,849 would qualify.

## Assumptions and doubts

1. A state bridge within 200 m of a federal one is the same bridge. Two bridges side by side can be mixed up.
2. Kentucky's tons per truck type are its "required" posting. Use them only where it marks the sign as compliant.
3. 33,000 lb as the line between 2 and 3 axles is a guess from the weight class; the app doesn't know the axles.
4. For this count, single trucks got the lowest of the single limits. The real list keeps them apart.
5. The federal copy is from 2025. About 10,000 of the 12,233 state rows are not near one of these bridges: mostly smaller local roads, but also signs newer than that copy. Those weren't sorted by road class.
6. State lists change; each needs a date, and the list a yearly refresh.
