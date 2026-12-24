# Big rigs: crosswind, bridge heights and truck restrictions

Research checked 2026-12-22. Built so far: truck routes, low bridges, drive times and the truck route page (see "Truck route page"). Companion to MILEAGE_VARIABLES.md and ROUTE_ELEVATION.md.

**Scope (owner, 2026-12-22):** ordinary big rigs first; pickups and duallies pulling campers can borrow from big-rig data.
Irregular and oversize loads are out of scope. Trailer height is to be set with a draggable handle in a side view, below
the existing bird's-eye drawing.

## Crosswind

Source: National Research Council Canada, LTR-AL-2015-0272 (2015), 30%-scale wind tunnel, sleeper cab with 53 ft dry van [1].
Drag at each wind angle was read from the vector drawing behind Figure 3.2 and calibrated with the report's two published
wind-averaged values (0.575 sleeper, +0.038 day cab). Treat it as a chart reading, not a table from the authors.

| Wind angle seen by the truck | 0 | 3 | 6 | 9 | 12 degrees |
|---|---|---|---|---|---|
| Drag coefficient, average of both sides | 0.52 | 0.54 | 0.60 | 0.67 | 0.72 |
| Compared with straight ahead | 1.00 | 1.04 | 1.15 | 1.28 | 1.37 |

Worked out from that curve for 65 mph (our calculation). Drag force compared with calm air:

| Wind | Headwind | 45 degrees ahead | From the side | Tailwind |
|---|---|---|---|---|
| 5 mph | +16% | +16% | +10% | -15% |
| 10 mph | +33% | +41% | +29% | -28% |
| 15 mph | +51% | +70% | +44% | -41% |

- Fuel changes less than drag. If air drag is about 55% of the work (an assumption), a 10 mph side wind is about +16% fuel
  and a headwind about +18%.
- **A side wind costs nearly as much as a headwind, and wind at 45 degrees costs more.** Headwind alone isn't enough.
- The data stops at 12 degrees. Results past that (side winds above about 14 mph at 65 mph) hold drag flat at the 12-degree
  value, so they are probably low.
- Other trailers, wind-averaged [1]: 40 ft van -9%, empty 53 ft flatbed about -5%, twin 28 ft vans +13%.
- Forecast wind is measured about 33 ft up in the open. Wind at truck height, near trees or in cuts, is lower. No correction
  has been chosen yet.
- Campers: no measured crosswind curve was found. Using this one is an inference.

## Bridge heights

| Source | What it has | Limits |
|---|---|---|
| US National Bridge Inventory, DOT-hosted copy [2] | 624,193 bridges; 91,866 over a highway, of which 246 have no usable height; 2,647 under 14 ft and 1,455 under 13 ft 6 in. | Copy last edited August 2025. **Railroad bridges can be missing:** nothing is listed within 250 m of the Durham NC "11 foot 8" bridge |
| Same file, bridges with overhead framing | 1,372 with less than 14 ft above their own deck | Separate field (item 53). Built: [LOW_FRAMING.md](LOW_FRAMING.md) |
| US railroad bridges [3] | 69,510 locations, typed above road / rail / water | 2022; **no heights** |
| OpenStreetMap `maxheight` | 517,185 objects worldwide; 1,371 road segments in Alberta | Volunteer data. Comparison with 79 Arkansas bridges under 15 ft was not completed (query servers overloaded) |
| Alberta list [4] | Heights by highway and direction | PDF, March 2019, two- and three-digit highways only, no coordinates |
| Ontario, Quebec, BC | No open height list found in a first search | Not an exhaustive search |

**Railroad bridges:** a list with heights for about a third of them is built but not connected yet; see [RAIL_BRIDGES.md](RAIL_BRIDGES.md).

Legal height without a permit: 4.15 m (13 ft 7 in) in Ontario [5] and Alberta [4]. Many US states use 13 ft 6 in; not checked by state.

