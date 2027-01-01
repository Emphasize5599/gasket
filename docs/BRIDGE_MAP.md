# Where listed bridges are on the map

The lists of weight limits, closed bridges and low framing give a position and a road name from the states and the federal file. Both are often a little off: the point lies up to 150 m away, or the map calls the road something else (`E1100` is Southwest 44th Street). About 4% of the weight-limited bridges were therefore crossed without a word. Now each bridge is matched once, when the lists are made, to its real road in OpenStreetMap, and the app gets the place, the direction and the map's name with the list.

## What the app does with it

`crossing()` in `assets/web/lowbridges.js` decides for all three lists.

| Match | On that road | On another road |
| --- | --- | --- |
| **Certain** | at the matched place (15 m), in its direction (35°), by the map's or the listed name: certain. Over the limit, the route goes around | nothing. Exception: within 8 m in the same direction by another name, a warning |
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

**Never:** a road that runs beneath the bridge; a road named as the one crossed; the main road for an entrance or private drive beside it (`FIELD ENTRANCE`, `RT SIDE PVT`).

Everything else is doubtful. The reason is kept with each bridge in `tools/bridge-map.json`.

## The files

- `tools/bridge-map.json`: one line a bridge with the listed place and names, `s` certain, `d` doubtful, `n` not found, the place, the direction, the map's names when the listed one doesn't fit, the way's number and why. **To undo one,** delete its line and make the lists again. To stop using a place but keep it from being looked up again, change `s` to `n`.
- In the lists: the parts `map` (and `acrossMap` in the low bridges). They go by row number, so `attach()` puts them in last, after any sorting. The rows themselves are unchanged, so an app from before this reads a newer list as always. That's why the lists' format number stays 1.
- New bridges: `node tools/gen-bridge-map.js FOLDER --fetch` looks up only places it doesn't have, then run the three list generators and `node tools/road-data.js base`.
- The road-data job (docs/ROAD_UPDATES.md) takes the matches from `bridge-map.json` and looks up bridges that aren't in it, at most 400 a run. When the map server doesn't answer, those bridges go without a match, as before. A match that gets lost counts as "held back less" and is listed in the report.
- The server (overpass-api.de) refuses for up to an hour after about 30 quick requests, so a full run from nothing takes hours.

## License

The matches are made from OpenStreetMap: © OpenStreetMap contributors, Open Database License 1.0. They are a separate part of each list with that credit, as in the railroad list. Limits, clearances and listed names don't come from OpenStreetMap.

## Names

The lists cut names short. `SHORT` in `lowbridges.js` writes them out before comparing: CRK, CK = CREEK, BRG = BRIDGE, MTN = MOUNTAIN, CH ROAD = CHURCH ROAD, EIGHTH = 8TH, FIVE = 5, MLK = MARTIN LUTHER KING and others. A plural S on longer words doesn't count (OFFUTT, Offutts), nor do accents.

<!-- NUMBERS -->
