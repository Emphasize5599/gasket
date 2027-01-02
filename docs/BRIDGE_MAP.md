# Where listed bridges are on the map

The lists of weight limits, closed bridges and low framing give a position and a road name from the states and the federal file. Both are often a little off: the point lies up to 150 m away, or the map calls the road something else (`E1100` is Southwest 44th Street). About 4% of the weight-limited bridges were therefore crossed without a word. Now each bridge is matched once, when the lists are made, to its real road in OpenStreetMap, and the app gets the place, the direction and the map's name with the list.

## What the app does with it

`crossing()` in `assets/web/lowbridges.js` decides for all three lists.

| Match | On that road | On another road |
| --- | --- | --- |
| **Certain** | at the matched place (15 m), in its direction (35°), by the map's or the listed name: certain. Over the limit, the route goes around | nothing. Exceptions, both a warning: within 8 m in the same direction by another name; the same road 15 to 30 m off, unless it is one-way (then it can be the other half of a divided road) |
| **Doubtful** | a warning, at the listed place or the matched one. Never certain because of the match; the rules from before stay | as before |
| **Not found** | as before: the listed point and name | as before: over water or a railroad within 8 m, a warning |

So silence means that the bridge is known to be on another road, or that neither its name nor its place fits. Limits that can't be told apart (`twin`, two halves of a divided road with different limits) still only warn. Local closed bridges (kind `l`) are still told only when certain.

## How a bridge is matched

`match()` in `tools/gen-bridge-map.js` looks at all roads, railroads and water within 200 m. Each road gets points for: the listed name; a bridge on the map; crossing what the list names, or at least something of that kind; the listed length. It loses points for distance, for being a driveway or track, a ramp when the list doesn't say so (and the reverse), a new road where the list says OLD.

**Certain** only when one of these holds:

| Kind | Rule |
| --- | --- |
| its name, on a bridge or over water or a railroad | at most 150 m off, and no other road nearly as good |
| its name, no bridge marked | at most 15 m off (100 m when it is the only road), no second road by that name, and not over another road |
| the only road there | another name or none, with a bridge or the right kind of crossing, at most 30 m off; up to 100 m only with a bridge of the listed length over such a thing |
| a bridge over what the list names | at most 60 m off, clearly the best |
| the only bridge that fits | at most 15 m off, of about the listed length |
| the only road for 100 m | at most 15 m off, 60 m long at most, and the list doesn't give a street by another name |

**Numbers that contradict each other** are never certain: a US route or interstate in the list and another number on the map. An interstate the list doesn't name is left out altogether (US 20 over IL 64 near Chicago is listed at a point on I-294), or doubtful when the list gives no number.

**A frontage or service road** (`IH 20 NFR`, `IH 610 NBFR`, `I-80 Service Road`) is never matched to the interstate beside it, and in the app a route on the interstate is never on that bridge.

**Very long bridges:** the place stays at the listed point, at least 20 m onto the deck, not in its middle.

**Never:** a road that runs beneath the bridge; a road named as the one crossed; the main road for an entrance or private drive beside it (`FIELD ENTRANCE`, `RT SIDE PVT`).

Everything else is doubtful. The reason is kept with each bridge in `tools/bridge-map.json`.

## Listed at a wrong place

The old federal copy has some bridges far from where they are. The match then took the road it found there. Hazelton Road's closed bridge over the White River in Indiana (7 ft) was listed 1.2 km west, on US 41, so trucks were sent off US 41. Found on 2027-01-01.

`tools/gen-bridge-moved.js` compares the certain matches with the 2026 federal file, which has better places. 3,598 could be compared (same state and number); the others come from state lists or have another number now. 105 were farther from the 2026 place than 150 m and half the bridge. They were matched again there, by the same rules: 93 are certain, most by the listed name; 12 are doubtful and only warn. Nine were more than 5 km off.

The results are in `tools/bridge-moved.json`, with the reason, and replace the lines of `bridge-map.json`. To undo one, delete its line and make the lists again. Assumption: where the two federal files put a bridge in different places, the newer one is right.

## The files

