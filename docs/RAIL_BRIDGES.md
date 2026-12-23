# Railroad bridges over roads (T14)

Built 2026-12-22 on branch brands/rail-bridges. **Not connected to truck routes yet**, and nothing here was checked on a phone or by
driving. Files: tools/gen-rail-bridges.js, assets/web/railbridges-data.js (763 KB, 301 KB compressed; the road bridge list is 337 KB
compressed), assets/web/railbridges.js, tests/rail-bridges.test.js.

## Short answer

- **No source has a height for every railroad bridge. The best one, OpenStreetMap, has places for most and heights for about a third.**
- US list: 24,841 bridges. 7,613 have a height (31%); 17,228 don't, and 831 of those are over an interstate.
- About 1 in 6 railroad-over-road crossings in the federal list has no mapped bridge within 150 m, so the list is incomplete.
- **Never say a route is clear of railroad bridges.**

## The owner's rule (2026-12-22)

Needed height = the rig plus 3 in, as for road bridges.

| Height known? | Road | Result |
|---|---|---|
| Yes, it fits | any | allowed |
| Yes, it doesn't fit | any, interstates too | avoid |
| No | interstate | allowed |
| No | any other | avoid |

## How complete the heights are (US)

"Too low" is for a 13 ft 6 in rig plus 3 in, and counts only bridges with a known height. Low bridges get signs more often than high ones,
so the real share among unknown bridges is probably smaller. Train lines (subway, light rail, tram) are left out of the road rows.

| Road beneath | Bridges | Height known | Of those, too low | Unknown, not interstate |
|---|---|---|---|---|
| Freeway (interstates included) | 1,705 | 392 | 2% | 615 |
| Freeway ramp | 650 | 109 | 1% | 541 |
| Trunk (many US highways) | 976 | 338 | 18% | 638 |
| Primary | 3,056 | 1,281 | 33% | 1,775 |
| Secondary | 3,467 | 1,582 | 47% | 1,885 |
| Tertiary | 3,140 | 1,454 | 74% | 1,686 |
| Residential | 3,832 | 1,495 | 88% | 2,337 |
| Train lines, any road | 5,965 | 677 | 68% | 5,155 |

## Sources

| Source | Licence | Date | What it has | Used for |
|---|---|---|---|---|
| OpenStreetMap, read through QLever [1] | ODbL 1.0: credit, and share this part of the file under the same licence | Read 2026-12-22 | 53,913 track-over-road crossings in North America, merged into 28,288 bridges | Places, road names, most heights |
| Illinois DOT vertical clearance [2] | CC BY-SA 2.0 | Item changed 2023-11 | 8,819 rows for all structures; measured, state roads | Heights |
| Washington State DOT vertical clearances [3] | No reuse ban found; "for planning use only", no warranty | Read 2026-12-22 | 2,958 rows, 142 of them under a railroad | Heights |
| National Bridge Inventory [4] | Public domain | Edited 2025-08-11 | Only 73 railroad bridges over a road, 72 with a height | Heights |
| FRA crossing inventory [5] | Public domain | Updated 2026-12-22 | 24,826 "railroad over" records, open and closed; **no clearance field** | Places missing from the map |
| NTAD railroad bridges [6] | Public domain | 2022 | 17,032 above a road; **no heights** | Checked only |
| Colorado DOT clearances [7] | State terms not read | Data from 2019 | 85 railroad rows | Checked only |
| Texas DOT clearances [8] | **Copying to others is prohibited** | 2025-01 | Ranges only | Not used |
| Oklahoma DOT bridges [9] | "Authorized reference use only" | 2026-12 | 62 railroad bridges, some heights | Not used |

The three used parts (map, state heights, federal places) are kept separate in the file, because share-alike licences may not mix. They are
joined only when the app opens the file. This is a careful reading, not legal advice.

Looked at without finding railroad heights: Massachusetts, Kansas, North Carolina, Pennsylvania's low bridge list, a 2008 railroad bridge layer
(79 heights). Other states weren't searched one by one.

**Canada (left for later, as the owner said).** The map has 3,447 bridges outside the US outlines, mostly Canada, 531 with a height (15%).
Alberta has a PDF from March 2019 without coordinates. Quebec's structure file has only a few railroad bridges and no height
field. A search of Ontario's and BC's data sites found nothing. The generator already reads the Canadian bridges; it just doesn't ship them.

## Checks against second sources

- **Heights.** 336 bridges had a height both on the map and in a state or federal list: 263 (78%) within 3 in, 62 (18%) lower on the map,
  11 (3%) higher on the map. For 5 of those 11 the map says a 13 ft 6 in rig fits and the other list says it doesn't. Gasket uses the lower.
