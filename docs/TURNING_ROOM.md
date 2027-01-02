# Turning room for long rigs (TODO T26)

Part A, made 2027-01-01: length, trailer and kingpin limits that states publish. Part B, tight turns on the planned route, isn't built yet.

| File | What it is |
|---|---|
| `tools/gen-length-limits.js` | makes the list from the states' services: `node tools/gen-length-limits.js [cache folder]` |
| `assets/web/lengthlimits-data.js` | the list: 570 roads and 5,978 marked ways, 294 KB, 195 KB zipped, loaded when a truck route is planned |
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
| California | Caltrans' live truck map QuickMap (quickmap.dot.ca.gov/data/v2_truck_ctn.kml, the map Caltrans' truck network page points to): "California Legal" and "Advisory" roads, and special restrictions with a length, KPRA or tractor-trailer limit in words | 6,529 mi | Caltrans' conditions of use (2021-07-19): public domain unless marked otherwise, as is; the map itself asks for the credit "Information courtesy of Caltrans" |
| Oregon | ODOT, Route Map 7 and Group Map 1 (gis.odot.state.or.us, CCD_Routemaps layers 8 and 0), with the legends of forms 8104 (5-26) and 8100 (4-26) | 1,997 mi | for information only; check primary sources |
| Virginia | VDOT, Designated Truck Routes and Restrictions (vdotgisportal.vdot.virginia.gov), renewed nightly | 800 mi | at your own risk, no warranty, "No business decisions should be made based on this data" |
| North Carolina | NCDOT, North Carolina Truck Network (NCTN), black roads, as of 2025-11-18 | 1,052 mi | a disclaimer: not a legal document |

Miles are of the lines in the list; a divided road can count twice. All four were read on 2027-01-01.

