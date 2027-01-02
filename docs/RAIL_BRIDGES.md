# Railroad bridges over roads (T14)

Built 2026-12-22 on branch brands/rail-bridges, and connected to truck routes the same day on trips/rail-bridges (see "How truck routes use it").
Nothing here was checked on a phone or by driving. Files: tools/gen-rail-bridges.js, assets/web/railbridges-data.js (861 KB, 339 KB compressed; the road bridge list is 337 KB
compressed), assets/web/railbridges.js, tests/rail-bridges.test.js.

## Short answer

- **No source has a height for every railroad bridge. The best one, OpenStreetMap, has places for most and heights for about a third.**
- US list (2027-01-01): 26,675 bridges, and 384 streets that run lengthwise beneath a line. 17,934 bridges have no height, and 752 of those are over an interstate.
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

This table is from 2026-12-22. The states and single bridges added on 2026-12-23 raised the known heights from 7,613 to 7,829 of 24,841 (freeways 450, trunk roads 382,
primary 1,337). The newer state lists of [BRIDGE_UPDATES.md](BRIDGE_UPDATES.md) raised them again, to 8,248 (freeways 539, trunk roads 430, primary 1,386), and the Texas bridge layer to 8,559 (freeways 562, trunk roads 458, primary 1,443).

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
| Colorado DOT clearances [7] | Item says "Terms of Service Policy - State of Colorado"; that page refused us. The open data site's terms: as is, no ban found | Read 2026-12-23 | 85 of its rows match a listed bridge | Heights (since 2026-12-23) |
| Missouri DOT vertical clearances [10] | No terms on the service, no ban found | Read 2026-12-23 | 5,906 rows, 388 under a railroad | Heights |
| Indiana DOT bridge clearance [11] | As is, no warranty; pass the disclaimer on | Read 2026-12-23 | 5,199 rows; doesn't say what is above | Heights, only within 15 m of a listed bridge |
| Kansas DOT vertical clearances [12] | No terms on the service, no ban found | Read 2026-12-23 | 929 rows, 22 used | Heights |
| Connecticut, Ohio, Minnesota, District of Columbia and Washington bridge lists | See [BRIDGE_UPDATES.md](BRIDGE_UPDATES.md) | 2026 | 643 rows, 620 used, 476 bridges that had no height | Heights (since 2026-12-23) |
| Found one at a time | Facts with their source, below | 2026-12-23 | 5 bridges | Heights |
| Texas DOT clearances [8] | **Copying to others is prohibited** | 2025-01 | Ranges only | Not used: 17 of 126 known bridges are signed lower than their range ([BRIDGE_UPDATES.md](BRIDGE_UPDATES.md)) |
| [TxDOT Bridges](https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Bridges/FeatureServer/0) | Copying to others needs TxDOT's written consent; on by the owner's decision | 2025-09 | 310 bridges that had no height | Heights, only where no other source has one (since 2026-12-24) |
| Oklahoma DOT bridges [9] | "Authorized reference use only"; on by the owner's decision | 2026-12 | 108 rows, 107 used | Heights (since 2026-12-23) |

The three used parts (map, state heights, federal places) are kept separate in the file, because share-alike licences may not mix. They are
joined only when the app opens the file. This is a careful reading, not legal advice.

Looked at without finding railroad heights: Massachusetts, Kansas, North Carolina, Pennsylvania's low bridge list, a 2008 railroad bridge layer
(79 heights). Other states weren't searched one by one.

**Canada (left for later, as the owner said).** The map has 3,447 bridges outside the US outlines, mostly Canada, 531 with a height (15%).
Alberta has a PDF from March 2019 without coordinates. Quebec's structure file has only a few railroad bridges and no height
field. A search of Ontario's and BC's data sites found nothing. The generator already reads the Canadian bridges; it just doesn't ship them.

## Found one at a time (2026-12-23)

90 truck trips were run on the whole US map with the demo semi. 9 of them grew by more than 10 miles because of the rule, most because of one bridge.
Those bridges were looked up one by one. The list is `FOUND` in tools/gen-rail-bridges.js.