- `tools/bridge-map.json`: one line a bridge with the listed place and names, `s` certain, `d` doubtful, `n` not found, the place, the direction, the map's names when the listed one doesn't fit, the way's number and why. **To undo one,** delete its line and make the lists again. To stop using a place but keep it from being looked up again, change `s` to `n`.
- In the lists: the parts `map` (and `acrossMap` in the low bridges). They go by row number, so `attach()` puts them in last, after any sorting. The rows themselves are unchanged, so an app from before this reads a newer list as always. That's why the lists' format number stays 1.
- New bridges: `node tools/gen-bridge-map.js FOLDER --fetch` looks up only places it doesn't have, then run the three list generators and `node tools/road-data.js base`.
- The road-data job (docs/ROAD_UPDATES.md) takes the matches from `bridge-map.json` and looks up bridges that aren't in it, at most 400 a run. When the map server doesn't answer, those bridges go without a match, as before. A match that gets lost counts as "held back less" and is listed in the report.
- The server (overpass-api.de) refuses for up to an hour after about 30 quick requests, so a full run from nothing takes hours.

## License

The matches are made from OpenStreetMap: © OpenStreetMap contributors, Open Database License 1.0. They are a separate part of each list with that credit, as in the railroad list. Limits, clearances and listed names don't come from OpenStreetMap.

## Names

The lists cut names short. `SHORT` in `lowbridges.js` writes them out before comparing: CRK, CK = CREEK, BRG = BRIDGE, MTN = MOUNTAIN, CH ROAD = CHURCH ROAD, EIGHTH = 8TH, FIVE = 5, MLK = MARTIN LUTHER KING and others. Names that are the same word for word always fit, also short ones like MO E or Road C. In `SR 173 ST 173` the ST is State, not 173rd. A plural S on longer words doesn't count (OFFUTT, Offutts), nor do accents.

## Results (2027-01-01)

| List | Certain | Doubtful | Not found |
| --- | --- | --- | --- |
| Weight limits | 5,608 | 442 | 5 |
| Weight limits, tons unknown | 218 | 37 | 2 |
| Closed | 2,736 | 658 | 85 |
| Low framing | 2,070 | 516 | 27 |
| **All 12,404** | **10,632 (86%)** | **1,653 (13%)** | **119 (1%)** |

Counted again after the wrong places (below) were corrected and the replaced Oklahoma bridges left out. The numbers under this line and the table by state are from before that.

How far the certain ones moved: 5,146 less than 5 m, 3,207 5 to 15 m, 1,403 15 to 30 m, 747 30 to 60 m, 260 60 to 100 m, 141 100 to 152 m. 3,711 got the map's name because the listed one doesn't fit.

**Checked by eye:** 100 random certain matches from all 50 states, Washington DC and Puerto Rico on USGS aerial photos. 99 on the right road, 1 wrong (a field entrance matched to the main road; that rule is fixed). All 167 certain matches on an interstate were checked too: 160 are listed by its number, the other 7 one by one. In at least two of the 100, trees hide the bridge, so only name and place speak for it. A photo doesn't show a road's name.

**The silent cases of the server test** (semi, 80,000 lb), replayed with the app's own check: of 82 weight-limited bridges that were silent and could be replayed with a match, 34 are now avoided and 21 warned about. Most of the rest are an interstate under the listed road, or a road beside the creek. Of 566 local closed bridges, 467 are now told. Of 264 weight-limited bridges passed in silence 15 to 120 m from the listed point, 32 are now avoided and 52 warned about; the rest are on another road, or the route turns off before the bridge. The saved lines hold only the points within 150 m, so both replays extend them straight on.

### By state

Certain / doubtful / not found.

