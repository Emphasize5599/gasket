# Big rigs: crosswind, bridge heights and truck restrictions

Research checked 2026-12-22. Nothing here is built yet. Companion to MILEAGE_VARIABLES.md and ROUTE_ELEVATION.md.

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
| Same file, bridges with overhead framing | 1,372 with less than 14 ft above their own deck | Separate field (item 53) |
| US railroad bridges [3] | 69,510 locations, typed above road / rail / water | 2022; **no heights** |
| OpenStreetMap `maxheight` | 517,185 objects worldwide; 1,371 road segments in Alberta | Volunteer data. Comparison with 79 Arkansas bridges under 15 ft was not completed (query servers overloaded) |
| Alberta list [4] | Heights by highway and direction | PDF, March 2019, two- and three-digit highways only, no coordinates |
| Ontario, Quebec, BC | No open height list found in a first search | Not an exhaustive search |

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
- **Google Maps link limits:** 9 waypoints, 3 in a mobile browser.
- **Public test server** (valhalla1.openstreetmap.de): one request a second, no availability promise, the app must identify itself and must
  not hard-code the address. For testing only.

## Engine map for the owner's test truck

EPA hosts a fuel map for the GM 3.0L Duramax (Argonne / SwRI simulation, 2023) [12], plus a Ford 7.3L gas map. In a rough
model with the EPA coast-down numbers in MILEAGE_VARIABLES.md, 7,000 lb and an assumed 2.0 m2 of added trailer drag, 65 mph:
75 mph +23% fuel, 55 mph -22%, 3% climb +70%, 2,000 lb more +4% on the flat, best four gears within 1%. Gear ratios, axle ratio,
tire size and trailer drag were assumed, and the model reads high (36 mpg at 65 mph with no trailer).

A light caravan (area facing the wind up from 2.27 to 5.32 m2) raised one car's fuel use 117% at 56 mph [13].

**App gap:** gas and diesel trip plans use the same mpg for every speed above 55 mph (`gpmAt` in trip.js, also traffic.js).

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