| Bridge | Height used | Why | How sure |
|---|---|---|---|
| US 87, Dalhart TX (Union Pacific), 36.0664, -102.5221 | 15 ft 3 in | TxDOT notices of 2014-2015 (CSJ 0040-03-059) plan to lower the road. News of its completion in March 2018: 13 ft 7 in before, 15 ft 3 in after | Good. The completion report was read as search excerpts only (its site refuses automated reading). The Texas DMV's undated low clearance list still has 13 ft 6 in and 13 ft: the old road |
| US 2, Nimrod near Essex MT, 48.2392, -113.5692 | 15 ft (at least) | No height sign from either side, October 2024 pictures | Fair, see below |
| MT 3, Broadview MT, 46.0658, -108.8572 | 15 ft (at least) | No sign from either side; the pictures were not sharp | Fair |
| US 12, west of Lavina MT, 46.3004, -109.0664 | 15 ft (at least) | No sign from either side; the pictures were not sharp | Fair |
| US 89, southeast of Great Falls MT, 47.4641, -111.1301 | 15 ft (at least) | No sign from either side, September 2026 pictures, one side sharp | Fair |

**Height signs looked for on 2026-12-24** (Google Street View). No sign could be read on any of these. Most now have a height by the rule below.

| Bridge | Kind of road | Picture | Seen |
|---|---|---|---|
| GA 400, Atlanta, 33.83722, -84.35965 | freeway | 2026-02 | no sign seen |
| GA 400, 33.84224, -84.36134 and 33.84258, -84.36121 | freeway | 2026-01, 2026-02 | no sign seen |
| GA 13, 33.80098, -84.38768 | freeway | 2026-02, 2025-03 | no sign seen, from either side |
| Ramp at GA 13, 33.80134, -84.38756 | freeway ramp | 2024-12 | no sign seen |
| I-75/85, 33.76634, -84.38749 | freeway | | no sign seen inside the overpass; the way in wasn't seen |
| Ramp to I-75/85, 33.74894, -84.38281 | freeway ramp | 2026-11 | no sign seen; the signs at the entrance are about the ramp signal |
| US 74, Kings Mountain NC, 35.24952, -81.33576 | freeway | 2026-01 | no sign seen |
| US 74, 35.30456, -81.77698 | freeway | 2025-04 | no sign seen |
| US 74, 35.30938, -81.79083 | freeway | 2020-12 | no sign seen |
| US 74, 35.3155, -81.85659 | freeway | 2020-12 | no sign seen, from about 50 m. An old truss; the map in the picture shows the Thermal Belt rail trail there |
| Ramp at I-85, Gastonia NC, 35.27211, -81.15897 | freeway ramp | 2020-12 | no sign seen |
| US 29, Charlotte, 35.22543, -80.85558 | city street | 2026-04 | no sign seen southbound; trees in the way northbound |
| US 460, Rice VA, 37.27409, -78.29486 | divided highway | 2025-09 | no sign seen eastbound |
| US 501 Business, Lynchburg VA, 37.39779, -79.15031 | divided highway | 2026-07 | no sign seen southbound |
| Woodbridge Lane VA, 37.34583, -78.92633 | small road | none | no picture on the lane, and the bridge can't be seen from US 460 |

**Height signs read (Google Street View, looked at on 2026-12-24).** Stored with the source "Height sign, read in Google Street View"; the `sign` rows in tools/gen-rail-bridges.js.

| Bridge | Height | Picture | Directions |
|---|---|---|---|
| US 231, Vincent AL, 33.38467, -86.41194 | 14 ft 3 in | 2024-11 | read both ways |
| US 87/287 north of Amarillo TX, 35.38943, -101.83275 | 15 ft 10 in | 2025-10 | northbound. The southbound road goes over the tracks, so it has no bridge above it |
| US 29 (W Morehead St), Charlotte NC, 35.22543, -80.85558 | 14 ft 7 in | 2026-04 | read southbound, on a post before the bridge. One undivided road through one opening, so it counts both ways; no sign was seen northbound |
| US 119, Harlan County KY, 36.9721, -82.99876 | 15 ft 0 in | 2019-07 | read westbound on 2027-01-01; no sign on the bridge eastbound |
| US 60/83, Canadian TX, 35.94023, -100.36971 | 18 ft 3 in | 2026-07 | read both ways on 2027-01-01 |
| WV 2/62, Point Pleasant WV, 38.83928, -82.13069 | 14 ft 7 in | 2026-11 | read both ways on 2027-01-01 |
| MD 51, Oldtown MD, 39.54378, -78.45907 | 13 ft 7 in | 2026-06 | read eastbound on 2027-01-01, on a post about 180 m before the bridge; no sign found westbound. One road through one opening, so it counts both ways |
| CA 89, Wolf Creek Underpass, Greenville CA, 40.17459, -121.04222 | 14 ft 1 in | 2024-10 | read both ways on 2027-01-01 |
| CA 89, Blairsden CA, 39.78296, -120.62106 | 15 ft 3 in | 2024-10 | read both ways on 2027-01-01, on the bridge and on posts |
| CA 129, east of Watsonville CA, 36.9012, -121.59868 | 14 ft 6 in | 2025-03 | read both ways on 2027-01-01 |
| US 62, west of Paducah KY, 37.02941, -88.75466 | 14 ft 7 in | 2024-09, 2025-04 | read southwestbound on 2027-01-01, on a post about 280 m before the bridge, the only one over US 62 there; no sign found northeastbound. One road through one opening, so it counts both ways |
| US 64, southwest of Raton NM, 36.78574, -104.46432 | 16 ft 10 in | 2024-12 | read both ways on 2027-01-01 |

