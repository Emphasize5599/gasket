# Bridges with low framing above their own deck

Through trusses, covered bridges and the like: the truck drives **across** them, and what is too low is the bridge's own
framing. Built 2026-12-23. Companion to [TRUCK_ROUTES_AND_WIND.md](TRUCK_ROUTES_AND_WIND.md) (bridges the road goes under) and
[RAIL_BRIDGES.md](RAIL_BRIDGES.md).

Files: `tools/gen-low-bridges.js` makes the list, `assets/web/lowbridges-data.js` is the list (`across`),
`assets/web/lowbridges.js` decides whether a route crosses one (`crossing()`). The avoiding and the warnings are the ones the
other low bridges already had, in truckroute.js, truckrouteui.js, truckroads.js and tripui.js.

## Source

US National Bridge Inventory (public domain), same service as the other list, copy last edited 2025-08-11. US only.

| Item | Used for |
|---|---|
| 53 | Lowest point above the deck, shoulders included. **This is the height used.** |
| 10 | Clearance in the best 10 ft of lane; 99.99 means no limit |
| 43B | Kind of bridge. 10 and 12-17 are kinds that can have framing over the road; 19 is a culvert |
| 7, 6A, 16, 17, 49 | Name on top, name beneath, position, length |

## Counts

These are for the 2025 copy. With the 2026 federal file ([BRIDGE_UPDATES.md](BRIDGE_UPDATES.md)) the app has 2,620: 81 heights changed and 188 bridges were added. 1,209 are too low for
13 ft 6 in plus 3 in: 983 certain, 186 with a high enough lane, 36 doubtful.

| | Bridges |
|---|---|
| Item 53 above 0 and under 4.6 m (15 ft 1 in) | 2,556 |
| Left out: culverts | 60 |
| Left out: under 1.5 m | 17 |
| Left out: no usable position | 3 |
| **In the app** | **2,476** |
| Too low for 13 ft 6 in plus 3 in | 1,152 |
| - certain | 950 |
| - framed, but the best lane is high enough: probable at most | 144 |
| - the same, not a framed kind: only "look at this" | 31 |
| - doubtful listing: only "look at this" | 27 |

Of the 950: 719 on local roads, 159 collectors, 64 arterials, 6 freeways, 2 interstate-class. 123 are marked closed.
The 8 on freeways and interstates are service roads, ramps and parkways: US 50 Service Rd CO, Storrow Dr MA, a Charles St
ramp MO, FDR Drive NY (2), I-678 NY, Saw Mill Parkway NY (2).

Size: the list file grew from 821,798 to 945,615 bytes, 335,039 to 391,323 compressed (124 KB, or 56 KB compressed). It is
still only loaded for a truck route.

### Why rows were left out

- **Culverts:** there is nothing above the road; the number is a mistake.
- **Under 1.5 m (4 ft 11 in):** no car would fit. Some are plain mistakes (Kilpatrick Turnpike 0.30 m, I-15 in Utah 0.61 m).
  **Some are real framed bridges whose height is wrong:** Merced River CA, Devils Creek CO, Vinegar Hill Road MD, Maiden Rock
  MT, Rogue River OR. Gasket says nothing about those.
- **Item 53 = 0** (1,022 rows): means not recorded. Not in the 2,556.
- **Not fetched:** rows where item 53 is 4.6 m or more but item 10 is lower. The two contradict each other.

## When it counts

Only when the route goes over that bridge. Limits are at the top of `crossing()`.

| Result | When | What the app does |
|---|---|---|
| Sure | A mapped bridge within 15 m of the listed point with the listed road's name; or another name, within 8 m and about as long as listed | Keeps off it, or says no route |
| Probable | The same up to 30 m off on a two-way road; or along the listed road through the spot (15 m) where the map marks no bridge | Goes around if that adds under 10 mi or 5%, else a red warning |
| Unsure | A second bridge alongside, half of a divided road, a doubtful listing, or an unnamed match at a short bridge over water | "Look at it before you drive" |
| Nothing | The road has the name of the one beneath, or it is too far off | |