Looked at and not usable: Illinois (classes without lengths), Idaho, New York State, Utah and Massachusetts (no lengths), Arizona (one road, in somebody else's copy). Washington's server didn't answer twice. Nothing was found for Pennsylvania, New Jersey, Wisconsin, Michigan, Maryland, Tennessee, West Virginia, Nevada and Colorado; that doesn't prove there is none.

## Assumptions, and how to undo each

1. **California Legal roads: a semi over 65 ft in all, or over 40 ft KPRA, breaks the law there** (Vehicle Code 35400, 35401, 35401.5). For a trailer with one axle the limit is 38 ft; that isn't applied. Advisory roads have the same limits, and their KPRA number is advice. Undo: the two rules in `california()`. An Advisory line without a number counts as 30 ft: the 2020 layer wrote "<30" on 6,331 of the 6,337 miles both have. About 30 miles of lines without a begin and an end are skipped, because they contradict the full line beside them. Bans by weight or for dangerous goods aren't taken; the truck map has the ones tried with through trips (I-580 in Oakland, CA-2, CA-85, CA-1 in Malibu). CA-142 (no trucks with more than 4 axles) counts as closed to every semi, though one with 3 or 4 axles may use it. **Missing highways**: the generator compares the map with Caltrans' postmiles and keeps the numbers it lacks (`gaps`), only 187 on 2027-01-01. A route for a rig that the usual limit could stop gets a note on such a road, and a way around may add only 3 miles of them unless there is no other legal way. Whether the other three states' lists have gaps wasn't checked.
2. **On California's other roads the 40 ft KPRA rule isn't applied** (it is for 53 ft trailers there). A semi with more than 40 ft gets no warning for it. The same goes for statewide rules elsewhere, which weren't checked.
3. **Two trailers**: states have other limits for them. Gasket says it couldn't compare and never goes around.
4. **Oregon**: by color and group, for a semi only. Its limits for a pickup with a trailer (60 to 70 ft) aren't used. Six stretches that ODOT hasn't decided are left out.
5. **North Carolina**: the limits are read from sentences. A sentence the generator can't read is left out and counted in its output.
6. **"No through trucks"** doesn't count when the road is driven within 2 miles of the start or the end (`LOCAL_M`): a truck that starts or stops there isn't through traffic. That holds for the rest of the same road too, past gaps of up to 2 miles in the state's line. Until 2027-01-01 a small gap in NC-106 sent trucks from Highlands to Franklin 56 miles around.
7. **The first and last mile are never avoided**, so a stop on a limited road can be reached. The warning stays (`STOP_M`). The same goes for a road the route meets for under 200 m, at a junction or its end (`TOUCH`).
8. **A limit counts when the route runs along the road for 100 m**, within 30 m of its line, in its direction, and the map gives it the same number or name. Without a matching name it takes 300 m, and then it is only a note.
9. **A road without a state, US or interstate number isn't known to be open to a long rig**, because it is on no state's list. Motorways and trunk roads count as open; Virginia's and North Carolina's secondary roads (SR 600 and up) don't, and neither do county numbers such as CR S2. Until 0.0.704 32 miles of CR S2 did, because its name on the map, "Great Southern Overland Stage Route of 1849", was read as a state road OF 1849. Roads the map marks as open count too (next section). A way around may have 3 more such miles than the route it replaces (`LOCAL_MORE`), the first and last 3 miles aside. With more, those roads are left out too and the router is asked again. Until 0.0.703 only small and unpaved roads counted, and routes went over county roads the map calls secondary: 44 miles of them from Leggett to Fort Bragg.
10. **A legal way wins, however far. Without one there is no long detour for a partial gain**: a way with fewer miles over a limit counts only up to 10 miles or 5 % further. Owner, 2027-01-01: legal routes only, so nothing over a limit is offered beside a legal one. One exception to the 10 miles: a limit on the kingpin distance alone, "nothing longer than" and "no semis" are usually roads the rig can't get round, so those are stayed off even when the rest isn't legal. Example: every way found into Fort Bragg CA is over 65 ft somewhere, so the route from Leggett stays at 43 miles, with a warning. 0.0.703 made it 120 miles and still had 10 over the limit.
11. **At most 20 tries** to go around per search (`lengthRounds`), each leaving out what the one before ran into. The router takes 50 spots to avoid, so a long stretch gets three at most. A search that gives up can have missed a way; the app says none was *found*.
12. **Temporary limits are left out** (CA-140, 45 ft after a landslide; North Carolina's US 25-70 detour), and so is Virginia's plain "trucks not recommended".

13. **The rule for railroad bridges goes first**: one with no known height is gone around however far, except on interstates. Where every legal way has one and the road over the limit doesn't, the road over the limit is what's left. None of the 58 trips ends that way now; Auburn to Quincy did with the 2020 layer, because CA-70 couldn't be checked.

## Roads without a number that the map marks as open

OpenStreetMap marks truck routes of cities and counties with `hgv:national_network` = `yes` or `terminal_access`. Those roads are open to 53 ft trailers, so they don't add to the 3 miles of assumption 9. The list has the ids of 5,978 such ways in the four states (5,231 of them in California), read on 2027-01-02 with one question to the Overpass server.

- **Valhalla's own `truck_route` isn't used.** Valhalla 3.9.3 sets it whenever `hgv:national_network` or `hgv:state_network` is there at all, and for `hgv=local`. Worldwide 19,548 ways say `no`, and about 79,000 have only the state network, which in California means 65 ft in all. Its yes would open those to a 72 ft rig.
- A state's own limit on a road always wins over the mark.
- A way that was cut or drawn again gets another id. It then counts as not known to be open, until the list is made again. That costs miles, never a legal road.
- The mark is a mapper's, often with the city's truck map as its source. It wasn't checked against the cities' maps.
- It works with every version of Truck Routes, because the road's id is all it needs.
- To undo: empty `marked` in the list.

On the 58 trips no route changed because of the marks. Auburn to Placerville stays at 74.6 miles: the way over Greenback Lane and Sunrise Boulevard still has more than 3 miles without a mark. Julian to El Centro keeps its road, with 47.5 miles on no list (27.5 before CR S2 counted right), because no legal way was found.

To switch everything off, take `lengths` out of `makeIo` in `truckrouteui.js`. To drop one state, take it out of `SOURCES` and make the list again.

Saved routes stay valid. Only a rig with a kingpin distance gets its routes checked again when that distance changes; a changed trailer length alone isn't noticed until the routes are refreshed.

## New York City

`tools/length-zones.json` is written by hand: the city's outline, and per rule the roads that stay open. `zoned()` in `lengthlimits.js` turns every other stretch inside the city into a limit like a state's.

| Rig | May use inside the city | Source |
|---|---|---|
| a semi with a trailer over 48 ft | I-95, I-695, I-678, I-295 north of I-495, I-495 east of I-295 | the city's page "Size and Weight Restrictions" (nyc.gov, no date, read 2027-01-02) for I-95, I-695, I-295 and I-495; NYSDOT TSMI 17-06, April 2017, for what the city added on 2015-03-05: I-95 from the George Washington Bridge, and I-678 from I-95 to JFK |
| a semi over 55 ft in all with a trailer up to 48 ft | every interstate, and a mile from the exit | the city's page |
| a semi up to 55 ft in all | everything (truck routes aren't checked) | the city's page |

1. **The city's page doesn't name I-678 and the George Washington Bridge.** They count as open because of the state's document. To close them: take `I678` out of the first rule, and give `I95` a box east of I-695.
2. **JFK's own roads count as open**, because I-678 is open to reach the airport. To undo: empty `free`.
3. **A stop inside the city has no legal way for a 53 ft trailer.** Then no long search is made (`home`): the quickest way in is shown with the red warning.
4. **The mile from the exit** is the first and last mile of the trip, not measured from the exit. Household goods may go further; Gasket doesn't know the load.
5. **The truck routes (34 RCNY 4-13, changed 2026-10-04) aren't checked**, nor is the 8 ft width for other trucks.
6. The outline is the city's own borough boundary, simplified to 60 m. Water between the boroughs is outside it.

Twelve trips on the owner's server with and without the rule, 2027-01-01 (72 ft rig with a 53 ft trailer unless noted; miles on roads closed to it):

| Trip | Without | With |
|---|---|---|
| Elizabeth NJ to Hicksville; New Haven to Garden City | 0 | the same route |
| Elizabeth to Maspeth and to Hicksville with a 48 ft trailer; to Red Hook with 55 ft in all | 0 to 0.6 | the same route |
| New Haven to Maspeth | 4.0 of 77.6 mi | 2.2 of 77.6 mi, no legal way |
| Elizabeth to Hunts Point, Red Hook, Staten Island | 5.4, 15.0, 1.2 | the same route, now with the red warning: no legal way |
| Elizabeth to JFK | 5.8 of 45.1 mi | the same route with the red warning, **though a legal way exists**: I-678, 43.2 mi |
| Philadelphia to Boston, Albany to Elizabeth | not checked | not checked: the router couldn't name the roads |

JFK: two railroad bridges over the Van Wyck Expressway at Jamaica are listed at 12'9" and 13'6", too low for a 13'6" rig with its margin, and a bridge that is too low goes before a length limit (assumption 13). Whether those two heights are right wasn't checked.

## Tried on real roads

The demo semi (72 ft, 53 ft trailer, 40 ft KPRA) on the owner's Truck Routes server, 2027-01-01. "Over" is miles over a legal limit, "local" miles on roads without a number. Over includes the last mile to a stop, which is never avoided, so up to 1 mile is normal. 58 trips between small towns in the four states and the twelve of 0.0.703 were run; these changed or stay over a limit:

| Trip | Without limits: miles (over) | 0.0.703: miles (over, local) | Now: miles (over, local) |
|---|---|---|---|
| Auburn to Placerville | 26.7 (25.6) | 41.3 (0.0, 24.6) | 74.6 (0.2, 0.0) |
| Auburn to Quincy | 138.4 (18.7) | 148.6 (0.0, 15.7) | 180.6 (0.0, 0.0) |
| Florence to Eugene | 68.8 (3.2) | 68.8 (3.2, 18.3) | 110.9 (0.0, 0.0) |
| Franklin to Brevard | 71.0 (46.7) | 91.2 (0.0, 0.5) | 91.2 (0.0, 0.0) |
| Highlands to Asheville | 72.7 (0.7) | 97.6 (0.4, 0.6) | 97.6 (0.0, 0.0) |
| Highlands to Franklin | 20.5 (10.7) | 29.1 (0.4, 0.2) | 29.1 (0.0, 0.0) |
| John Day to Pendleton | 126.3 (102.6) | 178.5 (0.0, 0.6) | 174.7 (0.0, 0.0) |
| Kernville to Bakersfield | 52.6 (33.5) | 72.6 (20.3, 38.4) | 52.6 (33.5, 1.4), no legal way found |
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

Sonora to Bridgeport is long because CA-108 over Sonora Pass is closed to this kingpin distance, and the next way, about 267 miles over CA-88, is limited to 65 ft east of Jackson. That also sends Sonora and Placerville to South Lake Tahoe over I-80.

## The 2020 layer against the live map

Until 0.0.704 California came from Caltrans' GIS layer Truck_Network (2020). It lacked 11, 58-63, 65-68, 70-79, 82, 84-88 and 187: nearly the whole block from 58 to 88. Compared on 2027-01-01 for a 72 ft semi with 40 ft KPRA, in miles of line (a divided road can count twice):

| Live map | The old layer said the same | said the opposite | didn't have it |
|---|---|---|---|
| open | 28,520 | 45 (CA-198 and others) | 3,913 |
| limited | 11,764 | 130 (100 of them CA-140) | 1,337 |

CA-140 is no real change: the old layer had a temporary 45 ft limit there after a landslide, which the list left out; the live map has its usual class, Advisory. About 80 miles of the old layer have no live line within 300 ft, mostly where a road was moved or renumbered (not checked one by one). On the 58 trips: Auburn to Quincy gets a legal way, Ramona to Julian and Julian to El Centro get a warning they lacked (20 and 12 miles over, CA-78 and CA-79), the rest keep their route.

The demo Ram with its trailer keeps CA-108, as it should. None of this was compared with a driver's experience or tried on a phone.

## Not covered

Local roads, service and terminal access, weight and hazmat limits, states without data, and Google's own line where it differs from the truck line.
