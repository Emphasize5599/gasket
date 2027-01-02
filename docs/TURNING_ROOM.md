# Turning room for long rigs (TODO T26)

Part A, made 2027-01-01: length, trailer and kingpin limits that states publish. Part B, tight turns on the planned route, isn't built yet.

| File | What it is |
|---|---|
| `tools/gen-length-limits.js` | makes the list from the states' services: `node tools/gen-length-limits.js [cache folder]` |
| `assets/web/lengthlimits-data.js` | the list: 527 roads, 302 KB, 206 KB zipped, loaded when a truck route is planned |
| `assets/web/lengthlimits.js` | which limits a route meets, and whether the rig keeps to them |
| `offLength()` in `assets/web/truckroute.js` | going around |
| `tests/length-limits.test.js` | tests |

The app checks this itself, so no map has to be installed again.

## What a route does

| The rig | A legal limit | A state's advice |
|---|---|---|
| breaks it | goes around, however far. No good way around: the route stays, with a red warning | goes around if that costs up to 10 miles or 5%, whichever is more; else a note |
| keeps to it | nothing | nothing |
| a measurement is missing | never a detour: a note that says which one | the same |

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

1. **California Legal roads: a semi over 65 ft in all, or over 40 ft KPRA, breaks the law there** (Vehicle Code 35400, 35401, 35401.5). For a trailer with one axle the limit is 38 ft; that isn't applied. Advisory roads have the same limits, and their KPRA number is advice. Undo: the two rules in `california()`.
2. **On California's other roads the 40 ft KPRA rule isn't applied** (it is for 53 ft trailers there). A semi with more than 40 ft gets no warning for it. The same goes for statewide rules elsewhere, which weren't checked.
3. **Two trailers**: states have other limits for them. Gasket says it couldn't compare and never goes around.
4. **Oregon**: by color and group, for a semi only. Its limits for a pickup with a trailer (60 to 70 ft) aren't used. Six stretches that ODOT hasn't decided are left out.
5. **North Carolina**: the limits are read from sentences. A sentence the generator can't read is left out and counted in its output.
6. **"No through trucks"** doesn't count when the stretch is within 2 miles of the start or the end (`LOCAL_M`).
7. **The first and last mile are never avoided**, so a stop on a limited road can be reached. The warning stays (`STOP_M`).
8. **A limit counts when the route runs along the road for 100 m**, within 30 m of its line, in its direction, and the map gives it the same number or name. Without a matching name it takes 300 m, and then it is only a note.
9. **A way around with more than 3 extra miles of back roads is refused** (`BACK_MORE`): local roads are on no list and are seldom open to long trucks.
10. **The fewest miles over a limit win.** Where every way breaks a limit, the route with fewer such miles is taken, even if it is much longer. Example: Leggett to Fort Bragg CA goes from 43 to 120 miles and still has about 10 miles over 65 ft.
11. **At most 8 tries** to go around per search (`lengthRounds`).
12. **Temporary limits are left out** (CA-140, 45 ft after a landslide; North Carolina's US 25-70 detour), and so is Virginia's plain "trucks not recommended".

To switch everything off, take `lengths` out of `makeIo` in `truckrouteui.js`. To drop one state, take it out of `SOURCES` and make the list again.

Saved routes stay valid. Only a rig with a kingpin distance gets its routes checked again when that distance changes; a changed trailer length alone isn't noticed until the routes are refreshed.

## Tried on real roads

The demo semi (72 ft, 53 ft trailer, 40 ft KPRA) on the owner's Truck Routes server, 2027-01-01, with and without the list:

| Trip | Without | With |
|---|---|---|
| Sonora to Bridgeport CA | 96.9 mi over CA-108 | 199.3 mi; about 13 miles of CA-49 over 65 ft stay, with a warning |
| Franklin to Brevard NC | 71.4 mi over US-64 | 91.6 mi, no limit broken |
| Auburn to Placerville CA | 26.7 mi over CA-49 | 41.3 mi, no limit broken |
| Leggett to Fort Bragg CA | 43.4 mi | 119.9 mi, with a warning |
| Portland to Medford OR | 272.8 mi | 273.3 mi, off OR-43 |
| Florence to Eugene OR | 68.8 mi | the same road, with a warning for OR-36 |
| Eureka to Redding CA | 146.6 mi | the same road, with a warning for 0.1 mile of CA-44 |
| Sisters to McKenzie Bridge OR, Marion to Tazewell VA, Los Angeles to Sacramento, Richmond to Roanoke, Charlotte to Asheville | | unchanged, no warning |

The demo Ram with its trailer keeps CA-108, as it should. None of this was compared with a driver's experience or tried on a phone.

## Not covered

Local roads, service and terminal access, weight and hazmat limits, states without data, and Google's own line where it differs from the truck line.