| State | weight | weight, tons unknown | closed | low framing | all |
| --- | --- | --- | --- | --- | --- |
| not placed in a state | 4 / 2 / 0 | 2 / 1 / 0 | 6 / 1 / 1 | 16 / 11 / 1 | 28 / 15 / 2 |
| AK | 1 / 0 / 0 |  | 11 / 9 / 1 | 4 / 1 / 3 | 16 / 10 / 4 |
| AL | 3 / 2 / 0 | 1 / 1 / 0 | 135 / 42 / 10 | 24 / 6 / 1 | 163 / 51 / 11 |
| AR | 308 / 8 / 2 | 4 / 0 / 0 | 30 / 5 / 1 | 8 / 4 / 0 | 350 / 17 / 3 |
| AZ | 1 / 0 / 0 |  | 4 / 5 / 0 | 17 / 9 / 0 | 22 / 14 / 0 |
| CA |  | 8 / 0 / 0 | 65 / 18 / 2 | 76 / 37 / 1 | 149 / 55 / 3 |
| CO | 61 / 1 / 0 | 2 / 0 / 0 | 9 / 2 / 0 | 9 / 9 / 0 | 81 / 12 / 0 |
| CT | 13 / 1 / 0 | 4 / 0 / 0 | 9 / 1 / 0 | 22 / 8 / 0 | 48 / 10 / 0 |
| DC |  |  |  | 1 / 6 / 0 | 1 / 6 / 0 |
| DE | 13 / 0 / 0 |  | 0 / 1 / 0 | 5 / 0 / 0 | 18 / 1 / 0 |
| FL | 1 / 0 / 0 | 16 / 0 / 0 | 22 / 11 / 1 | 9 / 7 / 0 | 48 / 18 / 1 |
| GA | 687 / 23 / 0 | 2 / 0 / 0 | 49 / 5 / 0 | 11 / 2 / 0 | 749 / 30 / 0 |
| HI |  | 11 / 1 / 1 |  | 2 / 2 / 0 | 13 / 3 / 1 |
| IA | 207 / 13 / 2 |  | 214 / 50 / 4 | 132 / 12 / 0 | 553 / 75 / 6 |
| ID | 1 / 0 / 0 | 1 / 0 / 0 | 6 / 3 / 0 | 18 / 3 / 1 | 26 / 6 / 1 |
| IL | 133 / 12 / 0 | 3 / 2 / 0 | 120 / 12 / 0 | 53 / 12 / 0 | 309 / 38 / 0 |
| IN | 1 / 0 / 0 | 2 / 0 / 0 | 89 / 24 / 2 | 128 / 20 / 0 | 220 / 44 / 2 |
| KS | 15 / 1 / 0 | 3 / 1 / 0 | 82 / 11 / 0 | 18 / 5 / 0 | 118 / 18 / 0 |
| KY | 351 / 5 / 0 | 0 / 1 / 0 | 75 / 14 / 0 | 22 / 3 / 0 | 448 / 23 / 0 |
| LA | 471 / 15 / 0 | 7 / 0 / 1 | 93 / 16 / 6 | 40 / 5 / 0 | 611 / 36 / 7 |
| MA | 2 / 0 / 0 | 8 / 2 / 0 | 52 / 6 / 0 | 41 / 19 / 0 | 103 / 27 / 0 |
| MD | 21 / 1 / 0 |  | 15 / 9 / 1 | 50 / 15 / 2 | 86 / 25 / 3 |
| ME |  |  | 12 / 2 / 0 | 24 / 4 / 0 | 36 / 6 / 0 |
| MI |  | 5 / 1 / 0 | 2 / 1 / 0 | 16 / 12 / 0 | 23 / 14 / 0 |
| MN | 197 / 5 / 0 |  | 49 / 13 / 4 | 6 / 5 / 2 | 252 / 23 / 6 |
| MO | 119 / 8 / 0 | 8 / 0 / 0 | 198 / 38 / 1 | 46 / 17 / 2 | 371 / 63 / 3 |
| MS | 9 / 6 / 0 | 7 / 1 / 0 | 141 / 20 / 1 | 17 / 4 / 0 | 174 / 31 / 1 |
| MT | 36 / 2 / 0 | 1 / 1 / 0 | 29 / 10 / 0 | 32 / 2 / 0 | 98 / 15 / 0 |
| NC | 204 / 5 / 1 |  | 57 / 17 / 5 | 13 / 13 / 1 | 274 / 35 / 7 |
| ND | 57 / 5 / 0 |  | 66 / 19 / 10 | 18 / 1 / 0 | 141 / 25 / 10 |
| NE | 278 / 32 / 0 | 1 / 0 / 0 | 100 / 66 / 4 | 32 / 5 / 0 | 411 / 103 / 4 |
| NH |  | 1 / 0 / 0 | 13 / 2 / 0 | 49 / 2 / 0 | 63 / 4 / 0 |
| NJ | 35 / 2 / 0 | 3 / 0 / 0 | 16 / 4 / 1 | 58 / 18 / 2 | 112 / 24 / 3 |
| NM | 1 / 0 / 0 | 3 / 0 / 0 | 18 / 0 / 1 | 9 / 1 / 0 | 31 / 1 / 1 |
| NV | 1 / 0 / 0 |  | 0 / 2 / 0 | 3 / 3 / 0 | 4 / 5 / 0 |
| NY | 105 / 25 / 0 |  | 89 / 13 / 0 | 221 / 94 / 4 | 415 / 132 / 4 |
| OH | 84 / 6 / 0 |  | 69 / 23 / 3 | 112 / 18 / 0 | 265 / 47 / 3 |
| OK | 1238 / 239 / 0 | 1 / 0 / 0 | 112 / 25 / 4 | 37 / 6 / 0 | 1388 / 270 / 4 |
| OR | 22 / 1 / 0 | 33 / 6 / 0 | 13 / 6 / 4 | 58 / 4 / 0 | 126 / 17 / 4 |
| PA | 188 / 15 / 0 | 2 / 0 / 0 | 223 / 57 / 1 | 270 / 48 / 3 | 683 / 120 / 4 |
| PR |  | 24 / 4 / 0 | 39 / 20 / 2 | 2 / 2 / 0 | 65 / 26 / 2 |
| RI | 22 / 2 / 0 |  | 2 / 0 / 0 | 5 / 1 / 0 | 29 / 3 / 0 |
| SC | 9 / 0 / 0 | 3 / 0 / 0 | 105 / 15 / 1 | 10 / 3 / 0 | 127 / 18 / 1 |
| SD |  | 3 / 0 / 0 | 55 / 2 / 4 | 11 / 1 / 0 | 69 / 3 / 4 |
| TN | 71 / 12 / 0 | 27 / 10 / 0 | 54 / 29 / 7 | 16 / 5 / 0 | 168 / 56 / 7 |
| TX | 386 / 18 / 0 |  | 66 / 9 / 1 | 44 / 7 / 0 | 496 / 34 / 1 |
| UT | 6 / 0 / 0 | 3 / 1 / 0 | 0 / 1 / 0 | 1 / 1 / 0 | 10 / 3 / 0 |
| VA | 202 / 4 / 0 | 1 / 0 / 0 | 45 / 2 / 1 | 22 / 7 / 1 | 270 / 13 / 2 |
| VT | 9 / 0 / 0 |  | 19 / 3 / 0 | 104 / 14 / 1 | 132 / 17 / 1 |
| WA | 26 / 1 / 0 | 21 / 0 / 0 | 17 / 9 / 0 | 66 / 9 / 0 | 130 / 19 / 0 |
| WI | 42 / 1 / 0 |  | 31 / 5 / 0 | 19 / 3 / 0 | 92 / 9 / 0 |
| WV | 229 / 37 / 0 | 0 / 1 / 0 | 4 / 0 / 0 | 44 / 3 / 0 | 277 / 41 / 0 |
| WY |  |  | 6 / 0 / 1 | 6 / 0 / 2 | 12 / 0 / 3 |

## Bridges the truck passes under

The matches for the other list, and their rules, are in [UNDER_MAP.md](UNDER_MAP.md). This was the first check, of 3,899 of its 19,756 bridges (those with a highway number on both roads first, then random ones), before anything was matched.

| Result | Bridges |
| --- | --- |
| The listed road runs beneath a bridge within 40 m | 2,550 (65%) |
| The same, 40 to 115 m away | 138 (4%) |
| The two roads are swapped on the map (all nine at least 422 cm, so none is low for a 13 ft 6 in truck) | 9 (0.2%) |
| A road runs beneath, by another name | 756 (19%) |
| The listed road is there, but the map has no bridge over it | 156 (4%) |
| Nothing of it on the map | 290 (7%) |

Only the 147 in rows two and three are clearly off. The last three rows can't be told from the map alone. IL 64 under US 20 near Chicago isn't swapped: IL 64 runs beneath I-294 and beneath a US 20 ramp 25 m beside it.