- **State lists add** heights to 396 bridges the map had none for.
- **Places.** Of 12,728 open public "railroad over" records with a surveyed position, 10,135 (80%) have a listed bridge within 60 m.
- **Direction.** 272 of 16,954 "railroad under" records are also within 60 m of a listed bridge. Some are stacked junctions; at least one is a
  federal mistake (Dike Access Road, Washington: the state lists the railroad above). The rest weren't looked at.
- The Durham NC "11 foot 8" bridge is in the list at 12 ft 4 in, its height today.

## Assumptions

1. A railroad is over a road when the map says the track is on a bridge there, the lines cross without sharing a point, and the track's layer is
   above the road's. No layer given means 1 for a bridge, -1 for a tunnel, else 0.
2. Train lines (subway, light rail, tram) count as railroad bridges.
3. Tracks marked abandoned or disused count if the map still says there's a bridge. Some may be gone or carry a trail.
4. Tracks over the same road within 60 m, in line with it, are one bridge. The lowest posted height counts. Each side of a divided road is separate.
5. A height tag on the piece of road under the bridge belongs to that bridge. It can belong to another one on the same piece; then it's too low, not too high.
6. "default", "none" and similar mean unknown. For 981 unknown bridges the mapper said there is no height sign.
7. **Illinois freeways tagged exactly 13'6" are treated as unknown.** Chicago's freeways carry that tag from end to end. It is the legal height, not a
   bridge height: Illinois DOT measures the same railroad bridges at 14 ft 3 in to 31 ft. Other states weren't checked for the same habit.
8. Interstate means the map calls the road a motorway and its number starts with I, or the route's own road name does. Ramps are not the interstate.
   The federal list's road class isn't used: it calls US 96 in Texas an interstate.
9. Private roads and roads closed to trucks are left out. Parking and service roads are kept.
10. A bridge known to be 15 ft 1 in or higher isn't shipped, so a taller rig needs a warning, as with lowbridges.js.
11. Places known only from the federal list (2,326) never block a road. Their position is rough; they are reported as "look at this" when the road name matches.
12. US means inside the app's state outlines plus about 1.5 km, so a few bridges just across the border are included.
13. A route goes under a bridge when it passes within 12 m along the road's direction, or within 30 m with the same road name. Tested on made-up roads, and
    used on the live routes below, but not checked one bridge at a time.

## What the rule does to real truck routes

Public Valhalla server, 2026-12-22, one request a second. Rig 13 ft 6 in, 80,000 lb, 70 ft, city center to city center. Each bridge to avoid becomes two excluded
points (20 m before and after); the route is asked for again up to 10 times. Google and the road bridge list were not part of this test.

**Ordinary long trips: 5 of 16 changed.** The other 11 met none: Little Rock-Texarkana, Harrisburg-Newark, Kansas City-Omaha, Roanoke-Pittsburgh,
Memphis-Birmingham, Denver-Albuquerque, Spokane-Seattle, Jonesboro-El Dorado, Charleston WV-Roanoke, Lubbock-Dallas, Joplin-Fort Smith.

| Trip | Miles | Unknown bridges at first | Excluded points | Added | If freeways and ramps were allowed |
|---|---|---|---|---|---|
| Chicago - Cleveland | 345 | 2 | 6 | **no way left to the end point** | the same |
| Atlanta - Nashville | 254 | 3 | 26 | 2 min | the same |
| Dallas - Amarillo | 362 | 5 | 22 | 11.6 mi, 8 min | 8.8 mi, 7 min |
| Williamsport - Buffalo | 210 | 2 | 4 | 1.5 mi, 6 min | the same |
| Springfield IL - Cincinnati | 321 | 2 | 8 | 1 min | 0 |

**Town and city trips: 5 of 10 changed.** No bridges on Boston-Worcester, Scranton-Binghamton, Toledo-Lima, Harrison-Conway or Galesburg-Peoria.

| Trip | Miles | Unknown / too low at first | Excluded points | Added | If freeways and ramps were allowed |
|---|---|---|---|---|---|
| Queens - Stony Brook | 45 | 1 / 0 | 2 | 1.3 mi, 1 min | the same |
| Bronx - Newark | 86 | 1 / 0 | 8 | 3 min | 5.7 mi, 6 min |
| Philadelphia - Trenton | 34 | 1 / 0 | 16 | 6.1 mi, 11 min | 0 |
| Cicero IL - Gary | 35 | 2 / 3 | 12 | 10.2 mi, 14 min | the same |
| Altoona - Johnstown PA | 48 | 2 / 0 | 8 | 6.6 mi, 18 min | 0 |

