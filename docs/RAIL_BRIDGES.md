# Railroad bridges over roads (T14)

Built 2026-12-22 on branch brands/rail-bridges, and connected to truck routes the same day on trips/rail-bridges (see "How truck routes use it").
Nothing here was checked on a phone or by driving. Files: tools/gen-rail-bridges.js, assets/web/railbridges-data.js (861 KB, 339 KB compressed; the road bridge list is 337 KB
compressed), assets/web/railbridges.js, tests/rail-bridges.test.js.

## Short answer

- **No source has a height for every railroad bridge. The best one, OpenStreetMap, has places for most and heights for about a third.**
- US list (2027-01-02): 26,675 bridges, and 384 streets that run lengthwise beneath a line. 17,569 bridges have no height, and 698 of those are over an interstate.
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

**Northeast, 2027-01-02: 127 entries.** 118 had no height. 9 had a higher one on the map, and the official one is lower, so it counts now.

- **Delaware (DE),** [state roads](https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Transportation/DE_Roadways_Main/FeatureServer/0): the least height over the road. No dates.
- **New Hampshire (NH),** [state bridges](https://maps.dot.nh.gov/arcgis_server/rest/services/Bridges/NHDOT_BRIDGES_ALL/FeatureServer/4): `VCLROVER`.
- **Maine (ME),** [bridge restrictions](https://arcgisserver.maine.gov/arcgis/rest/services/mdot/MaineDOT_Dynamic/MapServer/44). Its column for the sign always repeats the height, so it is no second opinion.
- **Pennsylvania (PA),** [state bridges](https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0): the lower one of both directions. Rows with one direction only are left out, as the other number may be the low one. Where both are known, the measured height is mostly 3 to 6 in above the sign.
- **Massachusetts (MA),** [state bridges](https://gis.massdot.state.ma.us/arcgis/rest/services/Roads/Bridges/FeatureServer/0), measured 2025 and 2026: bridges of old railroad lines that are trails now. MA 114 in Danvers: 14 ft 3.6 in, the sign says 14 ft 3 in.

Lower than the map had it: US 1A at Prospect ME 14 ft 2 in (map 15 ft 2 in); US 201 at Fairfield ME 13 ft 11 in and **13 ft 8 in** (map 14 ft 0 in both), which closes one direction to a 13 ft 6 in truck, as the app wants 3 in to spare; **Pine Forge Road PA 12 ft 7 in** (map 14 ft 0 in); PA 568 10 ft 11 in (map 13 ft 3 in); ME 15, Wharf Street, Brown Street and Old Belfast Road in Maine and West 14th Street in Wilmington, 1 to 3 in each.

**Left out:**
- PA 18: 23.5 ft in the list, 14 ft 2 in on the sign. PA 378 in Bethlehem: 20.81 ft against 14 ft 0 in. PA 611 and SR 2005 in Easton: two bridges close together, not clear which is which.
- Maine: Dutton Street, Common Street, Hooper Street, Elm Street in Biddeford and ME 22 beside St John Street: no sure match.
- Cemetery Street NH, 8 ft 3 in: two roads meet under that bridge on the map, so the height would land on the wrong one. The map's 11 ft 6 in stays; no truck fits either way.
- Maryland: its list is a PDF, and that waits for the owner's OK. One bridge, MD 124, 14 ft.
- Vermont's two signs and Virginia Avenue in Cumberland: known only from the federal crossing list, so they never close a road.
- **New York:** 535 bridges, but measured in the 1970s and 80s for the most part. Waits for the owner's decision.
- **New Jersey** (a copy of 2010 that its owner withdrew) **and Massachusetts' signs** (2014 to 2016): to be used only to keep low bridges closed. Nothing to do for now: every bridge they show as low is closed already, as its height is unknown.

**Utah, New Mexico, Kansas, Lancaster County NE and Wyoming, 2027-01-02: 47 entries.** None had a height.

- **Utah (UT),** [state bridges](https://maps.udot.utah.gov/central/rest/services/UDOT/UDOTBridgesOpenData/MapServer/0), inspected 2021 to 2025, and [signs](https://services.arcgis.com/pA2nEVnB6tquxgOW/arcgis/rest/services/Sign_Faces/FeatureServer/0). The lower one counts: on SR 266 in Murray the list has 16.33 ft and the sign 14 ft 10 in. Where several railroads cross side by side, our map has one entry, and it gets the lowest of them all.
- **New Mexico (NM),** [signs on bridges, 2024](https://services.arcgis.com/hOpd7wfnKm16p9D9/arcgis/rest/services/Sign/FeatureServer/0), and **Kansas (KSS),** [the same, 2023](https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/Sign_Faces_2023/FeatureServer/1). They don't say that a railroad is above; matched by place (within 45 m) and road.
- **Lancaster County NE (LN),** [county signs](https://gis.lincoln.ne.gov/public/rest/services/CountyEngineer/CountySigns/MapServer/0), 2011 to 2017, the same number on both sides of the bridge.
- **Wyoming (WY),** [clearances](https://services8.arcgis.com/Ov7Z3QudJMJ4Qfq6/arcgis/rest/services/Asset_Clearance_/FeatureServer/0), 2022 to 2025. It names no owner and isn't in WYDOT's own account; its other 14 rows are within 2 in of the signs on our map.

**Left out:** SR 48 (7200 South) in Midvale UT: the list has the FrontRunner bridge, but not Union Pacific's right beside it. I-215 in Utah: the map has lower signs there. Ramps, unless the list names them. Anything from a PDF (North and South Dakota).

## One bridge over both halves of a divided road (since 2027-01-02)

A list has one height for one bridge, and our map has an entry for each direction of the road. Only the nearest one used to get the height. Now the other one gets it too where it is clearly the same bridge. The exact rule, how it was checked, and all 197 entries: [RAIL_BRIDGE_HALVES.md](RAIL_BRIDGE_HALVES.md).

**Minnesota, corrected 2027-01-02.** Its list has a number for each direction (`VERTICAL_CLR_RD1_FEET` and `RD2`), and only the first was read. At 35 railroad bridges the second is lower, by up to 1.6 ft. Now the lower one counts for both directions, as the list doesn't say which is which. One bridge closes to a 13 ft 6 in truck by this: **US 10 and US 75 in Moorhead (bridge 6408), 14.2 ft one way and 13.7 ft the other.** A look at its signs would tell which way is the low one.

Seven Minnesota bridges that carry a road have the same mistake in the list of low bridges, and are not changed yet. Only one matters to a 13 ft 6 in truck: I-35W under County Road D (bridge 9355), 15.4 and 13.7 ft in the state's list, but 15.3 ft at the lowest in the 2026 federal file.

## The matched rows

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
| DE | West 14th Street | 39.75717, -75.56509 | 13 ft 0.2 in | undated | 1586A000, 14TH STREET |
| DE | Park Drive | 39.76083, -75.55612 | 16 ft 2.5 in | undated | 1586E000, PARK DRIVE N & S/BRANDWI |
| DE | US 13 Business | 39.73665, -75.55026 | 14 ft 3.9 in | undated | 1692 000, WALNUT STREET |
| DE | US 13 Business | 39.73669, -75.55036 | 14 ft 3.9 in | undated | 1692 000, WALNUT STREET |
| DE | North Church Street | 39.73679, -75.54277 | 13 ft 10.8 in | undated | 1694 000, 4TH ST & N.CHURCH ST. |
| DE | I 95 | 39.7628, -75.54909 | 14 ft 7.2 in | undated | 1761 000, I 95 |
| DE | US 202 | 39.7627, -75.54946 | 14 ft 7.2 in | undated | 1761 000, I 95 |
| DE | DE 202 | 39.76468, -75.54262 | 14 ft 2.1 in | undated | 1573 000, US 202 |
| DE | DE 202 | 39.76464, -75.54275 | 14 ft 2.1 in | undated | 1573 000, US 202 |
| DE | Shipley Road | 39.77722, -75.51692 | 15 ft 7.8 in | undated | 1773 000, RD 214, SHIPLEY RD |
| DE | Talley Road | 39.77429, -75.52667 | 14 ft 7.8 in | undated | 1584 000, RD 216, TALLEY RD |
| DE | Rising Sun Lane | 39.76827, -75.57665 | 11 ft 6.7 in | undated | 1588 000, RD 279, RISING SUN RD |
| DE | DE 141 | 39.76834, -75.59747 | 14 ft 11 in | undated | 1591 000, SR 141, CENTRE RD |
| DE | DE 141 | 39.76851, -75.59753 | 14 ft 11 in | undated | 1591 000, SR 141, CENTRE RD |
| DE | DE 72 | 39.68621, -75.73629 | 14 ft 10 in | undated | 1229C000, SR 2, RD 11 |
| DE | DE 72 | 39.6862, -75.73646 | 14 ft 10 in | undated | 1229C000, SR 2, RD 11 |
| DE | Red Mill Road | 39.68926, -75.70511 | 15 ft 7.8 in | undated | 1252 000, RD 352, RED MILL RD |
| DE | US 13 | 39.65156, -75.61913 | 15 ft 6.7 in | undated | 1663 000, US 13 |
| DE | US 13 | 39.6515, -75.61935 | 15 ft 6.7 in | undated | 1663 000, US 13 |
| DE | North Lombard Street | 39.73609, -75.54777 | 16 ft 7 in | undated | 1692D000, N LOMBARD ST |
| DE | East 3rd Street | 39.73653, -75.54368 | 14 ft 6 in | undated | 1692E000, 3RD ST |
| DE | Avenue of the Arts | 39.73846, -75.55477 | 14 ft 2 in | undated | 1689F000, THORN ST |
| DE | South Poplar Street | 39.73628, -75.54903 | 14 ft 2.2 in | undated | 1692B000, POPLAR ST |
| DE | East Front Street | 39.73614, -75.5483 | 14 ft 4.4 in | undated | 1692C000, FRONT ST |
| NH | US 3 | 42.77327, -71.49312 | 17 ft 9.7 in | 2026-04-16 | 017701010012900, US  3,FEE TPK |
| NH | Everett Turnpike | 42.77314, -71.49289 | 17 ft 9.7 in | 2026-04-16 | 017701010012900, US  3,FEE TPK |
| NH | Artist Falls Road | 44.04487, -71.12187 | 15 ft 1.5 in | 2024-07-12 | 005400790006500, ARTIST FALLS ROAD |
| NH | NH 16 | 44.4022, -71.19922 | 24 ft 2.9 in | 2025-07-30 | 009700730011200, NH 16 |
| NH | NH 12 | 42.92209, -72.28473 | 19 ft 7.9 in | 2025-03-20 | 013601280006100, NH101, NH 12 |
| NH | Scoutland Road | 43.23762, -70.81835 | 12 ft 1.4 in | 2024-08-13 | 022301060009800, CHURCH ST,SCOUTLAND RD |
| NH | Height of Land Road | 43.61625, -71.97275 | 13 ft 2.8 in | 2026-05-01 | 009901250015300, HEIGHT OF LAND ROAD |
| NH | US 1 Bypass | 43.0669, -70.777 | 15 ft 1.1 in | 2025-06-11 | 021701890010000, US  1 BYPASS |
| NH | US 1 Bypass | 43.06684, -70.77708 | 15 ft 1.1 in | 2025-06-11 | 021701890010000, US  1 BYPASS |
| NH | NH 111 | 42.81145, -71.2502 | 18 ft 11.7 in | 2025-05-09 | 028001570010700, NH111 |
| NH | NH 111 | 42.81157, -71.25031 | 18 ft 11.7 in | 2025-05-09 | 028001570010700, NH111 |
| NH | Annie Nichols Road | 43.74687, -71.14999 | 14 ft 11.4 in | 2025-06-04 | 020401650022300, ANNIE NICHOLS RD,RIVER |
| NH | Second Street | 42.98004, -71.47172 | 15 ft 0 in | 2024-07-03 | 016101420006600, SECOND STREET |
| NH | NH 127 | 43.43249, -71.65345 | 13 ft 9.7 in | 2026-04-24 | 008801620010000, NH127 |
| NH | NH 3A | 42.97955, -71.47054 | 17 ft 0 in | 2024-07-03 | 016101420006700, I-293,NH  3A,FEE TPK |
| NH | NH 3A | 42.9795, -71.47041 | 17 ft 0 in | 2024-07-03 | 016101420006700, I-293,NH  3A,FEE TPK |
| NH | NH 9 | 42.93138, -72.29803 | 18 ft 11 in | 2025-07-25 | 013601200007300, NH  9,NH 10,NH 12 |
| NH | NH 110 | 44.46967, -71.18515 | 14 ft 9.1 in | 2024-08-05 | 002302320005900, NH110 |
| NH | Main Street | 43.6354, -72.155 | 10 ft 0.8 in | 2025-10-23 | 007700770014500, SOUTH MAIN STREET |
| NH | NH 12 | 43.39394, -72.38735 | 45 ft 0 in | 2025-09-17 | 004700790012300, NH 12,NH103,SUGAR RIVER |
| NH | NH 10 | 43.64079, -72.27557 | 16 ft 2.8 in | 2025-06-18 | 014400990011400, I-89 |
| NH | NH 10 | 43.64084, -72.27591 | 16 ft 2.8 in | 2025-06-18 | 014400990011400, I-89 |
| NH | Webb Depot Road | 42.87344, -72.21288 | 10 ft 0 in | 2025-05-05 | 016300670008400, WEBB DEPOT ROAD |
| NH | Commercial Street | 42.76013, -71.45497 | 13 ft 5 in | 2025-08-05 | 017701390011000, COMMERCIAL STREET |
| NH | Roy Ford Road | 43.49068, -71.88416 | 14 ft 4.4 in | 2026-05-06 | 005801940008400, ROY FORD ROAD,BROOK |
| NH | Walker Brook Road | 43.48373, -71.88657 | 9 ft 10.1 in | 2026-05-15 | 005802040008200, WALKER BROOK ROAD |
| ME | Island Avenue | 44.59003, -69.5935 | 19 ft 8 in | 2027-01-01 | 1087, ISLAND AVENUE |
| ME | (ramp) | 43.91909, -69.95607 | 14 ft 10 in | 2027-01-01 | 5886, US RT 1 |
| ME | US 1 | 43.91921, -69.95603 | 14 ft 10 in | 2027-01-01 | 5886, US RT 1 |
| ME | US 1 | 43.91932, -69.956 | 14 ft 10 in | 2027-01-01 | 5886, US RT 1 |
| ME | US 201 | 44.58238, -69.60285 | 13 ft 11 in | 2027-01-01 | 3707, STATE ROUTE 201 |
| ME | Papermill Road | 44.76418, -68.8684 | 18 ft 5 in | 2027-01-01 | 3526, PAPER MILL RD&SOUADABSCK |
| ME | (ramp) | 43.91943, -69.95597 | 14 ft 10 in | 2027-01-01 | 5886, US RT 1 |
| ME | Wharf Street | 43.4961, -70.44426 | 14 ft 0 in | 2027-01-01 | 1353, WHARF ST-TW |
| ME | Bypass Road | 43.34561, -70.56151 | 12 ft 6 in | 2027-01-01 | 5337, TOWN WAY OLD ROUTE 1 |
| ME | US 201 | 44.58227, -69.60298 | 13 ft 8 in | 2027-01-01 | 3707, STATE ROUTE 201 |
| ME | Broadway | 43.6297, -70.29588 | 14 ft 10 in | 2027-01-01 | 0329, BROADWAY ST |
| ME | ME 15 | 44.86645, -68.84184 | 14 ft 7 in | 2027-01-01 | 5413, BROADWAY - ROUTE 15 |
| ME | ME 9 | 44.78148, -68.76168 | 16 ft 2 in | 2027-01-01 | 1561, I-395 |
| ME | ME 9 | 44.78164, -68.76159 | 16 ft 2 in | 2027-01-01 | 1561, I-395 |
| ME | Stream Road | 44.63964, -68.88539 | 16 ft 4 in | 2027-01-01 | 1143, RIVER RD AND MARSH STREA |
| ME | (ramp) | 44.78175, -68.76153 | 16 ft 2 in | 2027-01-01 | 1561, I-395 |
| ME | US 201 | 44.55894, -69.62791 | 14 ft 5 in | 2027-01-01 | 1528, RTE 201 |
| ME | US 201 | 44.55882, -69.62815 | 14 ft 5 in | 2027-01-01 | 1528, RTE 201 |
| ME | US 1A | 44.78103, -68.78201 | 14 ft 11 in | 2027-01-01 | 2857, STATE ROUTE 1A |
| ME | ME 6 | 45.46114, -69.62052 | 14 ft 6 in | 2027-01-01 | 0968, WEST ST RT 15 & 6 |
| ME | US 1 | 44.5174, -68.81414 | 14 ft 3 in | 2027-01-01 | 5891, US 1 & ROUTE 3 |
| ME | Brown Street | 43.68209, -70.35603 | 11 ft 5 in | 2027-01-01 | 0331, BROWN STREET |
| ME | Railroad Avenue | 45.35069, -69.05179 | 14 ft 1 in | 2027-01-01 | 0967, ELM CT & PLEASANT R. |
| ME | Broom Handle Road | 44.55495, -69.70972 | 13 ft 1 in | 2027-01-01 | 0570, BROOM HANDLE ROAD |
| ME | Railroad Avenue | 45.00512, -69.29703 | 17 ft 5 in | 2027-01-01 | 0826, RAILROAD AVENUE |
| ME | ME 89 | 46.87439, -67.98885 | 14 ft 7 in | 2027-01-01 | 5581, ROUTE 89 |
| ME | Saint John Street | 43.6558, -70.2803 | 14 ft 3 in | 2027-01-01 | 0327, SAINT JOHN STREET |
| ME | Mount Waldo Road | 44.59111, -68.8682 | 24 ft 10 in | 2027-01-01 | 1132, MOUNT WALDO RD |
| ME | Old Belfast Road | 44.60495, -68.87198 | 11 ft 4 in | 2027-01-01 | 1136, OLD BELFAST RD |
| ME | US 1A | 44.57664, -68.86086 | 14 ft 2 in | 2027-01-01 | 5386, US-1A |
| ME | Turner Street | 44.10037, -70.22724 | 14 ft 11 in | 2027-01-01 | 0046, TURNER ST |
| ME | US 201 | 44.58926, -69.59473 | 14 ft 7 in | 2027-01-01 | 1092, MAIN STREET |
| ME | Brown Street | 43.3701, -70.54014 | 10 ft 10 in | 2027-01-01 | 1268, BROWN STREET |
| ME | Sandy Point Road | 44.51462, -68.81249 | 13 ft 5 in | 2027-01-01 | 5388, SA 1-D TOWN WAY |
| PA | Lehigh Drive | 40.68671, -75.2106 | 18 ft 0.9 in | undated | 48202600800271, SR 2026 (LR 48111) |
| PA | Lehigh Drive | 40.68669, -75.2108 | 18 ft 0.9 in | undated | 48202600800271, SR 2026 (LR 48111) |
| PA | North Reading Avenue | 40.33755, -75.63356 | 14 ft 6.7 in | 2025-08-25 | 06206700200000, LR 284(N.READING AVE.) |
| PA | PA 568 | 40.28356, -75.87373 | 10 ft 11.9 in | 2025-08-14 | 06056802401203, SR 568(LR 06084) |
| PA | PA 12 | 40.37049, -75.93014 | 14 ft 8.6 in | 2023-04-20 | 06001200600901, SR  12(LR 784) |
| PA | PA 12 | 40.37043, -75.93009 | 14 ft 8.6 in | 2023-04-20 | 06001200600901, SR  12(LR 784) |
| PA | US 422 | 40.34667, -75.95358 | 16 ft 9.9 in | 2026-06-25 | 06042203420000, SR 422(LR 793) |
| PA | US 422 | 40.3466, -75.95361 | 16 ft 9.9 in | 2026-06-25 | 06042203420000, SR 422(LR 793) |
| PA | Pine Forge Road | 40.2826, -75.68558 | 12 ft 7.3 in | 2025-08-25 | 06203800101243, SR 2038 (LR 06102) |
| PA | State Hill Road | 40.33515, -75.96476 | 15 ft 0.9 in | 2023-06-13 | 06302300100627, SR 3023(LR 06038) |
| PA | State Hill Road | 40.33507, -75.96487 | 15 ft 0.9 in | 2023-06-13 | 06302300100627, SR 3023(LR 06038) |
| PA | PA 611 | 41.11748, -75.35344 | 16 ft 3.8 in | undated | 45061104000278, SR 611(LR 168) |
| PA | Cedar Crest Boulevard | 40.63413, -75.54148 | 15 ft 1.2 in | undated | 39101901001897, SR 1019 (LR 39040) |
| PA | Hap Arnold Boulevard | 41.18498, -75.43029 | 14 ft 5.6 in | undated | 45401300101005, SR 4013(LR 45036) |
| PA | Shimersville Road | 40.61162, -75.33655 | 18 ft 2.7 in | undated | 48201400200707, SR2014(LR48010)SAUCON CK |
| PA | PA 895 | 40.59974, -76.09124 | 14 ft 9.3 in | undated | 53089503800271, PA 895 (LR 466) |
| PA | PA 12 | 40.36801, -75.93709 | 14 ft 11.2 in | 2023-04-19 | 06001200500291, PA 12(WARREN ST.BYPASS) |
| PA | PA 12 | 40.36781, -75.93725 | 14 ft 11.2 in | 2023-04-19 | 06001200500291, PA 12(WARREN ST.BYPASS) |
| PA | PA 611 | 40.68737, -75.20516 | 16 ft 0.8 in | undated | 48061101700140, PA 611 (NORFOLK/SOUTHERN |
| PA | West State Street | 40.55268, -75.99362 | 14 ft 1.2 in | 2023-06-22 | 06402801001143, SR 4028 (LR 06046 SP.) |
| PA | PA 10 | 40.31263, -75.92407 | 15 ft 4 in | 2023-04-19 | 06001002900000, SR 10(LR 274) |
| PA | Iron Street | 40.67823, -75.23951 | 20 ft 6.1 in | undated | 48202600100843, SR 2026(LR 48126)IRON ST |
| PA | PA 61 | 40.41787, -75.93881 | 14 ft 5.6 in | 2023-04-28 | 06006101400000, SR 61 (LR 160) |
| PA | PA 61 | 40.4178, -75.93869 | 14 ft 5.6 in | 2023-04-28 | 06006101400000, SR 61 (LR 160) |
| PA | PA 412 | 40.60863, -75.33942 | 46 ft 5.6 in | undated | 48041201001890, SR 412 (P.B NE. SAU CK |
| PA | PA 412 | 40.60861, -75.3396 | 46 ft 5.6 in | undated | 48041201001890, SR 412 (P.B NE. SAU CK |
| PA | PA 309 | 40.89156, -75.99616 | 15 ft 10.8 in | undated | 53030904301001, PA 309(LR 185) |
| PA | PA 309 | 40.89141, -75.99638 | 15 ft 10.8 in | undated | 53030904301001, PA 309(LR 185) |
| PA | PA 61 | 40.37304, -75.93321 | 14 ft 9.6 in | 2025-04-08 | 06006100600000, SR 61(LR 160) |
| PA | PA 61 | 40.37284, -75.93333 | 14 ft 9.6 in | 2025-04-08 | 06006100600000, SR 61(LR 160) |
| PA | PA 54 | 40.81112, -76.10723 | 14 ft 9 in | undated | 53005403700000, PA 54 (LR 290) |
| PA | PA 54 | 40.8112, -76.10714 | 14 ft 9 in | undated | 53005403700000, PA 54 (LR 290) |
| PA | US 222 | 40.41445, -75.9323 | 14 ft 10.2 in | 2025-06-12 | 06022203420000, SR 0222-SH(LR1035) |
| PA | US 222 | 40.41421, -75.9323 | 14 ft 10.2 in | 2025-06-12 | 06022203420000, SR 0222-SH(LR1035) |
| PA | PATP | 40.60408, -75.57356 | 17 ft 0 in | undated | 39747699005811, PA TPK ( I-476) |
| PA | PATP | 40.60419, -75.57351 | 17 ft 0 in | undated | 39747699005811, PA TPK ( I-476) |
| MA | MA 114 | 42.55632, -70.96735 | 14 ft 3.6 in | 2026-05-21 | 8J2, ST114 ANDOVER ST |
| MA | US 6 | 41.70261, -70.08323 | 16 ft 1.7 in | 2025-10-22 | AQW, US  6 MID CAPE HWY |
| MA | Low Street | 42.80676, -70.87912 | 16 ft 6 in | 2025-12-17 | B6L, HWY   LOW STREET |
| MA | US 6 | 41.79794, -69.98761 | 17 ft 4.8 in | 2025-10-31 | AQV, US  6 & ROCK HARBOR RD |
| MA | Rock Harbor Road | 41.79828, -69.98753 | 17 ft 4.8 in | 2025-10-31 | AQV, US  6 & ROCK HARBOR RD |
| MA | Friedenfels Street | 42.81886, -70.87132 | 8 ft 6.7 in | 2025-12-09 | BYM, HWY   FRIEDENFELS STREET |
| MA | US 1 | 42.84965, -70.86538 | 17 ft 5.8 in | 2025-12-16 | C05, US  1 LAFAYETTE RD |
| UT | SR 112 | 40.55087, -112.31045 | 16 ft 10 in | 2023-10-03 | sign 30_118404, sign 16FT-10IN |
| UT | SR 112 | 40.55096, -112.31034 | 16 ft 10 in | 2023-10-03 | sign 30_118404, sign 16FT-10IN |
| UT | US 89 | 40.60807, -111.89058 | 16 ft 4.9 in | 2024-10-21 | 0C 942, UTA Overpass at 7850 South State in Midvale |
| UT | US 89 | 40.60824, -111.89076 | 16 ft 4.9 in | 2024-10-21 | 0C 942, UTA Overpass at 7850 South State in Midvale |
| UT | SR 173 | 40.65518, -111.8981 | 16 ft 1.9 in | 2024-10-03 | 0C 561, Union Pacific Railroad Overpass Bridge on 5300 So. |
| UT | SR 173 | 40.65532, -111.89805 | 16 ft 1.9 in | 2024-10-03 | 0C 561, Union Pacific Railroad Overpass Bridge on 5300 So. |
| UT | SR 266 | 40.67454, -111.89667 | 14 ft 10 in | 2025-08-02 | sign 30_178755, sign 14FT-10IN |
| UT | SR 266 | 40.67442, -111.89666 | 14 ft 10 in | 2025-08-02 | sign 30_178755, sign 14FT-10IN |
| UT | SR 154 | 40.49708, -111.91404 | 17 ft 1.9 in | 2024-11-21 | 0C 818, UPRR Bridge over Bangerter Highway at 14000 South |
| UT | SR 154 | 40.49689, -111.91418 | 17 ft 1.9 in | 2024-11-21 | 0C 818, UPRR Bridge over Bangerter Highway at 14000 South |
| UT | SR 194 | 40.41251, -111.88196 | 17 ft 6 in | 2025-08-03 | 0C 983, UTA, FRONT RUNNER OVER SR-194 |
| UT | SR 209 | 40.58792, -111.90277 | 17 ft 3 in | 2024-10-07 | 0C 807, UPRR Bridge over 90th South Street |
| UT | SR 209 | 40.5881, -111.90274 | 17 ft 3 in | 2024-10-07 | 0C 807, UPRR Bridge over 90th South Street |
| UT | SR 209 | 40.56609, -112.08903 | 15 ft 3.9 in | 2024-12-11 | 0D 449, Kennecott Railroad Bridge, East of Copperton |
| UT | SR 173 | 40.6528, -112.00426 | 17 ft 9.9 in | 2025-01-28 | 0C 895, Kearns Railroad Bridge over SR-173 |
| UT | SR 66 | 41.04603, -111.67534 | 14 ft 3 in | 2025-09-01 | sign 30_164625, sign 14´-3´´ |
| UT | SR 266 | 40.67445, -111.89413 | 14 ft 8 in | 2025-05-27 | 0C 385, TRAX Bridge over 45th South at 100 West |
| UT | SR 266 | 40.67454, -111.89413 | 14 ft 8 in | 2025-05-27 | 0C 385, TRAX Bridge over 45th South at 100 West |
| UT | SR 13 | 41.5296, -112.02968 | 15 ft 0 in | 2025-05-14 | 0C 147, UPRR Bridge over SR-13, North of Brigham City |
| UT | SR 71 | 40.52673, -111.90474 | 18 ft 0 in | 2024-11-21 | 0F 696, UPRR , UTA structure on SR-71, 12300 South |
| UT | SR 71 | 40.52684, -111.90474 | 18 ft 0 in | 2024-11-21 | 0F 696, UPRR , UTA structure on SR-71, 12300 South |
| UT | SR 171 | 40.69976, -111.90417 | 16 ft 6 in | 2024-10-21 | 0C 317, UPRR Bridge over 3300 South (SR-171) |
| UT | SR 171 | 40.69992, -111.90422 | 16 ft 6 in | 2024-10-21 | 0C 317, UPRR Bridge over 3300 South (SR-171) |
| UT | SR 154 | 40.59328, -111.97709 | 19 ft 1.9 in | 2024-12-05 | 0C 785, UTA bridge over Bangerter Highway at 8600 So. |
| UT | SR 154 | 40.59323, -111.97729 | 19 ft 1.9 in | 2024-12-05 | 0C 785, UTA bridge over Bangerter Highway at 8600 So. |
| UT | US 89 | 41.14416, -111.91856 | 15 ft 8 in | 2025-08-21 | 0C 487, Northery most UPRR structure over US-89 |
| UT | US 89 | 41.14137, -111.91669 | 15 ft 9 in | 2025-08-21 | 0C 488, South UPRR Overpass Bridge, North of Uintah Jct. |
| UT | (ramp) | 41.20359, -111.99215 | 19 ft 6.9 in | 2025-08-19 | 0C 486, Rail road Bridge over I-15 NB Off-Ramp at 31st St. |
| UT | I 80 | 40.97177, -111.43719 | 27 ft 0.9 in | 2024-08-06 | 0C 474, Railroad bridge at Echo Interchange |
| UT | I 80 | 40.97187, -111.43742 | 27 ft 0.9 in | 2024-08-06 | 0C 474, Railroad bridge at Echo Interchange |
| UT | (ramp) | 41.20208, -111.99532 | 17 ft 1.9 in | 2025-06-25 | 0C 485, UPRR Bridge over I-15 On-Ramp at 31st. Int. |
| UT | SR 23 | 41.84145, -112.00503 | 19 ft 3.6 in | 2025-07-09 | 0C 686, UPRR Over SR-23 at Cache Junction |
| UT | I 84 | 41.20275, -111.99426 | 17 ft 0 in | 2025-08-19 | 0C 458, UPRR Bridge at the 31st St. Intchg. in Ogden |
| UT | I 84 | 41.2029, -111.99397 | 17 ft 0 in | 2025-08-19 | 0C 458, UPRR Bridge at the 31st St. Intchg. in Ogden |
| NM | NM 90 | 32.64274, -108.34273 | 15 ft 0 in | 2024-03-23 | sign 37628, sign 15 FT.0 IN. |
| NM | NM 1 | 33.76569, -106.91004 | 14 ft 3 in | 2024-04-15 | sign 70965, sign 14FT 3IN |
| NM | NM 313 | 35.37486, -106.4901 | 13 ft 11 in | 2024-02-26 | sign 236111, sign 13 FT 11 IN |
| NM | I 25 Bus | 36.8914, -104.44134 | 15 ft 8 in | 2024-06-15 | sign 248190, sign 15FT 8IN |
| NM | I 25 Bus | 36.89146, -104.44123 | 15 ft 8 in | 2024-06-15 | sign 248190, sign 15FT 8IN |
| NM | Sugarite Avenue | 36.9057, -104.43808 | 14 ft 2 in | 2024-06-15 | sign 248457, sign 14FT 2IN |
| NM | US 56 | 36.36103, -104.59315 | 14 ft 9 in | 2024-09-07 | sign 256532, sign 14FT 9IN |
| KSS | County Road 360 | 38.54193, -99.10706 | 11 ft 6 in | 2023-06-13 | sign 8825073413599381960, sign 11 FT 6 IN |
| LN | Panama Road | 40.59559, -96.70121 | 13 ft 2 in | 2015-02-06 | sign W005, sign 13' 2" |
| LN | Pella Road | 40.55207, -96.70931 | 11 ft 11 in | 2017-02-15 | sign W061, sign 11' 11" |
| WY | US 30 | 41.12385, -104.83776 | 18 ft 7 in | 2022-09-15 | 142732, W LINCOLNWAY / I 80 BUS |
| WY | I 25 | 42.85674, -106.29406 | 14 ft 11 in | 2025-08-12 | 10874, I 25 (over I 25, US 20, US 26) |
| WY | I 25 | 42.85672, -106.29428 | 15 ft 5 in | 2025-08-12 | 10879, I 25 (over I 25, US 20, US 26) |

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