Inventory heights are inspection minimums. Repaving, snow and ice reduce them, and the posted sign always wins.

## Roads closed to trucks

No single US or Canada file was found.

- **US National Network** [6]: where large trucks are *allowed*. A federal copy dated 2020 that says it isn't for navigation.
  A road that isn't listed is not necessarily closed.
- **Quebec** [7]: province-wide and current (December 2026 version), about 509,000 road segments, with truck status such as
  forbidden except local delivery, restricted, transit, and night bans.
- **OpenStreetMap `hgv`**: 1.7 million objects worldwide. Coverage by state not measured. ODbL licence.
- **Cities and states** publish their own (for example Washington DC).

**Tested 2026-12-22 (T1).** The public Valhalla server, 80,000 lb rig, car route as the control. OpenStreetMap is good enough for
major roads; the gap is one kind of tag that Valhalla's map builder doesn't read.

- **Avoided:** Hutchinson, Northern State, Southern State, Taconic, Palisades, Saw Mill, Garden State (north) and Belt
  parkways; FDR Drive; Storrow Drive; Lake Shore Drive; I-35E St Paul; Rock Creek and Baltimore-Washington parkways; Natchez
  Trace; CA-110; through trips on Atlanta's I-75/85 and I-20, CA-1 Malibu and CA-2; CA-152 (45 ft).
- **Not tested:** Merritt, George Washington and Blue Ridge parkways (the car route didn't use them either).
- **Missed:** I-580 Oakland (9.1 mi driven), CA-85 (12.5 mi), US-64 near Highlands NC, NM-423 Albuquerque. All are in
  OpenStreetMap as `maxweight:hgv`. Valhalla's graph.lua reads `maxweight`, not `maxweight:hgv` or
  `maxweightrating:hgv`. Truck weight made no difference on I-580 and CA-85.
- **Size of the gap:** about 450 motorway, 210 trunk and 3,100 primary segments with a truck limit under 80,000 lb and no
  `hgv=no` (Overpass, box over the lower 48 that includes some of Canada and Mexico).
- **Fix: in Gasket Truck Routes 0.1.2** (Truck-only limits in VALHALLA_UMBREL.md): those tags and `maxlength:hgv` are read when
  the map is built, and added to maps already installed. No new install is needed. Caltrans' official list agrees on I-580 and CA-85, and is a check for California; CA-175 (39 ft) and
  CA-108 (38 ft kingpin to rear axle) were not found with these tags.
- **Bans by time of day (`hgv:conditional`): not used yet, but the map already has the simple ones.** Valhalla obeys them only when
  the request has a time. Tested on the public server, Glen Cove Road NY (`no @ (21:00-06:00)`): used for 2.6 mi with no time or at
  noon, 0.4 mi at 23:30. On motorway, trunk and primary roads (same box, 2,872 segments with the tag), roughly:
  - 700 are plain times, such as `no @ (19:00-07:00)`. These need only a `date_time` in the phone's request (what is obeyed and what isn't:
    VALHALLA_UMBREL.md). `delivery @` bans came out backwards; fixed in 0.1.2. It should be type 3
    (one fixed time for the whole trip): Valhalla's source shows that types 1 and 2 also switch off the pickup-and-delivery
    limits on trips under 500 km. A long trip needs a time per leg.
  - 1,060 depend on width, such as `no @ (width >= 102")`, many also on trailer length. Valhalla ignores those. The map builder
    could turn them into a width limit.
  - The rest depend on axles, length or weight, or only allow deliveries at some hours. Some could become limits; the others
    need their own rules.

https://dot.ca.gov/programs/traffic-operations/legal-truck-access/restrict-list

## Do pickups with campers follow truck rules?

**Not generally, but "no trailers" rules still apply.**

- Federal safety rules exempt occasional, non-commercial transport of personal property (49 CFR 390.3(f)(3)) [8]. The
  definition of a commercial vehicle covers interstate commerce at 10,001 lb or more combined [9]. States can differ.