- Framed, and only the lowest point is too low, not the best lane: probable at most (L2).
- A bridge is "about as long as listed" within 12 m or 35%, whichever is more.
- `OLD US 50` isn't US 50, and a ramp or service road isn't the main road.
- A river's name isn't a road's: River Road over the Walloomsac River isn't the road beneath.
- The rig plus 3 in must fit. Both sides are rounded to whole centimeters, as in the other list; exactly high enough passes.
- To keep off a bridge, two points are left out, 20 m either side of the middle of its deck.
- In the Google path check a bridge counts as already checked when the truck route passes within 12 m, not 25: an old bridge
  can stand right beside the new one.
- Trips saved before this say on the Hazards card that bridges they drive across weren't checked. Saved link pages are asked again.

## Assumptions

| # | Assumption | Change it in |
|---|---|---|
| L1 | Item 53, the lowest point, is the height, even where the best lane is higher | `framing()` in gen-low-bridges.js |
| L2 | Where only the lowest point is too low, a framed bridge is probable at most, never certain | `laneCm` lines at the end of `crossing()` |
| L3 | The same on a kind without framing: something else is low, so only "look at it" | `other`, same places |
| L4 | No usable item 10 and not a framed kind: doubtful | `doubt` in `framing()` |
| L5 | Under 1.5 m is a mistake | `LEAST_M` |
| L6 | Culverts are mistakes | `framing()` |
| L7 | Item 53 below item 10 or the other way round: item 53 stands (84 kept rows have a lower item 10) | `framing()` |
| L8 | A bridge marked closed stays in the list; it may reopen | gen-low-bridges.js |
| L9 | The distances 15, 30 and 8 m | `ON`, `NEAR`, `SPOT` in lowbridges.js |

## Measured

**Positions.** 678 of the kept bridges compared with OpenStreetMap (a measurement; since then each bridge is matched to its road on the map, [BRIDGE_MAP.md](BRIDGE_MAP.md)). Listed
point to the nearest mapped bridge: half within 3 m, 90% within 17 m, 95% within 26 m. Driving over the best-fitting road there:
434 sure, 130 probable, 76 unsure, 38 nothing (32 of the 38 have no mapped bridge near). Never "sure" on a road without a
mapped bridge. Of 197 certain framed ones: 139 sure, 18 probable, 30 unsure, 10 nothing (none of the 10 has a mapped bridge).
At 22 of the 678 places more than one mapped bridge came out sure, so a neighbor may be avoided there too.

**Signs.** 194 comparisons with mapped height signs, some of the same bridge: 89 within 8 cm, 45 signs higher, 60 lower. Where
the best lane is 15 cm or more above the lowest point (59): 33 signs nearer the lowest point, 24 nearer the lane. That is why
L2 says probable and not just "look at it"; it is a weak majority.

**Live, public Valhalla, 13 ft 6 in.** Philippi WV (10 ft 5 in) and Sturgeon Bay WI (11 ft 6 in) came out sure, and leaving the
spots out gave ways around of 1.8 and 1.0 mi. Edmund Pettus Bridge, Selma AL (13 ft 5 in at the lowest point): probable. The Blue
Water Bridge to Canada: unsure. Four other trips did not use the listed bridge.

## Doubts and gaps

- 60 of 194 signs were lower than the list. The 3 in margin doesn't cover that.
- Names spelled differently (OFFUTT / Offutts, ELDERS / Elder Mill), points 20-50 m off and decks mapped much longer than
  listed come out unsure or not at all.
- Weight limits of these old bridges are not looked at here.
- Not checked: a phone, the owner's Umbrel, real Google answers.
- Canada isn't covered.

## Rebuilding

`node tools/gen-low-bridges.js` downloads the inventory and writes both lists; with a file name it keeps the download there and
reuses it. Then run the tests low-bridges, truck-route and demo-fleet. To correct one bridge, change the tool, not the data file.
