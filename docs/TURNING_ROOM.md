# Turning room for long rigs (TODO T26)

Part A, made 2027-01-01: length, trailer and kingpin limits that states publish. Part B, tight turns on the planned route: the calculation and a trial on aerial photos, at the end of this page. The app does not use part B yet.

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

# Part B: tight turns on the planned route

State on 2027-01-01: a calculation (`assets/web/turnroom.js`, tested by `tests/turn-room.test.js`) and a trial. Nothing here is loaded by the app.

## How much road a rig sweeps

`TurnRoom.sweep()` moves the front axle along the turn in small steps and pulls each following axle after it, without slip, as at walking speed. The result is compared with Table 5 of the Transportation Research Board's CTBSSP Synthesis 3 (90 degree turns of 50, 75, 100 and 150 ft):

- WB-62 and WB-67 semis: within 0.15 ft, when the tractor wheelbase is 19.5 ft. With the 21.6 ft of the report's own Table 2 the result is up to 0.6 ft larger. Why isn't known.
- Three-axle truck: within 0.15 ft. Two-axle truck: within 0.35 ft.

A rig without a wheelbase or a kingpin distance gets no answer, never a guess. The turning center of an axle group is taken as its middle.

The demo semi needs 29 ft in a 180 degree turn of 50 ft radius, 22 ft at 75 ft, 18 ft at 100 ft and 15 ft at 150 ft.

## Tight places on the test trips

`TurnRoom.places()` finds bends of 60 degrees or more; 130 or more is called a hairpin. 59 test trips (5,889 miles) have 357, about 6 each. The roads' names and kinds come from the router:

| | Within half a mile of the start or end | On the way |
|---|---|---|
| Turn with a small road | 92 | 24 |
| Turn between main roads | 42 | 70 |
| Ramp or slip lane | 12 | 88 |
| Hairpin | 10 | 17 |
| Bend in one road | 2 | 0 |
| All | 158 | 199 |

**Hairpins.** This table was made before `places()` knew where a route changes road, and 27 places counted as hairpins. Three were looked at on photos and none was one bend: I-35 at a frontage road is a wide junction, SR 13 in Ohio is a turn across a divided highway, and I-70 at MO J is two turns. `places()` now takes the router's turns: two turns close together are two places, and a turn at a junction is never called a hairpin. A router's turn counts as a junction when the road bends 45 degrees or more within 30 ft of it, so the exit onto a loop ramp doesn't (our own numbers). With that, 4 hairpins are left of 358 places. Those 4 weren't looked at.