- New York State parkways: passenger vehicles towing trailers are not allowed [10]. One regional rule permits RVs in the
  Niagara area, so there are exceptions.
- Connecticut's Merritt and connected parkways: trailers reported as banned; no official page read.
- Garden State Parkway: sources conflict; no official page found.
- Baltimore's Fort McHenry and Harbor tunnels: propane over 10 lb per container is prohibited, at most 10 containers [11].
  Many campers carry larger tanks.
- Height applies to everyone.

So Gasket needs separate answers per rig: commercial truck or not, towing or not, height, length, weight, propane.

## Recommended design

1. Rig profile: class, height (side-view handle), length, weight, propane.
2. Check each planned route against known low bridges and restrictions, and show the ones it hits.
3. **Never say a route is clear.** Say what was checked and what is unknown, including railroad bridges without a height.
4. Avoiding a bridge needs a router that takes truck size. Gasket's routes come from Google's car directions, so at first
   it can warn and offer another route, not guarantee one. Truck routers to evaluate: Valhalla and GraphHopper (open source),
   HERE and TomTom (paid). None has been tested.
5. A wrong match is dangerous both ways: the bridge must be over the road being driven, not the road carried by it.

## Truck routes with Valhalla (tested 2026-12-22)

Decision (owner): run Valhalla on the owner's Umbrel for testing; build truck routes that respect the toll preference and
rebuild them in Google Maps with stops, within Google's limits, always reaching the next fuel stop.

- **Images:** official, amd64 and arm64: `ghcr.io/valhalla/valhalla-scripted` (3.9.3 checked). Nothing to compile. It downloads
  `tile_urls` (space-separated, Geofabrik) and builds into `/custom_files`; port 8002. `build_elevation=True` adds hill data.
- **Map downloads:** Arkansas 0.1 GB, US South 4.2, Midwest 2.6, West 3.5, Northeast 1.8, whole US 12.3, Canada 6.5, North
  America 19.6 GB. Build memory and disk are reported inconsistently: one lower-48 build took 5 h 16 min with 20 GB of memory and
  1 h 30 min with 40 GB. Not measured by us.
- **Low bridge:** Durham NC, 13 ft 6 in truck: the car route passed the "11 foot 8" bridge, the truck route went around it.
- **Speed limits known, share of route miles, truck routes:** Little Rock-Memphis 95%, Dallas-Oklahoma City 97%, Denver-Goodland 95%,
  Harrisburg-Newark 98%, Atlanta-Nashville 97%, US-65 Arkansas 98%, rural Nebraska 99%, Toronto-Ottawa 99%, Sacramento-Reno 99%.
  Motorways 99-100%; the gaps are mostly short city streets (0-55% there). Presence only: whether each limit is correct, or is the
  truck limit where that differs, was not checked. Read with `trace_attributes` (`edge_walk`, `edge.speed_limit`).
- **Tolls:** Harrisburg-Pittsburgh 212 mi / 220 min with 172 toll miles, or 223 / 238 with none; Chicago-Cleveland 348 / 335 with
  328, or 361 / 383 with none. `use_tolls: 0` and `exclude_tolls: true` gave the same routes here; exclude can fail to find any.
- **Rebuilding in Google Maps:** Little Rock-Denver (980 mi): 4 stops were enough for a second Valhalla car route, but real Google strayed
  17 miles near Wichita; one more stop there brought all 77 checked points within 314 ft. In Durham, 4 stops avoided the bridge but
  Google was up to about 1,000 ft off in places. So always compare with Google's own line and repeat.
- **Google Maps link limits:** 9 waypoints. (Google documents 3 for a mobile browser; Gasket opens the Maps app, where 9 works: owner, 2026-12-22.)
- **Public test server** (valhalla1.openstreetmap.de): one request a second, no availability promise, the app must identify itself and must
  not hard-code the address. For testing only.

## Truck routes rebuilt in Google Maps: measured 2026-12-22

