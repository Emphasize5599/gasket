# Newer official numbers for the bridge lists

Done 2026-12-23. Every state with rows in the bridge lists was compared with newer official data, for clearances and posted weights. Older numbers stay unless a newer official source is clearly about the same bridge.

| File | What it does |
|---|---|
| `tools/gen-bridge-updates.js` | compares the lists with the newer data; the rules are in `decide()` and `signs()` |
| `tools/bridge-updates.json` | the result: one line per corrected or added bridge, with source and date |
| `tests/bridge-updates.test.js` | tests |

The three list generators (`gen-low-bridges.js`, `gen-rail-bridges.js`, `gen-bridge-weights.js`) read the result. **To undo a correction**, delete its line in `bridge-updates.json` and run that list's generator again.

## What changed

| List | Before | Now |
|---|---|---|
| Low bridges the road goes under | 18,745 | 19,609 (765 changed, 1,059 added; bridges now above 15 ft 1 in drop out) |
| Bridges with low framing above the deck | 2,476 | 2,620 (81 changed, 188 added) |
| Railroad bridges with a height from a state or federal list | 1,444 | 2,171 |
| Posted weight limits with tons | 2,079 | 4,510 (1,478 from Oklahoma, 628 from the federal file, 181 from Texas, 127 from Missouri, 13 from Connecticut, 4 from Washington) |
| Marked posted, tons unknown | 410 | 367 |

For a 13 ft 6 in rig plus 3 in, 316 bridges are newly too low and 30 no longer are.

## Rules

**Clearances**

1. The same bridge means: the same number, or the number the new file gives as its previous one, within 500 m. If the new file mixes up bridges with the same number, only the part with our road names counts.
2. A difference up to 5 cm (2 in) is the same height. New York's new numbers are whole feet, so an old height within the same foot stays.
3. **Lower:** taken. Exceptions: only the edge dropped a lot while the lane is as before; on interstates and freeways, only the edge is low; under 5 ft, a mistake.
4. **Higher:** taken only if it was measured later and every road beneath has a height. A rise over 35 cm (14 in) also needs work or a rebuild listed since 2022. All 40 such raises have that.
5. If the state's own list still has the old height, it stays.
6. A bridge missing from the new file, or without a height there, stays as it was.
7. New low bridges are added, except where only the edge of the road is low, or for a freeway under 14 ft that the older copy doesn't have.
8. A freeway bridge listed under 10 ft is a typing mistake and is left out (13, such as I-35 in Austin at 1 ft; `mistake()` in `gen-low-bridges.js`). On other roads a height of 5 ft or less stays in the list, but the app only says that the real height isn’t known.

**Weights from the federal file**

1. Used only for states without a list of their own, and not for Virginia, Louisiana and Alabama, which the owner left out. Missouri and Oklahoma have their own lists, so the federal tons aren't used there either. Texas and Washington use both, because their own lists don't have every bridge; a bridge in the state's list isn't taken from the federal file as well.
2. Only posted tons for the ordinary trucks: type 3, 3S2 and 3-3. A 3S2 or 3-3 limit is for combinations. Limits for emergency vehicles and trucks with 4 to 7 axles never count.
3. "No longer posted" only removes a note about unknown tons. It never removes a limit.
4. Missouri's 2018 list gives way to MoDOT's undated but newer layer. 13 of its limits are gone because a new bridge (2019 or later, not posted) stands within 100 m on the same road over the same thing (`replaced` in the file).

5. Texas's list doesn't say when a sign is only for emergency vehicles or trucks with 4 to 7 axles. The federal file does; those bridges are left out (`texas` in the file: `x`). Where the federal file has no tons, the Texas limit only warns.

## Sources