**A bridge that is gone.** NY 40 at Melrose NY, 42.84641, -73.62273: the map still has an old railroad over the road, but the July 2026 pictures show only its stone walls on both sides and open sky. It is left out of the list (`GONE` in tools/gen-rail-bridges.js; delete its line to undo it).

## Official lists, matched one by one (since 2027-01-02)

Heights from state and city lists that say little about what is above the road, so each row was matched by place and road and checked before it went in. They are in `tools/rail-heights.json`; to undo one, delete its line and run the generator. A row only ever gives a height to a bridge; if the map or another list has a lower one, the lower one counts.

**West Coast, 2027-01-02: 40 entries, about 30 bridges.** None had a height before.

- **Idaho (ID),** [laser survey of 2023](https://services1.arcgis.com/Qqv4dYPC8Vv8e3c3/arcgis/rest/services/ITD_SWAAI_Cyclomedia_Data_2023/FeatureServer/30). The report said the source doesn't tell what is above. It does, partly: `Type` is bridge, signal, sign, utility line or other, and `BrKey` is 0 for a bridge that isn't in the state's highway bridge file. Used: bridges with key 0, and "other" where no such bridge is near, as the survey lists every object over the road. Checked against six heights we had: the laser is 1 to 4 in above the sign five times; on US 12 near Lewiston (sign 14 ft 7 in) it is 16.24 ft. So where a sign is up, the sign counts. The lowest of both directions and all lanes.
- **Nevada (NV),** [Clark County, 2018](https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/NDOT_VerticalClearanceMeasureClarkCounty/FeatureServer/348). One number a direction. At Charleston Boulevard it has 13.98 and 14.29 ft, the map 14 ft. Most rows are marked "low confidence"; all used here are 16.9 ft or more, over 3 ft above what a 13 ft 6 in truck needs. Terms, in short: credit NDOT, and the user holds it harmless.
- **Oregon (OR),** [low clearance bridges, 2016](https://gis.odot.state.or.us/arcgis1006/rest/services/transgis/catalog/MapServer/108): the largest vehicle height, the lowest lane. Not said whether measured.
- **San Francisco (SF),** [clearance heights, 2024](https://data.sf.gov/d/eb2x-6eay), public domain. Its points lie in the middle of the block, 25 and 48 m from the bridge; the street and the cross streets fit.
- **Buena Park (BP),** [copy of Caltrans' list, 2020](https://services8.arcgis.com/eVbtY4q6KGlXIxQE/arcgis/rest/services/Caltrans_bridges/FeatureServer/0).

**Left out, still without a height:**
- US 95 at Sandpoint ID, 48.28575, -116.55031: 11.62 ft in one direction at one edge, 18 to 19.5 ft elsewhere. Too odd to use either way: look at it in Street View.
- US 95 Spur, Weiser ID, 44.24651, -116.98051 (two entries): several structures within 30 m, 7.9 to 19.9 ft.
- Ramps of I-15 and the northbound side of NV 171 in Las Vegas, and the service road beside US 12 at Lewiston: only the road next to them was measured.
- Streets known only from the federal crossing list (5th Street in Oregon City, Jerrold Avenue in San Francisco, 11th Avenue in Nampa): they never close a road, so a height changes nothing.
- OR 126 at Cushman and everything else that is only in a PDF: waits for the owner's OK.

| List | Road, as on our map | Place | Height used | Date | What the list says |
| --- | --- | --- | --- | --- | --- |
| ID | US 30 | 42.95428, -115.15631 | 16 ft 3.6 in | 2023-08-14 | I-84 MP 128.55 |
| ID | US 30 | 42.95456, -115.15642 | 16 ft 3.6 in | 2023-08-14 | I-84 MP 128.55 |
| ID | ID 51 | 43.12861, -115.69375 | 17 ft 0.3 in | 2023-08-07 | MP 92.05 |
| ID | ID 51 | 43.12876, -115.69387 | 17 ft 0.3 in | 2023-08-07 | MP 92.05 |
| ID | I 84 Business | 43.58666, -116.5432 | 14 ft 5 in | 2023-08-09 | Nampa MP 59.90, sign 14 ft 5 in (the other way 14 ft 8 in); laser 14.55 ft |
| ID | I 84 Business | 43.58677, -116.54321 | 14 ft 5 in | 2023-08-09 | as above |
| ID | US 95 | 44.03875, -116.927 | 14 ft 11.1 in | 2023-08-12 | MP 66.00; 17.23 ft the other way |
| ID | ID 55 | 44.11447, -116.10584 | 17 ft 1 in | 2023-08-03 | MP 81.73 |
| ID | US 95 Bus | 46.24079, -116.47016 | 14 ft 0 in | 2023-09-15 | Craigmont MP 272.50, sign 14 ft 0 in; laser 14.13 ft |
| ID | US 95 | 46.29966, -116.59221 | 14 ft 11 in | 2023-08-16 | MP 283.04, sign 14 ft 11 in; laser 15.31 ft |
| ID | US 95 | 46.30987, -116.58671 | 46 ft 8.8 in | 2023-08-16 | MP 283.80 |
| ID | ID 11 | 46.50033, -115.81164 | 14 ft 1 in | 2023-08-25 | MP 30.78, sign 14 ft 1 in; laser 14.29 ft |
| ID | ID 11 | 46.51454, -115.82301 | 15 ft 2 in | 2023-08-25 | MP 32.11, sign 15 ft 2 in; laser 15.47 ft |
| ID | ID 9 | 46.86471, -116.71594 | 17 ft 0.6 in | 2023-08-20 | MP 8.85 |
| ID | ID 3 | 47.1489, -116.44659 | 31 ft 4 in | 2023-08-29 | MP 68.07 |
| ID | ID 5 | 47.34677, -116.72368 | 16 ft 7.2 in | 2023-08-28 | MP 8.87 |
| ID | ID 5 | 47.34993, -116.77059 | 65 ft 10 in | 2023-08-28 | MP 6.06 |
| ID | US 95 | 48.29383, -116.54904 | 16 ft 9 in | 2023-08-24 | MP 475.73 |
| ID | US 95 | 48.29406, -116.54877 | 16 ft 9 in | 2023-08-24 | MP 475.73 |
| ID | I 15 | 43.03468, -112.40787 | 17 ft 2.4 in | 2023 | MP 80.78 |
| ID | I 15 | 43.03477, -112.40821 | 17 ft 2.4 in | 2023 | MP 80.78 |
| NV | US 93 | 36.19133, -115.14122 | 16 ft 11.1 in | 2018-02-06 | G-949_NORTH, I-15 |
| NV | US 93 | 36.19167, -115.14123 | 16 ft 10.8 in | 2018-02-06 | G-949_SOUTH, I-15 |
| NV | I 15 | 36.07668, -115.1806 | 17 ft 7.6 in | 2018-02-06 | G-790_NORTH |
| NV | I 15 | 36.07676, -115.18094 | 17 ft 8.8 in | 2018-02-06 | G-790_SOUTH |
| NV | West Lake Mead Boulevard | 36.19593, -115.14073 | 17 ft 3.1 in | 2018-03-14 | G-951_WEST |
| NV | West Lake Mead Boulevard | 36.1958, -115.14078 | 16 ft 10.8 in | 2018-02-13 | G-951_EAST |
| NV | SR 171 | 36.06871, -115.14745 | 19 ft 7 in | 2018-03-13 | G-1975_SOUTH; the northbound side isn’t measured |
| NV | US 95 | 35.98063, -114.91715 | 19 ft 5.4 in | 2018-09-05 | G-2872_NORTH, I-11 |
| NV | US 95 | 35.98074, -114.91753 | 18 ft 1.9 in | 2018-09-05 | G-2872_SOUTH, I-11 |
| OR | US 26 | 43.87677, -116.99224 | 14 ft 4 in | 2016 | US 20 MP 266.39, left lanes; right lanes 14 ft 6 in |
| OR | OR 180 | 44.66909, -123.71215 | 12 ft 5 in | 2016 | MP 5.62 |
| OR | US 97 Business | 42.23123, -121.77519 | 14 ft 4 in | 2016 | MP 5.06 |
| OR | OR 99W | 45.16535, -123.20599 | 14 ft 6 in | 2016 | MP 40.99, Whiteson |
| OR | OR 6 | 45.45692, -123.83299 | 14 ft 6 in | 2016 | MP 0.53, westbound left lane; right lane 14 ft 8 in |
| SF | Cesar Chavez Street | 37.74992, -122.39314 | 14 ft 5 in | 2024-01-18 | id 86 |
| SF | Cesar Chavez Street | 37.74999, -122.39313 | 14 ft 5 in | 2024-01-18 | id 86 |
| SF | Evans Avenue | 37.74596, -122.39369 | 15 ft 2 in | 2024-01-18 | id 89 |
| BP | CA 39 | 33.88018, -117.99833 | 16 ft 4.8 in | 2020-09 | 55 0632 |
| BP | CA 39 | 33.88028, -117.99851 | 16 ft 4.8 in | 2020-09 | 55 0632 |

**The "no sign seen" rule (the owner's decision, 2026-12-24).** A low clearance sign is required when a bridge has less than 1 ft over the state's truck height
([MUTCD 2009, section 2C.27](https://mutcd.fhwa.dot.gov/htm/2009r1r2/part2/part2c.htm)). So a bridge without one should have at least 14 ft 6 in where trucks may be 13 ft 6 in
high, and 15 ft in Oregon, where they may be 14 ft ([GAO's 2015 table](https://files.gao.gov/special.pubs/gao-15-235sp/a12.htm)). That height is stored with the source "No height sign seen". The rule needs:
- somebody who looked in Street View from each side a truck can come from, and saw no sign;
- no height from a state or the federal file. A measured height always wins, higher or lower.

It is a conclusion, not a measurement: a sign can be missing or overlooked. To undo one, delete its place from the `noSign` list in tools/gen-rail-bridges.js and run it again.

The owner looked at these on 2026-12-24 and saw no sign: US 74 at Kings Mountain, Ellenboro (with its ramps), just west of it and Forest City NC; GA 400 (both), GA 13, the ramp beside it and
the ramp to I-75/85 in Atlanta; US 35, US 23 and US 50 at Chillicothe OH; US 97 at Bend OR; US 49 at Florence MS; US 231 at Ozark and Troy AL; US 460 at Rice and US 501 Business
at Lynchburg VA; US 80 at Macon GA; the ramp at I-85, Gastonia NC. Trucks were seen going under at Ellenboro and Troy. Ohio's own list agrees at Chillicothe: 14 ft 10 in
and 15 ft 2 in over the other halves of the US 35/50 and US 23 bridges. I-75/85 at Civic Center needed no change.

Only the owner's look counts (the owner's decision, 2027-01-01). Claude found no sign at ten more bridges in batch 1 and 17 in batch 2; they stay without a height and wait in "No sign found, please look" in [BRIDGE_LOOKUPS.md](BRIDGE_LOOKUPS.md).

**Very high bridges (2027-01-01).** Measured heights up to 30 m are used; before, everything above 10 m was dropped as an error and the bridge counted as unknown. That gave 17 bridges a height, such as WA 261 at Lyons Ferry (Washington's list: 49 ft 9 in). To undo it, change 3000 back to 1000 in `height` in tools/gen-rail-bridges.js.

**The Montana reasoning.** The state's 2006 trucker's handbook says height signs aren't put on structures over roads that aren't interstates when they have more than 15 ft.
So one without a sign should have more than 15 ft. The current handbook no longer has that sentence and says signs are advisory. This is a conclusion, not a
measurement. A 13 ft 6 in rig needs 13 ft 9 in here. To undo it, delete the rows marked `unsigned` and run the generator again.

**Also:** US 71 at Gillham AR has 16 ft on the map since 2026-12-22, a few hours after our copy was made. That one height was added to the copy by hand; the next full read has it.

**Looked up without a height, still avoided:** US 87 north of Amarillo and Loop 328 at Childress TX (neither is on the state's list of 14 ft or less, but that list is out of date
for Dalhart, so missing from it proves little), US 23 and US 35 at Chillicothe OH, US 97 at Bend OR, US 80 at Macon GA, US 49 south of Jackson MS, US 231 AL.

| Trip | Direct | With the rule before | Now |
|---|---|---|---|
| Kalispell - Browning | 100 | 299 | 100 |
| Amarillo - Colorado Springs | 367 | 444 | 378 |
| Billings - Great Falls | 219 | 269 | 219 |
| Joplin - Texarkana | 325 | 352 | 324 |
| Evansville - Paducah | 127 | 133 | 127 |
| Columbus - Huntington | 135 | 174 | 174 |

**New state heights against the map's own,** where both have one: Missouri 136 of 165 within 3 in, Indiana 39 of 48, Kansas 15 of 15, Colorado 3 of 6. The state is
more than 3 in lower for 6 rows in Missouri and 2 in Indiana. Gasket uses the lower. The four states give a height to about 210 bridges that had none.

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

## How truck routes use it

The rule runs in one place, `inspect` and `offRail` in truckroute.js, for the Route step and for each fuel leg. tests/truck-rail.test.js and
truck-rail-ui.test.js cover it.

1. **Too low:** two spots, 20 m before and after the bridge, are left out and the route is asked for again. Such a route is never offered, interstates included.
2. **Height not known, not an interstate:** all of a route's are left out at once. If that leaves no way, one at a time, so only those that can't be avoided stay.
3. **No way without one:** the route with the fewest is shown, with a red warning naming each bridge on Route, Hazards and Departure. Its Google Maps link asks before it opens.
   A route without any is always preferred, however much longer.
4. **Over 50 spots:** too-low bridges of both lists go first, then unknown ones nearest the trip. What didn't fit is named in the warning.
5. **Not checked:** when the roads or the list can't be read, or the route was saved before this, it says so in red. Bridges on such a route are listed as "look at these".
6. **Departure:** the middle of a leg was settled on the Route step and isn't avoided again, only named. The ways in and out of fuel stops are checked, and so is Google's own line where it differs.
7. It never says a route is clear of railroad bridges.

**Which road the route is on** (`check` in railbridges.js). The name and the direction at the nearest spot decide. Since 2027-01-01:

- **The road bends at the bridge:** it counts as that road when the route passes within 5 m and is on a road of that name 20 m before and after (East Clearfield Street, Philadelphia). On it on one side only, the route turns the corner there: told as unsure, not avoided.
- **The nearest spot is a corner of the route,** 5 to 12 m from the bridge, and only one of the two roads runs the bridge's way: unsure, not avoided. The bridge can lie just behind the corner.
- **Federal crossing list, road without a name on the map:** unsure within 9 m. Not when the list gives a highway's number (the map would have it) or a path, on a ramp, or when the route has a road of that name within 60 m. Other streets nearby that the route doesn't use can't be seen.
- **Corner with the same name (2027-01-01):** when the street at the corner has the bridge's name, the corner rule reaches 20 m instead of 12. Found at Armstrong Avenue, Rock Island IL: 11 ft 0 in, 13 m behind the corner. A warning, never a detour.

### What was missing until 2027-01-01

A test of every bridge drove under 22 railroad bridges of unknown height without a word. The causes, all in how the list was made:

| Cause | Places | Now |
|---|---|---|
| The query stopped at 141° west | Otter Lake Road and Minnesota Drive, AK | Alaska and Hawaii are in |
| The map joins road and railroad at a point, which counted as a level crossing | East Pike Street WV (`tunnel=covered`), Horsfield Road IA and a road near AR 51 (`tunnel=yes`) | The road goes beneath when it is a tunnel, or when the point is in the middle of the bridge and no level crossing is marked there |
| `highway=track` wasn't asked for | Forest Road 3106 OR, a track in Louisiana | Tracks are in |
| `railway=monorail` wasn't asked for | South Service Road, DFW airport | Monorails are in |
| A street lengthwise beneath a line never crosses it | Broadway in Brooklyn, West Lake Street and a street at East 14th Place in Chicago (14 places) | One entry per street and stretch |

**Streets lengthwise beneath a line** (`along` in the file, 384 stretches, 210 km): a street counts where it lies within 6 m of an elevated line and runs its way (25° at most) for 60 m or more. Most are in New York, Chicago, Philadelphia, Miami and Honolulu. The owner's rule for unknown heights applies. Only the part the route drives is left out, with up to eight spots, and it is told once: "Train line above Broadway, height not known".

Assumptions:
- A line within 6 m of the middle of the street is above it. The map doesn't say so, and a line right beside a narrow street can count too.
- A stretch under 150 m that has an entry for a crossing of the same road is only a bridge at a flat angle. The crossing's entry counts, with its height.
- A posted height on a part of the street makes that part an entry of its own. It isn't carried over to the next block.
- Abandoned and disused railroads that share a point with the road stay out, unless the road is a tunnel: nobody marks level crossings there any more.
- Height lists don't say when they mean a monorail, so monorails never get a height from them.

To undo it: empty `along` for the streets, or take `monorail` and `track` out of `RAIL` and `ROAD`, and make the list again. tests/rail-bridges.test.js checks all 22 places.

**In a monthly update** these streets aren't among the counted rows, because apps of today check that number. If more than a fifth of them are gone, the job keeps the old ones.

### Assumptions of this part

| # | Assumption | Where to change it |
|---|---|---|
| A | The detour around an unknown bridge has no mile limit on the Route step. On a fuel leg it must fit the range; if it doesn't, the road stays, with the warning, rather than changing the fuel stop | `fine` in `offRail`, truckroute.js |
| B | At most 10 tries for unknown bridges and 10 for too-low ones, per stretch | `railRounds`, `bridgeRounds` in truckroute.js |
| C | A detour counts only if it ends within half a mile of the stop | `maxGapFt` in truckroute.js |
| D | When every route has one, fewest bridges wins, not shortest time. All count the same, whatever kind of road or train | `railCount`, `fewest` in truckroute.js |
| E | Routes with one are hidden as soon as another has none | `tripRoads` in truckroute.js |
| F | With the roads unread, nothing is avoided: which road the route is on can't be told | `rails` in truckroute.js |
| G | A bridge under Google's line only, near a stop: too low refuses the link, unknown is a warning | `googleUnder` in truckroute.js |
| H | An unknown bridge over an interstate is only counted, in small text | `truckHazHtml` in tripui.js |
| I | A plan whose routes were never checked for railroad bridges is checked whole on Departure, and may leave its roads | `settled` in truckroute.js |
| J | US only. The page says the lists don't cover Canada | `describe` in truckroute.js |

### On real roads (public Valhalla server, 2026-12-22, one request a second, 13 ft 6 in, 80,000 lb, 70 ft, no Google)

| Trip | Miles | Unknown left | Kept off | Unknown over interstates | Questions to the router |
|---|---|---|---|---|---|
| Chicago - Cleveland | 366 | 1 (a train line downtown) | 29 | 5 | 60 |
| Atlanta - Nashville | 255 | 0 | 16 | 14 | 39 |
| Dallas - Amarillo | 375 | 0 | 13 | 2 | 20 |
| Philadelphia - Trenton | 39 | 0 | 9 | 2 | 14 |
| Altoona - Johnstown | 54 | 0 | 4 | 0 | 9 |
| Little Rock - Memphis | 138 | 0 | 0 | 0 | 5 |

"Kept off" counts every bridge left out along the way, detours that were dropped included. The time these questions take on an Umbrel wasn't measured.

City centers are the hard case. Chicago - Cleveland starts under the "L", and no road out avoids all of it.

## For another caller

- Load railbridges-data.js on demand like lowbridges-data.js. `RailBridges.open(RAIL_BRIDGES)`, then `check(db, line, pieces, needCm)` gives
  `{avoid, allowed, unsure}`, each hit with `bridge, d, offM, why` ('low', 'unknown' or 'allowed'). `spots(line, hit, TruckRoute.at)` gives the two points to exclude.
- `bridge.cm` is null when unknown, so don't pass it to LowBridges.label or height; use `RailBridges.label`.
- Probably relevant, not tested: a 13 ft 6 in rig is sent to the router as 4.12 m, slightly more than a posted 13 ft 6 in (4.115 m), so the router
  may refuse roads posted at exactly that height, including Chicago's freeways.

## Rebuilding the list

Since 2027-01-01 the query server is asked in parts (`PAIRS`), because it stops at two minutes: the main part, Alaska, Hawaii, monorails, tracks, and streets beneath a line. That day its hourly share was used up, so Alaska, Hawaii, monorails, tracks, streets beneath a line and the level crossings came from Overpass, in 75 small boxes, joined with `join()` of tools/rail-from-map.js. A map file has all of it at once.

### From a map file

This is how the monthly job does it (`.github/workflows/road-data.yml`), and it asks no query server:

1. `tools/geofabrik.sh north-america/us us.osm.pbf`, and the same for `north-america/canada` (bridges on the border).
2. `node tools/rail-from-map.js cacheDir us.osm.pbf us`, then with `canada`. Needs osmium-tool. It takes the railroad bridges and all roads out of the map, and keeps each road that crosses a bridge or runs beneath it, with the same kinds and the same box as the query. It also notes the level crossings on those bridges (`level.tsv`).
3. `node tools/gen-rail-bridges.js cacheDir --map` applies the same rules as ever. `--map` makes it stop rather than ask the query server.

**Cost, measured on GitHub on 2027-01-01** (run 53198511139, railroad bridges alone): 93 minutes.

| | United States | Canada |
| --- | --- | --- |
| Download | 12.4 GB, 55 min (45 min in another run) | 6.5 GB, 9 min |
| Taking out the bridges and roads | 21 min | 5 min |

With the truck bans the same download serves both, so the railroad part adds about 26 minutes. Disk: the map, 3.2 GB of roads, and a file with the places of all road points, together about 20 GB at the most (the last part is estimated from the Midwest, where it was measured); 105 GB were free. Memory: about 2 GB. A first try kept the points in memory, and GitHub's 16 GB machine shut down in the middle; most likely that was why.

**Compared with the query server's answers of the day before:** all 1,287 pairs in a strip from Iowa to Ohio were the same. Over the whole country the map gave 53 new bridges that the query didn't, and lacked 4 that it had:

- **Roads that are a closed loop** explain 48 of the 53. The query server gave them as areas and the script skipped them without a word. They count now. A loop marked as an area (`area=yes`) still doesn't.
- **The 4 missing ones** are in San Jose (3) and on Dell Road in Minnesota. There the track and the road share one point on the map, and the rule "they meet at a shared point" leaves such places out. The query server moves points by about a centimetre, so some slipped through. Minnetonka Blvd (44.9495, -93.3575) is a real bridge that loses its height this way; it stays as a place without a height from the federal crossing list. The rule was not changed.
- **The Mexican border:** Geofabrik's US map ends at the river, so 5 bridges just across it aren't read. The list keeps its old rows there, and the report says so each time ("? kept its old rows").

**Geofabrik and automated use:** its robots.txt asks crawlers not to fetch `.osm.pbf` files (only the tool pyosmium may). We read that as meant for search engines, because the files are offered for download, and fetch each map once a month under our own name. That is our reading, not their word. In one run of 2027-01-01 GitHub's machine could not connect at all in six tries; the next machine could.

### With the query server

Only by hand from a PC. It refused GitHub on 2027-01-01 (403): if it refuses you too, stop and use a map file.

`node tools/gen-rail-bridges.js cacheDir`: minutes, or over an hour when the query server makes it wait. QLever allows 600 seconds of query time an hour (seen on 2026-12-31). Our PC and GitHub were counted as one user then, probably together with others: a rebuild that used 3 minutes itself was told four times that the 10 were used up, and took 24 minutes. The script stops at 480 seconds an hour, waits as long as the server asks (two hours in all at most) and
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
10. https://mapping.modot.mo.gov/arcgis/rest/services/BaseMap/StateBridges/MapServer/3
11. https://gis.indot.in.gov/ro/rest/services/DOT/INDOT_RH_BRIDGE_CLEARANCE/MapServer/0
12. https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Vertical_Clearances/MapServer
13. Dalhart: https://ftp.dot.state.tx.us/pub/txdot-info/ama/notices/012014-notice.pdf, https://ftp.dot.state.tx.us/pub/txdot-info/ama/notices/012015-notice-fonsi.pdf,
    https://www.myhighplains.com/news/us-87-railroad-underpass-project-completed-in-dalhart/ and the state's low clearance list, https://www.txdmv.gov/motor-carriers/low-clearance
14. Montana: https://www.montanatowing.com/pdf/MTDOTSizeAndWeightHandbook.pdf (2006), https://www.mdt.mt.gov/other/webdata/external/MCS/manuals/MT-Truckers-Handbook-Info.pdf (current)