Module: `assets/web/truckroute.js` (not loaded by the app yet), test `tests/truck-route.test.js`. Rig used: 13 ft 6 in tall, 102 in wide,
70 ft, 80,000 lb. Google's lines were read with the app's own reader. One run per route, on one evening: traffic can change
Google's choice, so these are examples, not averages.

| Leg | Miles | Stops needed | Largest gap | Limits known |
|---|---|---|---|---|
| Little Rock - Love's, Alma AR | 150 | 1 | 393 ft, in the first quarter mile | 98% |
| Alma - Love's, McPherson KS | 363 | 1 | 62 ft | 97% |
| McPherson - Petro, Colby KS | 233 | 0 | 62 ft | 99.5% |
| Colby - Denver | 234 | 1 | 48 ft | 99% |
| Same trip in five shorter legs (91-265 mi) | 982 | 1, 0, 0, 0, 1 | 393 ft at the start, else 168 ft | 96-99.6% |
| Queens - Stony Brook (truck-banned parkways nearby) | 45 | 3 | 166 ft | 89% |
| Bridgeport - White Plains (Merritt nearby) | 37 | 1 | 50 ft | 86% |
| Harrisburg - Newark, no tolls | 161 | 1 | 109 ft | 98.5% |
| Chicago - Cleveland, no tolls / tolls allowed | 359 / 345 | 3 / 3 | 161 / 157 ft | 79% / 98% |
| Atlanta - Nashville | 254 | 5 (one link) | 51 ft | 97% |
| Dallas - Oklahoma City | 207 | 3, on the third truck route tried | 155 ft | 98% |
| Boston - Cambridge (Storrow nearby) | 4 | 4 | 41 ft | 98% |
| Durham, across the "11 foot 8" bridge (12 ft 4 in in OpenStreetMap) | 3 | 2 | 388 ft, near an end | - |

Durham: Google with no stops passed 4 ft from the bridge; the rebuilt link stayed 768 ft away.

- Most stops are needed in cities, near the start or end. Long interstate stretches needed none.
- **Valhalla hops off the interstate on long truck routes.** McPherson-Colby left I-70 and came straight back on at 17 exits, for
  any rig size; other settings moved the hops around (up to 37 ramp groups) and only `use_truck_route: 1` made them few. Asked for
  about a mile at a time it stays on. The module asks again for just those stretches; a detour the router repeats is kept. Before
  this, that leg couldn't be matched at all.
- **Sometimes no stop can help.** In Dallas, Google won't go straight from Canton St onto the I-30 West ramp at Akard St;
  OpenStreetMap has no such rule. Asking the truck router to leave that road out worked.
- Public server limits met: 10 points per truck request, 1,000 km per road lookup.
- Differences within 1,000 ft of a leg's start or end are reported but do not fail the match.
- Not caught: a parallel road less than about 165 ft away going the same way, such as a close frontage road.

## The owner's Umbrel, Arkansas map with hills (tested 2026-12-22)

From this PC through the companion over https. Status, wrong token (401), off-map trip (422) and tools/valhalla-planner-check.js all passed.
Six routes of 82-258 mi took 0.15-0.6 s, plus 0.16-0.34 s for road details.

- **Low bridges: most heights are missing from the map.** Of 79 Arkansas bridges the federal inventory lists under 15 ft, a road crossing
  beneath could be confirmed in the map for 31. A truck 10 cm taller than the listed clearance (or 13 ft 6 in, if more) was kept from only 2 of
  those 31. Two were under 13 ft 6 in (County Road 3173 under I-40; East 2nd Avenue under US 65B, Pine Bluff): neither height was known. The
  other 48 were not testable this way, including 10 listed under about 14 ft. A matched crossing can be a neighboring bridge (La Harpe Blvd
  matched Broadway, not Arch Street).