| Source | Date | Terms, as stated | Used for |
|---|---|---|---|
| [National Bridge Inventory 2026](https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm) | 2026-08-04 | public domain | all states and Puerto Rico |
| [Connecticut CTDOT bridges](https://services1.arcgis.com/FCaUeJ5SOVtImake/arcgis/rest/services/CTDOT_Bridges/FeatureServer/0) | updated nightly, read 2026-12-23 | disclaimer only | clearances, railroad bridges, weights |
| [Ohio ODOT bridges](https://services1.arcgis.com/1AlElnGrgBM62OSj/arcgis/rest/services/View_Bridges_gdb/FeatureServer/0) | 2026-10-12 | public information | clearances, railroad bridges |
| [Minnesota MnDOT bridges](https://webgis.dot.state.mn.us/65agsf1/rest/services/sdw_infra/BRIDGES/MapServer/0) | 2026-07-07 | no restriction, credit appreciated | clearances, railroad bridges |
| [District of Columbia clearances](https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Transportation_WebMercator/MapServer/3) | 2026-05 | CC BY 4.0 | clearances, railroad bridges |
| [Washington WSDOT bridges](https://data.wsdot.wa.gov/arcgis/rest/services/Shared/BridgeData/MapServer/2) | 2026-12-23 | planning use only; the user agrees to **indemnify WSDOT** | clearances, railroad bridges |
| [Missouri MoDOT Restricted Structures](https://mapping.modot.org/arcgis/rest/services/MotorCarrier/RestrictedStructures/MapServer/0) | undated, newer than 2025-12-31, read 2026-12-24 | none stated | weights, warn only |
| Oklahoma ODOT bridges, [on](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OnSystem_Bridges/FeatureServer/0) and [off](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OffSystem_Bridges/FeatureServer/0) the state system | edited 2026-12-21 | "Authorized reference use only." On by the owner's decision, see [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md) | clearances, railroad bridges, weights |
| [Texas TxDOT load restricted bridges](https://maps.dot.state.tx.us/arcgis/rest/services/LRBM/MapServer/0) | 2026-05-30 | copyright TxDOT, for information only. On by the owner's decision | weights |
| [Washington WSDOT truck restrictions](https://wsdot.com/travel/real-time/truck-restrictions) | live, read 2026-12-23 | none seen on the page | weights |
| [Pennsylvania PennDOT bridges](https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0) | 2026-11-23 | informational and planning purposes | clearances |

The older copy of the low bridge list is the federal one of June 2025, edited 2025-08-11. The federal site answered with an error all day, so its 2026 files were read from the Internet Archive (copies of 2026-11-08).

**Not used**

| Source | Why |
|---|---|
| [Texas clearances](https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Vertical_Clearances/FeatureServer/0) (2025-01) | only ranges ("between 14 and 16 feet"), and they don't agree with the signs, see below. Texas heights come from the federal file |
| Texas DMV's [low clearance pages](https://www.txdmv.gov/motor-carriers/low-clearance) | no date, bridge numbers or positions; still lists Dalhart's old road |
| Tennessee's [posted bridge PDFs](https://www.tn.gov/tdot/traffic-operations-division/oversize---overweight-permits/bridge-information.html) | the site refuses automated reading. Tennessee's 81 limits come from the federal file |
| South Carolina | one posted load per bridge, not per kind of truck |
| Delaware, Alaska | posted, but no tons |
| Michigan | no heights and no tons |
| West Virginia's own layer | empty |

**Texas's ranges, tried and not used.** Of 126 railroad bridges in and around Texas that have both a range and a known height, 17 are signed lower than the range: mostly 13 ft 8 in to 13 ft 11 in against "between 14 and 16", and once 13 ft 6 in against "between 16 and 18" (SH 183). Reading a range as "it fits" could send a truck into such a bridge. 115 bridges are in the range "less than 14 feet"; 61 of them have no low bridge nearby in our lists, mostly highway turnarounds and small streets. The range gives no height, so they aren't in the app.

## Per state, low bridges and tons

"Our low bridges" is the federal copy of June 2025 under 15 ft 1 in, beneath or above the deck, before the list drops rows. Lowered, raised and added include the state lists. "Newest inspection" is the latest among our low bridges in the 2026 file. Tons are from the 2026 federal file. An empty cell for tons means none used, not that the state has no posted bridges.

| State | Our low bridges | Newest inspection | Same | Lowered | Raised | Added | Kept against a higher or odd number | No height in the new file | Not matched | Railroad heights | Tons |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AK | 18 | 2026-02 | 10 | 0 | 0 | 0 | 1 | 0 | 7 |  | 1 |
| AL | 93 | 2026-05 | 61 | 6 | 2 | 27 | 4 | 4 | 16 |  |  |
| AR | 91 | 2026-06 | 81 | 3 | 1 | 1 | 1 | 1 | 4 |  |  |
| AZ | 156 | 2026-01 | 79 | 0 | 0 | 2 | 1 | 0 | 76 |  | 1 |
| CA | 1339 | 2026-05 | 1246 | 2 | 1 | 12 | 2 | 55 | 33 |  |  |
| CO | 101 | 2026-02 | 63 | 2 | 17 | 17 | 10 | 4 | 5 |  | 2 |
| CT | 692 | 2026-03 | 277 | 24 | 3 | 12 | 24 | 350 | 14 | 15 |  |
| DC | 98 | 2025-12 | 76 | 4 | 0 | 11 | 1 | 2 | 19 | 56 |  |
| DE | 41 | 2026-02 | 41 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |
| FL | 404 | 2026-01 | 379 | 4 | 1 | 3 | 1 | 1 | 18 |  |  |
| GA | 88 | 2025-12 | 81 | 0 | 0 | 1 | 1 | 4 | 2 |  |  |
| HI | 26 | 2025-08 | 16 | 2 | 4 | 3 | 0 | 4 | 0 |  |  |
| IA | 257 | 2026-06 | 147 | 22 | 2 | 8 | 1 | 74 | 11 |  | 60 |
| ID | 84 | 2026-03 | 66 | 0 | 2 | 0 | 2 | 1 | 13 |  |  |
| IL | 443 | 2026-02 | 345 | 0 | 43 | 378 | 44 | 1 | 10 |  |  |
| IN | 564 | 2026-04 | 479 | 11 | 13 | 11 | 4 | 34 | 23 |  | 2 |
| KS | 253 | 2025-12 | 67 | 0 | 0 | 5 | 1 | 170 | 15 |  |  |
| KY | 215 | 2025-12 | 183 | 1 | 9 | 7 | 4 | 7 | 11 |  |  |
| LA | 191 | 2025-12 | 78 | 6 | 13 | 33 | 26 | 54 | 14 |  |  |
| MA | 1079 | 2026-02 | 1037 | 20 | 1 | 5 | 9 | 9 | 3 |  |  |
| MD | 447 | 2026-03 | 108 | 8 | 91 | 20 | 81 | 111 | 48 |  | 21 |
| ME | 177 | 2026-04 | 35 | 1 | 4 | 2 | 3 | 80 | 54 |  |  |
| MI | 1060 | 2026-06 | 27 | 0 | 0 | 1 | 2 | 993 | 38 |  |  |
| MN | 129 | 2026-04 | 86 | 11 | 5 | 99 | 18 | 2 | 17 | 320 |  |
| MO | 382 | 2026-04 | 282 | 1 | 14 | 3 | 18 | 40 | 27 |  |  |
| MS | 186 | 2026-01 | 44 | 5 | 3 | 2 | 5 | 125 | 4 |  | 13 |
| MT | 191 | 2026-01 | 163 | 2 | 5 | 7 | 3 | 4 | 14 |  | 13 |
| NC | 331 | 2025-12 | 263 | 17 | 5 | 25 | 17 | 5 | 24 |  |  |
| ND | 56 | 2025-11 | 47 | 1 | 4 | 0 | 1 | 1 | 2 |  | 52 |
| NE | 70 | 2026-02 | 61 | 2 | 0 | 2 | 0 | 1 | 6 |  |  |
| NH | 196 | 2026-04 | 184 | 7 | 0 | 0 | 1 | 0 | 4 |  |  |
| NJ | 1228 | 2026-04 | 566 | 34 | 25 | 33 | 56 | 318 | 229 |  | 21 |
| NM | 69 | 2026-04 | 29 | 0 | 0 | 0 | 0 | 0 | 40 |  | 1 |
| NV | 118 | 2025-11 | 64 | 4 | 6 | 8 | 7 | 25 | 12 |  | 1 |
| NY | 3124 | 2026-03 | 3008 | 4 | 18 | 26 | 34 | 8 | 52 |  |  |
| OH | 1388 | 2026-06 | 487 | 29 | 19 | 132 | 129 | 649 | 42 | 102 | 66 |
| OK | 251 | 2026-03 | 207 | 11 | 4 | 84 | 5 | 1 | 26 | 108 |  |
| OR | 152 | 2026-02 | 127 | 2 | 0 | 0 | 3 | 5 | 15 |  |  |
| PA | 2018 | 2026-06 | 274 | 10 | 5 | 4 | 6 | 1591 | 135 |  |  |
| PR | 83 | 2026-02 | 5 | 0 | 0 | 0 | 0 | 66 | 12 |  |  |
| RI | 173 | 2026-05 | 90 | 4 | 3 | 0 | 5 | 1 | 70 |  |  |
| SC | 86 | 2026-03 | 12 | 0 | 0 | 1 | 2 | 65 | 7 |  |  |
| SD | 96 | 2025-10 | 89 | 0 | 0 | 3 | 0 | 0 | 7 |  |  |
| TN | 359 | 2025-12 | 330 | 7 | 1 | 0 | 4 | 9 | 8 |  | 81 |
| TX | 902 | 2026-02 | 288 | 84 | 13 | 184 | 49 | 429 | 39 |  | 178 |
| UT | 63 | 2025-12 | 41 | 9 | 2 | 8 | 3 | 1 | 7 |  | 6 |
| VA | 443 | 2026-05 | 382 | 2 | 2 | 5 | 4 | 22 | 31 |  |  |
| VT | 256 | 2026-04 | 210 | 18 | 7 | 1 | 11 | 2 | 8 |  |  |
| WA | 256 | 2025-12 | 172 | 8 | 1 | 68 | 15 | 47 | 13 | 150 | 11 |
| WI | 391 | 2026-01 | 348 | 1 | 15 | 3 | 13 | 3 | 11 |  |  |
| WV | 274 | 2026-06 | 60 | 1 | 54 | 7 | 21 | 121 | 17 |  | 217 |
| WY | 132 | 2026-03 | 106 | 4 | 6 | 12 | 2 | 0 | 14 |  |  |
| **All** | 21320 | | 13007 | 394 | 424 | 1276 | 655 | 5500 | 1327 | 751 | 747 |

Checked with the 2026 file and nothing to change for clearances: Alaska, Delaware, New Mexico, Puerto Rico. No height changed, and only a few bridges were added, in Arizona, Georgia, Kansas, Michigan, South Carolina and South Dakota. Arizona, New Mexico, New Jersey, Maine, Rhode Island and Pennsylvania have many bridges the new file doesn't clearly match; those are unchanged.

**Weights:** Missouri: a newer source was found, see rule 4. MoDOT's list of weight restricted bridges of [May 2023](https://www.modot.org/media/45673) names 900 bridges but no tons, so it isn't used. Kentucky, Pennsylvania, Minnesota, Illinois, Wisconsin, Kansas, Georgia, Arkansas, New York, North Carolina and Oregon keep their own lists, read the same day. No newer list with tons was found for Hawaii, Puerto Rico, South Carolina, Mississippi's state roads and Massachusetts. The others were not searched one by one; for them only the federal file was used.

## Where it stays thin

- **5,500 of the 21,320 low bridges have no height in the 2026 file**, mostly Pennsylvania (1,591), Michigan (993), Ohio (649), Texas (429), Connecticut (350) and New Jersey (318). The new format doesn't require one off the national highway system. Their old heights stay.
- 1,327 weren't matched for certain: 131 not found, 1,196 found under another place or name.
- 224 of our low bridges are marked closed in the new file. They stay in the list.
- Federal numbers can be wrong. Kept or not added because of doubt: 655 (last clearance column) and others of new bridges; the generator prints the reasons.
- US 281's exit ramp in San Antonio (17 ft 8 in to 13 ft) and a ramp to I-215 south in Las Vegas (17 ft 6 in to 12 ft 3 in) are large drops that nobody checked against a picture.
- News, not checked with an official source: a 17-ton limit on Washington Crossing-Pennington Road over the CSX tracks in Mercer County, NJ. It isn't in the list. Bobtown Road's bridge in Greene County, PA (25 and 30 tons) already was.
- Nothing was compared with real signs, and nothing ran on a phone.