On roads with real hairpins nearly all stay (radii come from the map line and weren't checked on photos):

| Road | Tight places | Hairpins |
|---|---|---|
| US-550 Ouray to Silverton, 23 mi | 13 | 9 |
| US-250 Monterey to Staunton, 43 mi | 18 | 9 |
| AZ-89A Jerome to Prescott, 29 mi | 26 | 12 |
| CA-108 Sonora Pass, 44 mi | 25 | 8 |
| Orr Springs Road and Comptche Ukiah Road, 48 mi | 54 | 12 |
| US-101 Leggett to Willits, 43 mi, for comparison | 2 | 0 |
| Auburn Folsom Road, 17 mi | 4 | 0 |

On Orr Springs and Comptche Ukiah Roads the demo semi sweeps more than 12 ft, a usual lane, in 50 places, more than 20 ft in 9 and more than 24 ft in 4; the widest is 33 ft. So the count tells a twisty county road from a main road. Auburn Folsom Road isn't twisty: this check says nothing against it.

### What to check near a start or end

1. The turns with a small road (92 of 158): the narrowest pavement and the smallest curbs.
2. Hairpins and turns around a median (10).
3. Turns between main roads (42), only when one of them has a single lane each way.
4. Ramps and slip lanes (12) last: they are built for trucks more often than not. That is an assumption.

Not covered: the driveway or gate itself. The map line ends at the road.

## Trial: 20 corners on aerial photos

Photos, fetched one at a time, 80 m square:

- Connecticut `Ortho_2023` (UConn CTECO), spring 2023, 7.6 cm pixels, CC0 according to its catalog page. 11 corners.
- USGS The National Map, NAIP. Photos 1 and 3 come from `USGSNAIPPlus` (30 cm), the other 18 from `USGSNAIPImagery`, because the first stopped answering. Photos 12 to 18 and 20 look coarser than 30 cm; the service didn't say how coarse. 20 corners, 11 of them the Connecticut ones.

### How many could be read

| | Connecticut | USGS |
|---|---|---|
| Curb readable | 11 of 11, two of them in building shadow and only after brightening | 13 of 20 |
| Only partly | | 2 (a tree, a building's shadow) |
| Not readable | 0 | 4 (1 behind a leaning building, 3 too pale or blurred) |
| No inside curb in this turn | | 1 |

No Connecticut curb was hidden by a tree: the photos are from spring, before the leaves. Not every readable corner was measured: in Connecticut 8 of 11, because 7, 10 and 11 are left turns across an open junction, where the inside curb isn't the limit.

### How exact

Five corners were measured in both kinds of photo, and six Connecticut and five USGS corners twice. One reader (Claude) did all of it by eye and knew the earlier numbers, so the real error may be larger. Nothing was compared with a measurement on the ground.

- **The curb radius is not usable.** The same curb gave 19 and 40 ft, 42 and 67, 47 and 32, all on the sharp photos. A curb is often not one circle, and the answer depends on which points are picked.
- **The line of the curb is.** Read twice, it moved 1 ft in the middle case and 4.5 ft at worst (18 points, Connecticut), 0.8 and 2.9 ft (15 points, USGS). Between the two kinds of photo: 1.5 and 4.1 ft (26 points), which includes how far the photos are shifted against each other.
- So any answer from a photo needs about 5 ft to spare. Road widths were read only once and have no error figure.

### What that means for a semi

Spare room in the middle of a 90 degree turn when the demo semi uses the whole width of both roads (`width / cos(45°) + (curb radius - 45.5) x 0.414`, less the 25.5 ft it sweeps), for curb radii of 10, 25 and 40 ft:

| Both roads | 10 ft | 25 ft | 40 ft |
|---|---|---|---|
| 20 ft wide | -12 | -6 | 1 |
| 24 ft | -6 | 0 | 6 |
| 28 ft | -1 | 6 | 12 |
| 32 ft | 5 | 11 | 18 |
| 40 ft | 16 | 23 | 29 |

With 5 ft of error a photo can settle the top left and the bottom right, and not the middle, which is the ordinary two-lane road. This simple formula is ours, for equal widths, and hasn't been checked against a published one.

### At scale

- Connecticut answered in 0.4 to 0.9 s a photo. USGS took 1 to 22 s, with refusals (502) and timeouts after a minute the same evening. A photo is 60 to 140 KB, so 6 corners are under 1 MB, but on USGS can take from seconds to minutes.
- Other states' winter photos weren't looked for: each has its own service and terms.
- Every curb was read by eye. Reading them by program wasn't tried, and is the large unknown.

## Proposed design (waiting for a decision)

1. **Hairpins and tight bends, from the map line.** Work out the swept width for the rig. Say "Your rig needs about 29 ft of road in this bend", as a note. No photo needed.
2. **Corners: show, don't judge.** For the few worst turns (order above), a page with the public aerial photo and the rig's own path drawn on it to scale. The driver sees whether it clears the curb, can move the path, and answers Fits / Doesn't fit / Not sure. One photo per corner, only when the page is opened.
3. **Remember the answer** for that corner and that rig or a smaller one. "Doesn't fit" then prefers another route when a similar one exists.
4. **Not proposed:** reading curbs automatically, or a warning from a measured corner. The error is as large as the room in question.

An estimate never closes a road. Nothing needs a map to be installed again. To undo part B today, delete `turnroom.js` and its test.