- **Fix that works: send the federal list's low bridges as `exclude_locations`.** With the point exactly at the crossing, 12 of 31 routes still
  went under (probably snapped to the road above). Moved 20 m along the lower road, none did: 26 went around, 5 found no route
  between my close-in test points. Limit 50 per request, so only bridges near the route and lower than the rig.
- **Speed limits known:** Little Rock-Texarkana 98%, Little Rock-West Memphis 93%, Fort Smith-Bentonville 96%, Harrison-Conway 98%,
  Jonesboro-El Dorado 63%, Mena-Hot Springs 16%. Rural state highways can be mostly missing.
- **Hills:** present on every route, but the steepest values (24-28%) are not believable for these roads; smooth them before using them for fuel.
- **Alternates:** 0 on three of the six, 1 on one, 2 on two. It depends on the trip.

### Compared with the public Valhalla server (same requests, 2026-12-22)

- **Our travel times are too long: a fault in our setup. Fixed in Gasket Truck Routes 0.1.1** (see VALHALLA_UMBREL.md); maps from 0.1.0 must be installed again. Same six trips, Umbrel / public minutes: 153/141, 142/129, 94/82, 175/113, 325/251,
  145/93. Rural US highways get 62 km/h (39 mph) on the Umbrel and 60 mph on the public server. Cause: `trace_attributes` reports no country or
  state on the Arkansas-only map (public: US, Arkansas), so default_speeds.json's no-country row (99/62/51 km/h) is used instead of
  Arkansas' (109/97/81). A one-state extract probably lacks the complete US border. It also changes routes: Jonesboro-El Dorado was 258 mi
  against 246. The Northeast extract had the same fault (171 minutes against 164). The North America file lacks the US border
  around the far islands, so it would have too.
- **Neither server uses the posted limit for its speed:** 60 mph on the public server where the limit is 45 or 55.
- **Low bridges: same gap.** 28 of 31 went under on both, 2 avoided on both, 1 (tagged `maxheight=below_default`) avoided only by the public
  server, possibly just from its different speeds. In OpenStreetMap only 2 of the 31 roads have a height in feet.
- **Speed limits:** same coverage where the route was the same. Of the 120 longest stretches with none, 1 has a maxspeed tag in OpenStreetMap.
- **Hills:** the same unbelievable grades (up to 32%) on both, so it is the hill data, not our build.

## Truck route page: bridges, times and hills (2026-12-22)

Since then the trip itself is planned on truck roads from the Route step, and this page makes the links along them:
[TRUCK_ROUTE_STEP.md](TRUCK_ROUTE_STEP.md).

**Where.** Departure step, on a gas or diesel trip, when `Rig.needsTruckRoute` says so: a trailer hooked up in tow mode, or a
motorhome, box truck or semi. Nothing is asked until the
driver taps Find truck route. Files: truckrouteui.js, truckroute.js, lowbridges.js, truckdrive.js; tests truck-route,
low-bridges, truck-drive, truck-route-ui.

**Bridge list.** National Bridge Inventory, copy last edited 2025-08-11, corrected with the 2026 file and state lists ([BRIDGE_UPDATES.md](BRIDGE_UPDATES.md)): 19,609 bridges over a road listed under 15 ft 1 in,
made by tools/gen-low-bridges.js. With 2,620 bridges whose own framing is low above their deck ([LOW_FRAMING.md](LOW_FRAMING.md)) it ships in the app (991 KB) because it's small enough not to need a
download, and is loaded only when a truck route is searched for. It has no heights for railroad bridges (they have their own list: [RAIL_BRIDGES.md](RAIL_BRIDGES.md)) and doesn't cover
Canada. The rig plus 3 in must fit. Two excluded points go on the lower road, 20 m either side of the crossing; at most 50
are sent (nearest to the trip first), and the finished route is always checked against the whole list. When the list names
another road but the route runs straight through the spot, it goes around if that costs under 10 mi or 5%, else it warns.

When it can only warn, the page has a red alert above the distance and above that leg's link, the Departure tile says so, and
the link asks before opening Google Maps (Go back / Open anyway).