**The same 16 long trips kept off interstates** (to test US highways through towns): 11 of 16 changed.

| Trip | Miles | Unknown / too low at first | Excluded points | Change | If freeways and ramps were allowed |
|---|---|---|---|---|---|
| Chicago - Cleveland | 375 | 12 / 2 | 48 | **no way left** | **no way left** |
| Harrisburg - Newark | 230 | 2 / 2 | 8 | +0.7 mi, +2 min | not run |
| Atlanta - Nashville | 314 | 6 / 0 | 24 | +7.7 mi, +19 min | +7 mi, +18 min |
| Dallas - Amarillo | 474 | 3 / 0 | 6 | +1.8 mi, +4 min | -1.7 mi, -3 min |
| Roanoke - Pittsburgh | 342 | 5 / 1 | 44 | +26.9 mi, +40 min | +13.9 mi, +12 min |
| Memphis - Birmingham | 282 | 3 / 0 | 10 | +38.8 mi, +40 min | +38.8 mi, +40 min |
| Denver - Albuquerque | 682 | 3 / 0 | 6 | -42.7 mi, -52 min | -42.7 mi, -52 min |
| Spokane - Seattle | 398 | 2 / 1 | 14 | +1.1 mi, 0 min | not run |
| Williamsport - Buffalo | 214 | 3 / 0 | 24 | +32.8 mi, +51 min | +31.8 mi, +52 min |
| Springfield IL - Cincinnati | 359 | 3 / 1 | 40 | -9.1 mi, -8 min | not run |
| Lubbock - Dallas | 384 | 2 / 0 | 4 | -30.9 mi, -35 min | 0 mi, 0 min |

The long trips' main columns were measured with a slightly older list that lost up to an inch, so a bridge posted at exactly 13 ft 9 in counted as too low
(at least one on Chicago - Cleveland off interstates). The last column and the city trips' last column used the final heights.

Reading these numbers: the router makes odd choices between requests, so small differences, and the trips that got shorter, are noise from the router and not a gain.
City centers are harder than truck stops. 26 ordinary trips is a small sample.

## Recommendation

1. **The rule is practical for ordinary trips, with one addition: say what to do when it leaves no route.** Cleveland shows it can close off a
   destination. Suggested: show the route anyway, with a red warning naming the bridges whose height isn't known, like a probable low bridge today.
2. **Owner's choice: also allow unknown heights on other freeways and on freeway ramps?** Where the height is known there, 1-2% are too low for a
   13 ft 6 in rig, against 18-88% on the main road types below them. It would allow 1,156 more bridges with an unknown height. The list already marks freeways and
   ramps, so this needs no new data. The rule as built does not do this.
3. The 50-point limit was never passed on ordinary trips (26 at most), but trips off the interstates used up to 48. Low road bridges share that
   limit. Too-low bridges should go first, then unknown ones by distance along the trip.

## For Trips (connecting it)

- Load railbridges-data.js on demand like lowbridges-data.js. `RailBridges.open(RAIL_BRIDGES)`, then `check(db, line, pieces, needCm)` gives
  `{avoid, allowed, unsure}`, each hit with `bridge, d, offM, why` ('low', 'unknown' or 'allowed'). `spots(line, hit, TruckRoute.at)` gives the two points to exclude.
- `bridge.cm` is null when unknown, so don't pass it to LowBridges.label or height; use `RailBridges.label`.
- index.html doesn't load railbridges.js yet.
- Probably relevant, not tested: a 13 ft 6 in rig is sent to the router as 4.12 m, slightly more than a posted 13 ft 6 in (4.115 m), so the router
  may refuse roads posted at exactly that height, including Chicago's freeways.

## Rebuilding the list

`node tools/gen-rail-bridges.js cacheDir`, about 5 minutes. QLever allows about 30 seconds of query time a minute, so the script waits between requests and
keeps every download. Look at the freeway percentages after a rebuild: a jump means another state has the Chicago habit.

## Links

1. https://qlever.dev/osm-planet and https://www.openstreetmap.org/copyright
2. https://gis1.dot.illinois.gov/arcgis/rest/services/Permits/TruckPermitRoutes/MapServer/15
3. https://data.wsdot.wa.gov/arcgis/rest/services/Vertical_Clearance/Vertical_Clearance/FeatureServer/0
4. https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0
5. https://data.transportation.gov/d/m2f8-22s6
6. https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_Railroad_Bridges/FeatureServer/0
7. https://services.arcgis.com/yzB9WM8W0BO3Ql7d/arcgis/rest/services/Bridges_Vertical_Clearance/FeatureServer/0
8. https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Vertical_Clearances/FeatureServer
9. https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OnSystem_Bridges/FeatureServer
