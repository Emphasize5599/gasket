# Turning room for long rigs (TODO T26)

Part A, made 2027-01-01: length, trailer and kingpin limits that states publish. Part B, tight turns on the planned route, isn't built yet.

| File | What it is |
|---|---|
| `tools/gen-length-limits.js` | makes the list from the states' services: `node tools/gen-length-limits.js [cache folder]` |
| `assets/web/lengthlimits-data.js` | the list: 527 roads, 302 KB, 206 KB zipped, loaded when a truck route is planned |
| `assets/web/lengthlimits.js` | which limits a route meets, and whether the rig keeps to them |
| `offLength()` in `assets/web/truckroute.js` | going around |
| `tests/length-limits.test.js`, `tests/length-detours.test.js`, `tests/length-limits-ui.test.js` | tests |

The app checks this itself, so no map has to be installed again.

## What a route does

| The rig | A legal limit | A state's advice |
|---|---|---|
| breaks it | goes around, however far, when a way is found that is legal all along (assumptions 9 and 10). Otherwise the route stays, with a red warning | goes around if that costs up to 10 miles or 5%, whichever is more; else a note |
| keeps to it | nothing | nothing |
| a measurement is missing | never a detour: a note that says which one | the same |

The Route step says why a route is long (which limits, the rig's size, the extra miles), or that no way was found that is open to the rig all along. The quicker way over the limit isn't offered (owner, 2027-01-01: legal routes only).

## The two measurements

Both are optional, under the trailer's sizes (Tires), and the wheelbase also where a large vehicle without a trailer is described. Neither is rounded or filled in for anyone. The page says that about 40 ft is common on a 53 ft trailer and only an estimate.

- **Kingpin to the center of the last axle** (`kingpinFt`, in feet). States call it KPRA. Gasket asks for the rearmost axle, because California measures that way ([Caltrans' quick guide](https://dot.ca.gov/programs/traffic-operations/legal-truck-access/quick-guide)) and only California's limits in the list use it. Some other states are said to measure to the middle of the tandem, about 2 ft less. Typing that here would let a rig pass that is over California's limit. A distance longer than a semi's trailer isn't believed.
- **Wheelbase** (`wheelbaseIn`, in inches). Nothing uses it yet; part B needs it.

## Sources

| State | What | Roads | Terms |
|---|---|---|---|
| California | Caltrans, Truck_Network (caltrans-gis.dot.ca.gov, CHhighway; described as of 2020-08-19): "California Legal" and "Advisory" roads, and rows with a length or KPRA limit in words | 5,198 mi | Caltrans' conditions of use (2021-07-19): public domain unless marked otherwise, as is |
| Oregon | ODOT, Route Map 7 and Group Map 1 (gis.odot.state.or.us, CCD_Routemaps layers 8 and 0), with the legends of forms 8104 (5-26) and 8100 (4-26) | 1,997 mi | for information only; check primary sources |
| Virginia | VDOT, Designated Truck Routes and Restrictions (vdotgisportal.vdot.virginia.gov), renewed nightly | 800 mi | at your own risk, no warranty, "No business decisions should be made based on this data" |
| North Carolina | NCDOT, North Carolina Truck Network (NCTN), black roads, as of 2025-11-18 | 1,052 mi | a disclaimer: not a legal document |

Miles are of the lines in the list; a divided road can count twice. All four were read on 2027-01-01.

Looked at and not usable: Illinois (classes without lengths), Idaho, New York, Utah and Massachusetts (no lengths), Arizona (one road, in somebody else's copy). Washington's server didn't answer twice. Nothing was found for Pennsylvania, New Jersey, Wisconsin, Michigan, Maryland, Tennessee, West Virginia, Nevada and Colorado; that doesn't prove there is none.

## Assumptions, and how to undo each

1. **California Legal roads: a semi over 65 ft in all, or over 40 ft KPRA, breaks the law there** (Vehicle Code 35400, 35401, 35401.5). For a trailer with one axle the limit is 38 ft; that isn't applied. Advisory roads have the same limits, and their KPRA number is advice. Undo: the two rules in `california()`. **The layer isn't complete**: on 2027-01-01 it had no row for 11, 58-63, 65-68, 70-79, 82, 84-88 and 187, though Caltrans' postmiles have them. Nearly the whole block from 58 to 88 is gone, so it looks like lost rows, not a decision. The generator compares the two and keeps the missing numbers (`gaps`). A route for a rig that the usual limit could stop gets a note when it uses one, and a way around may add only 3 miles of them, motorways and trunk roads aside, unless there is no other legal way. Caltrans' live map QuickMap has all of them but 187 (quickmap.dot.ca.gov/data/v2_truck_ctn.kml, looked at on 2027-01-01) and shows CA-88 as California Legal from Jackson to 2.2 miles past the Alpine County line, so the 65 ft limit counts there. Taking the list from it is the next step; this version doesn't yet. Whether the other three states' lists have gaps wasn't checked.
2. **On California's other roads the 40 ft KPRA rule isn't applied** (it is for 53 ft trailers there). A semi with more than 40 ft gets no warning for it. The same goes for statewide rules elsewhere, which weren't checked.
3. **Two trailers**: states have other limits for them. Gasket says it couldn't compare and never goes around.
4. **Oregon**: by color and group, for a semi only. Its limits for a pickup with a trailer (60 to 70 ft) aren't used. Six stretches that ODOT hasn't decided are left out.
5. **North Carolina**: the limits are read from sentences. A sentence the generator can't read is left out and counted in its output.
6. **"No through trucks"** doesn't count when the road is driven within 2 miles of the start or the end (`LOCAL_M`): a truck that starts or stops there isn't through traffic. That holds for the rest of the same road too, past gaps of up to 2 miles in the state's line. Until 2027-01-01 a small gap in NC-106 sent trucks from Highlands to Franklin 56 miles around.
7. **The first and last mile are never avoided**, so a stop on a limited road can be reached. The warning stays (`STOP_M`). The same goes for a road the route meets for under 200 m, at a junction or its end (`TOUCH`).
8. **A limit counts when the route runs along the road for 100 m**, within 30 m of its line, in its direction, and the map gives it the same number or name. Without a matching name it takes 300 m, and then it is only a note.
9. **A road without a state, US or interstate number isn't known to be open to a long rig**, because it is on no state's list. Motorways and trunk roads count as open; Virginia's and North Carolina's secondary roads (SR 600 and up) don't. A way around may have 3 more such miles than the route it replaces (`LOCAL_MORE`), the first and last 3 miles aside. With more, those roads are left out too and the router is asked again. Until 0.0.703 only small and unpaved roads counted, and routes went over county roads the map calls secondary: 44 miles of them from Leggett to Fort Bragg.
10. **A legal way wins, however far. Without one there is no long detour for a partial gain**: a way with fewer miles over a limit counts only up to 10 miles or 5 % further. Owner, 2027-01-01: legal routes only, so nothing over a limit is offered beside a legal one. One exception to the 10 miles: a limit on the kingpin distance alone, "nothing longer than" and "no semis" are usually roads the rig can't get round, so those are stayed off even when the rest isn't legal. Example: every way found into Fort Bragg CA is over 65 ft somewhere, so the route from Leggett stays at 43 miles, with a warning. 0.0.703 made it 120 miles and still had 10 over the limit.
11. **At most 20 tries** to go around per search (`lengthRounds`), each leaving out what the one before ran into. The router takes 50 spots to avoid, so a long stretch gets three at most. A search that gives up can have missed a way; the app says none was *found*.
12. **Temporary limits are left out** (CA-140, 45 ft after a landslide; North Carolina's US 25-70 detour), and so is Virginia's plain "trucks not recommended".

13. **The rule for railroad bridges goes first**: one with no known height is gone around however far, except on interstates. Where every legal way has one and the road over the limit doesn't, the road over the limit is what's left. Of the 58 trips that is Auburn to Quincy: without that rule it gets a legal way of 266 miles, under such a bridge on CA-89.

To switch everything off, take `lengths` out of `makeIo` in `truckrouteui.js`. To drop one state, take it out of `SOURCES` and make the list again.

Saved routes stay valid. Only a rig with a kingpin distance gets its routes checked again when that distance changes; a changed trailer length alone isn't noticed until the routes are refreshed.

## Tried on real roads

The demo semi (72 ft, 53 ft trailer, 40 ft KPRA) on the owner's Truck Routes server, 2027-01-01. "Over" is miles over a legal limit, "local" miles on roads without a number. Over includes the last mile to a stop, which is never avoided, so up to 1 mile is normal. 58 trips between small towns in the four states and the twelve of 0.0.703 were run; these changed or stay over a limit:

| Trip | Without limits: miles (over) | 0.0.703: miles (over, local) | Now: miles (over, local) |
|---|---|---|---|
| Auburn to Placerville | 26.7 (25.6) | 41.3 (0.0, 24.6) | 74.6 (0.2, 0.0) |
| Auburn to Quincy | 138.4 (18.7) | 148.6 (0.0, 15.7) | 138.4 (18.7, 0.8), no legal way found |
| Florence to Eugene | 68.8 (3.2) | 68.8 (3.2, 18.3) | 110.9 (0.0, 0.0) |
| Franklin to Brevard | 71.0 (46.7) | 91.2 (0.0, 0.5) | 91.2 (0.0, 0.0) |
| Highlands to Asheville | 72.7 (0.7) | 97.6 (0.4, 0.6) | 119.7 (0.0, 0.0) |
| Highlands to Franklin | 20.5 (10.7) | 29.1 (0.4, 0.2) | 85.6 (0.0, 2.2) |
| John Day to Pendleton | 126.3 (102.6) | 178.5 (0.0, 0.6) | 174.7 (0.0, 0.0) |
| Kernville to Bakersfield | 52.6 (33.5) | 72.6 (20.3, 38.4) | 52.6 (33.5, 7.8), no legal way found |
| Lakeport to Napa | 100.2 (24.9) | 100.2 (24.9, 22.5) | 136.6 (0.0, 0.1) |
| Leggett to Fort Bragg | 43.5 (43.4) | 119.9 (10.4, 44.2) | 43.5 (43.4, 0.0), no legal way found |
| Mariposa to Sonora | 55.7 (25.1) | 55.7 (25.1, 0.1) | 132.6 (0.8, 2.0) |
| Ojai to Bakersfield | 120.5 (16.1) | 134.8 (0.0, 9.4) | 135.4 (0.6, 0.0) |
| Placerville to South Lake Tahoe | 59.8 (38.8) | 88.9 (0.0, 39.7) | 195.3 (0.0, 0.0) |
| Redding to Susanville | 112.4 (49.0) | 131.5 (0.4, 0.0) | 131.5 (0.4, 0.0) |
| Sonora to Bridgeport | 96.9 (55.5) | 199.3 (13.6, 16.2) | 348.7 (0.8, 0.0) |
| Sonora to South Lake Tahoe | 131.9 (28.7) | 131.9 (28.7, 0.0) | 275.5 (0.8, 0.0) |
| Truckee to South Lake Tahoe | 44.8 (10.3) | 56.6 (0.0, 1.5) | 56.6 (0.0, 0.0) |
| Ukiah to Fort Bragg | 57.8 (34.8) | 55.7 (10.1, 44.0) | 57.8 (34.8, 0.0), no legal way found |
| Willits to Fort Bragg | 35.4 (34.8) | 75.2 (10.1, 44.7) | 35.4 (34.8, 0.0), no legal way found |
| Yreka to Eureka | 199.8 (81.8) | 246.8 (0.0, 3.2) | 243.7 (0.0, 0.0) |

Also run and unchanged without a warning: Sisters to McKenzie Bridge OR, Marion to Tazewell VA, Los Angeles to Sacramento, Richmond to Roanoke, Charlotte to Asheville. Eureka to Redding keeps its road, with a warning for 0.1 mile of CA-44; Portland to Medford does too, for OR-43.

Sonora to Bridgeport is long because CA-108 over Sonora Pass is closed to this kingpin distance, and the next way, about 267 miles over CA-88, isn't in the list (assumption 1); QuickMap says it is limited to 65 ft as well. The same missing road makes Sonora to South Lake Tahoe about 77 miles longer and Placerville to South Lake Tahoe about 34.

The demo Ram with its trailer keeps CA-108, as it should. None of this was compared with a driver's experience or tried on a phone.

## Not covered

Local roads, service and terminal access, weight and hazmat limits, states without data, and Google's own line where it differs from the truck line.