On such a trip, every control that opens car directions asks first, every time (Open or Plan a
truck route / Use car directions): Open in Google Maps, Directions by leg or individual stop (once, when the list opens), a
fuel stop's Navigate and the top-up's Navigate. Shared trip text has a line saying its directions are for a car.

**Bridge check, live.** 21 Arkansas-area crossings whose place was confirmed in OpenStreetMap, each with a short trip routed
through it by the public Valhalla server. 20 plain truck routes went under; with the list, 11 went around, 4 had no
way around (said so) and 5 still went under with a warning, because the list names the lower road differently and going
around cost too much or wasn't possible. None went under without a word. One trip had no truck route at all. A Pennsylvania
sample had only 2 confirmed crossings: one went around, one was warned about. Google was a stand-in in this check.

**Whole legs, live** (13 ft 6 in, 80,000 lb, 65 mph top speed; public Valhalla, Google's page, afternoon of 2026-12-22):

| Leg | Miles | Added stops | Our minutes | Google's minutes |
|---|---|---|---|---|
| Little Rock to Alma AR | 150 | 1 | 143 | 128 |
| Alma to McPherson KS | 363 | 1 | 346 | 334 |
| McPherson to Colby KS | 233 | 0 | 219 | 192 |
| Colby to Denver | 234 | 1 | 223 | 201 |
| Dallas to Oklahoma City | 207 | 3 | 198 | 186 |
| Harrisburg to Newark, no tolls | 161 | 1 | 161 | 161 |
| Atlanta to Nashville | 254 | 5 | 253 | 281 |
| Chicago to Cleveland, no tolls | 371 | 2 | 400 | 407 |
| Chicago to Cleveland, tolls | 345 | 3 | 343 | 319 |
| Jonesboro to El Dorado AR | 246 | 3 | 253 | 278 |
| Harrison to Conway AR | 109 | 2 | 126 | 132 |
| Bridgeport to White Plains | 37 | 1 | 46 | 60 |
| Queens to Stony Brook | 49 | 6 | 71 | 113 |
| Boston to Cambridge | 3.6 | 4 | 13 | 28 |

Google's minutes are for a car and may include traffic. Ours, here without traffic, are longer on fast Interstates (65 mph
limit) and too short in big cities; see the next part. The 0.8 factor on built-up streets is an estimate.
Chicago to Cleveland without tolls went under Locust Road over US 20/31 (13 ft 8 in) until the list steered it off.

**Why city times are short (T2, tested 2026-12-22): traffic.** Google's forecast on the same roads, in pieces cut from the truck
route, for Wednesday 2027-01-13 (car speeds):

| Trip | Truck route without traffic (Valhalla) | Google 3 AM | 2 PM | 5 PM |
|---|---|---|---|---|
| Queens to Stony Brook | 70 | 58 | 79 | 114 |
| Bridgeport to White Plains | 43 | 41 | 49 | 54 |
| Boston to Cambridge | 14 | 14 | 22 | 29 |

With empty roads ours is as long as Google's or longer, so only traffic was missing.

**Traffic and departure time (T2, built 2026-12-22).** `TruckDrive.traffic` in truckdrive.js; the page passes in the trip's own
forecast reader (Google, or HERE when chosen) and follows its Forecast traffic setting.

    truck's time = its own time without traffic + (forecast at that hour - the same source's quiet time, same stretch)

Each leg starts when the one before it ends, plus the minutes at the pump, and no earlier than a rest stop or window in the
plan lets you leave. Google is read between the link's added stops. A piece it follows for less than 80% is read again in 5-mile
pieces, because when the truck's road is jammed Google's forecast takes another road. Where nothing can be read, the time stays as
it was and the page says for how many miles. With traffic off, no forecast is read.

