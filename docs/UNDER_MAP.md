# Low bridges a truck passes beneath, on the map

The federal list gives each low bridge a point and two names: the road beneath and the road on top. The point can be at the far end of a long bridge, and the name is often one nobody uses (COUNTY ROAD, FAP-783). `tools/gen-under-map.js` looks up which road on the map runs under which bridge there. Matches for bridges that carry the road: docs/BRIDGE_MAP.md.

## Rules

A match is certain only when one of these holds:

| Certain because | Needs |
| --- | --- |
| its road beneath its bridge | Both listed names fit, the road on top is drawn as a bridge above it, and there is no second road by that name beneath it. More than 25 m from the listed point, also: no other road beneath a bridge within 20 m of it. |
| its road, beneath the only bridge over it there | The road beneath fits, and only one bridge crosses it within 60 m. 25 m at most. |
| the only road beneath its bridge, by another name | The bridge fits, and exactly one road runs beneath anything within 60 m. 15 m at most, no driveway or track. |
| the list has the two roads the wrong way round | The names fit the other way round, for two ordinary roads with nothing else crossing within 60 m. 25 m at most. |

Everything else with a road beneath a bridge is doubtful. So is a certain match that isn't on the listed road within 15 m, when the 2026 federal file has the bridge more than 150 m plus half its length from the listed place. Never a match: an interstate for its frontage road or a ramp (and the reverse), a road whose US or interstate number contradicts the list, a road the list says has more room. Doubtful as well: a road beneath that has the name of the road on top, when the list names another one (Fallsington Avenue, Morrisville PA, where the list means the railroad). River and railroad names in the list are left out before comparing, so MIAMI RIVER isn't Miami Avenue.

## What the app does with it

- The list's rows are unchanged, and so is everything the app did with them. A bridge that was avoided by the list stays avoided.
- Certain: a route on that road, within 15 m of the place and in its direction, avoids the bridge, also when the listed name didn't fit.
- Doubtful: such a route gets a warning if it had none. Nothing more.
- A match never takes a warning away. So a bridge listed at the wrong place can still warn on a road beside it.

## Results (2027-01-01, all 19,746 bridges with a road beneath)

| | All | Under 13 ft 9 in |
| --- | --- | --- |
| Certain, and the list is right | 10,207 | 450 |
| Certain, at another spot or by another name | 2,541 | 243 |
| Doubtful | 4,037 | 561 |
| Nothing found | 2,961 | 765 |

- Of the certain ones 1,182 are more than 15 m from the listed point, 232 of them 40 m or more. 1,359 have another name on the map.
- Two have their roads the wrong way round for certain: I-696 at Woodward Avenue and I-75 at North Huron River Drive, both in Michigan. US 165/US 167 at Pineville LA looked like that too, but the 2026 federal file has US 165 beneath US 167 490 m away, so it only warns.
- Every road near each bridge was driven through the app's check, before and after. Nothing got weaker.

| Roads that changed | 13 ft 6 in truck | 14 ft 10 in truck |
| --- | --- | --- |
| a warning became "avoid" | 190 | 1,594 |
| no warning became "avoid" | 5 | 38 |
| no warning became a warning | 74 | 529 |

"No warning" was mostly a business route beneath its own interstate (I-20 Business under I-20): the app took the truck to be on top.

**Aerial photos** (USGS, public domain), certain matches picked at random and looked at one by one. Of 27 from all, 27 show the road beneath the bridge where the match has it; one of them has since become doubtful by the 2026 rule. Of 27 more than 15 m off, 25 do. The other two can't be seen from above: I-90/94 under Green Street in Chicago is covered, and I-93 in Boston is a double deck.

**Assumption:** where the 2026 file and the list have a bridge in different places, neither is taken as right. Some 2026 places are wrong themselves.

## Files

- `tools/under-map.json`: one line a bridge. `k` the list is right, `s` certain, `d` doubtful, `n` nothing found, each with the reason. **To undo one,** change `s` or `d` to `n`, then run `node tools/gen-low-bridges.js` and `node tools/road-data.js base`.
- `underMap` in `assets/web/lowbridges-data.js`: the `s` and `d` ones, by row number, put in last. It is an extra part, so the format number stays 1 and older apps read the list as before.
- A new bridge in the list goes without a match until the tool is run again. The road-data job doesn't look these up.