Live, leaving Wednesday 2027-01-13, 13 ft 6 in, 80,000 lb, no tolls, 65 mph (public Valhalla, Google's forecasts), minutes:

| Trip | Miles | Without traffic | 3 AM | 8 AM | 2 PM | 5 PM | Google's car time, 5 PM |
|---|---|---|---|---|---|---|---|
| Queens to Stony Brook | 44.5 | 61 | 61 | 85 | 85 | 110 | 109 |
| Bridgeport to White Plains | 37 | 44 | 44 | 89 | 53 | 60 | 57 |
| Boston to Cambridge | 3.7 | 13 | 13 | 22 | 22 | 25 | 29 |
| Harrison to Conway AR | 109 | 126 | 126 | 128 | 131 | 130 | 131 |

| Long leg | Miles | Without traffic | 8 AM | 3 PM | Google's car time, 8 AM and 3 PM | Forecast reads, 8 AM then 3 PM |
|---|---|---|---|---|---|---|
| Chicago to Cleveland, no tolls | 359 | 398 | 421 | 449 | 411, 439 | 45, 31 |
| Atlanta to Nashville | 254 | 254 | 270 | 284 | 268, 280 | 72, 35 |

Traffic was known for every mile. This compares with Google's car forecast, not with a real truck's drive.

Assumptions, all ours; correct them here and at `TRAFFIC` in truckdrive.js:

1. 3 AM is an empty road (`QUIET_HOUR`). If roads are busy or being repaired then, delays come out too short. It is read for the
   next 3 AM after the leg starts, so usually the following day.
2. A truck loses the same minutes as a car. On an open highway cars slow from above 65 mph, so the truck's delay is somewhat too long.
3. A leg's delay is never below zero.
4. Within a leg the clock runs at the car's pace, so on a long leg the last hours are read up to about 25 minutes early.
5. A piece is weak below 80% (`WEAK`), is split into 5-mile pieces (`SPLIT_MI`), at most 20 more per link (`SPLIT_MOST`), once.
6. Minutes at the pump are the trip's own setting. The place where two links of one leg meet counts as no stop.
7. The choice between toll and toll-free routes, and between alternates, still uses times without traffic.
8. A place whose time zone isn't known uses the phone's.
9. A saved route is marked out of date when the departure moved more than 10 minutes (60 when leaving now), or when Forecast
   traffic was switched. The time doesn't change by itself.

**Truck bans by time of day.** Every request to Valhalla carries the leg's start as `date_time` type 3, local time. Checked on the
public server on Glen Cove Road NY (`no @ (21:00-06:00)`, a stretch of a few hundred feet at 40.742, -73.617): used at noon,
avoided at 23:30, also with excluded locations, alternates, heights, toll-free and stops on the way. Type 1 returned no
alternates. The road lookup needs no time. Which tags are obeyed is in VALHALLA_UMBREL.md.

10. One moment counts for the whole leg: its start. A road that closes later on the way isn't noticed; the page says so.
11. If no route exists at that hour but one does without a time, the page says the way is closed to trucks then and asks for another
    departure time. It never shows the closed route.
12. Valhalla reads `delivery @ (hours)` backwards (seen in Quebec), so it may go around a road that is open at that hour. It isn't
    worse than before inside the hours: those bans were ignored.

**Hills.** Raw grades reached 35%; after cleaning, the steepest was 8.3% (Harrison to Conway). Not used for fuel.

**Not tested.** The owner's Umbrel, a phone, and Garage's rig sizes together with this page.

## Engine map for the owner's test truck

EPA hosts a fuel map for the GM 3.0L Duramax (Argonne / SwRI simulation, 2023) [12], plus a Ford 7.3L gas map. In a rough
model with the EPA coast-down numbers in MILEAGE_VARIABLES.md, 7,000 lb and an assumed 2.0 m2 of added trailer drag, 65 mph:
75 mph +23% fuel, 55 mph -22%, 3% climb +70%, 2,000 lb more +4% on the flat, best four gears within 1%. Gear ratios, axle ratio,
tire size and trailer drag were assumed, and the model reads high (36 mpg at 65 mph with no trailer).

A light caravan (area facing the wind up from 2.27 to 5.32 m2) raised one car's fuel use 117% at 56 mph [13].

**App gap:** gas and diesel trip plans use the same mpg for every speed above 55 mph (`gpmAt` in trip.js, also traffic.js).

## How rig sizes are rounded

Read in Valhalla 3.9.3 (`graph.lua`, `pbfgraphparser.cc`, `graphenhancer.cc`, `truckcost.cc`), 2026-12-23. A truck passes a limit when its size is equal or
smaller. Signs are stored in whole centimeters or hundredths of a ton, so the rig has to be rounded the same way.

**Owner's decision, 2026-12-23: no size is rounded up any more, height included.** ("stop having it round dimensions up, it's evidently pretty consequential.")

| Size | How Valhalla stores a sign | Before | Now |
|---|---|---|---|
| Width 8 ft 6 in | nearest centimeter, 2.59 | 2.60, refused at every such sign | 2.59 |
| Length 53 ft, 65 ft | nearest centimeter, 16.15 and 19.81 | 16.16 and 19.82, refused | 16.15 and 19.81 |
| Weight 80,000 lb or 40 tons | tons times 0.907 (not 0.90718), 36.28 | 36.29, refused | 36.28 |
| Height 13 ft 6 in | nearest centimeter, 4.11 | 4.12, refused | 4.11 |

- A rig exactly at a signed limit passes. One that is an inch or 100 lb over is refused. Tests check every inch of width and height, every foot of length and every 100 lb.
- Sending the exact size (2.5908 m) isn't enough: it is more than the stored 2.59.
- A 13 ft 6 in rig may now be sent under a sign of exactly 13 ft 6 in. The low bridge and railroad lists still keep their own 3 in margin; that isn't rounding.
- The low bridge list has whole centimeters, and the height needed was compared in full: 13 ft 9 in is 419 in the list and 419.1 needed. So 184 bridges listed at exactly 13 ft 9 in were refused to a 13 ft 6 in rig. Both sides are now rounded the same way. In New York this closed I-87 at the Grand Concourse, and with I-95 at Jerome Avenue (13 ft 3 in, really too low) it left Jersey City - Hunts Point only a 325 mile way around without tolls.
- Checked on the public server at the George Washington Bridge: width 2.59 gives 2.6 miles, 2.60 gives 40.6; weight 22.68 gives 2.6, 22.69 gives 40.6.
- Buses use the same sizes. The Lincoln Tunnel is signed 8 ft 6 in: on the public server a 45 ft coach gets 4.3 miles at 2.59 and 60.1 at 2.60, and its weight or length changes nothing.

## Sources

1. https://comt.ca/english/programs/trucking/Environment/TCNRC%20Aerodynamic%20Efficiency%20Reports.pdf
2. https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0 (item 54A = H, 54B in meters)
3. https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_Railroad_Bridges/FeatureServer/0
4. https://open.alberta.ca/dataset/vertical-bridge-clearances
5. https://www.ontario.ca/document/official-ministry-transportation-mto-truck-handbook/clearances (read as a search summary)
6. https://geodata.bts.gov/content/11afa310f2f442a5abaf92ca29fcd65d (read as a search summary)
7. https://ws.mapserver.transports.gouv.qc.ca/donnees/geomatique/aq_camion.csv
8. https://www.law.cornell.edu/cfr/text/49/390.3
9. https://www.law.cornell.edu/cfr/text/49/390.5
10. https://dot.ny.gov/divisions/operations/traffic/tsmo/parkways
11. https://www.mdta.maryland.gov/TunnelRestrictionsAndVehiclePermits
12. https://www.epa.gov/vehicle-and-fuel-emissions-testing/combining-data-complete-engine-alpha-maps
13. https://www.iitf.lbtu.lv/conference/proceedings2025/Papers/TF083.pdf
