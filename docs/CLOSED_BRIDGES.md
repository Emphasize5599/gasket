# Bridges listed as closed

Added 2026-12-29 (TODO T21). Truck and bus routes look for bridges that the national bridge list of 2026 calls closed to all traffic. A closed bridge can have reopened, so the app says "listed as closed" with the month of the status, never "is closed", and never refuses a route for one.

| File | What it is |
|---|---|
| `tools/gen-closed-bridges.js` | makes the list from the per-state federal files (the cache folder of `gen-bridge-updates.js`) |
| `tools/closed-bridges.json` | bridges checked against a second source, with source and date. Delete a row to undo it |
| `assets/web/closedbridges-data.js` | the list: 155 KB, 71 KB zipped, loaded when a truck route is planned |
| `assets/web/closedbridges.js` | which of them a route crosses, with `crossing()` in `lowbridges.js` |
| `offClosed()` in `assets/web/truckroute.js` | going around |
| `tests/closed-bridges.test.js` | tests |

## What a route does

| Group | Bridges | On the route |
|---|---|---|
| `c` a second source says closed too | 31 | goes around, however long. No other way: stays on it, with a warning |
| `a` closed in the 2025 and 2026 lists, main or collector road, no other bridge within 120 m | 233 | goes around if that costs up to 10 miles or 5%, whichever is more; else a warning |
| none: other freeways and interstate ramps, closed only in the 2026 list, another bridge close by, or a source that says open | 401 | a warning |
| `l` local or unclassified road | 2,814 | a warning, when the route certainly crosses it, or passes right by it on the road of a doubtful match (assumption 14) |

Going around also needs certainty that the route is on that bridge: its place and its road name. For group `c` the place is enough (within 15 m with the road's name, 8 m without), because the lists often name a road otherwise: E1100 is Southwest 44th Street. Otherwise it is only a warning.

A way around can be one of the routes the truck map already gave. Then that one goes first; the one over a group `c` bridge isn't offered beside it, and a route over any listed bridge never goes first for being quicker.

3,594 bridges are closed in the federal file. Left out: 65 with a newer, open bridge in their place, 5 without a road, 4 that reopened, and 41 on interstates or on one side of another freeway.

## The strong cases

The coordinator's 201 strong cases (closed in both years, main or collector road, the owner's truck map still crosses, no other bridge within 120 m) were compared with state lists where one could be read, and 23 roads were looked up in the news on 2026-12-29.

| Result | Bridges |
|---|---|
| Closed in a second source | 31: Oklahoma 8, Louisiana 6, Pennsylvania 6, North Dakota 3, and one each in Arkansas, Georgia, Indiana (SR 225), Minnesota, Montana, North Carolina, Vermont (VT 155), Virginia (Commerce Rd, Richmond) |
| Reopened or replaced, left out | 4: Mukilteo Blvd in Everett WA (2026-04-28), W Washington St in Indianapolis (2025-11-18), Blackiston Mill Rd in Clarksville IN (2025-07-25), KY 289 over Rolling Fork (new bridge of 2026) |
| Another source says or suggests open, only a warning | 11: 6 in Virginia, 2 in Pennsylvania, 1 in Arkansas, SR 28 over the Pearl River MS, Franklin Blvd over the Mokelumne overflow CA |
| Freeways, only a warning | 5, all in North Carolina |
| Nothing newer found | the other 150 |

## Assumptions

1. The federal status `C` means closed to all traffic. It says nothing about why.
2. The month shown is the federal status date. South Carolina, Virginia, Mississippi, Louisiana, Arkansas and North Carolina give nearly all bridges one date, so there it is the date of their list and not of the closing. Dates that can't be right are left out.
3. Some bridges in group `a` have reopened. Of the 6 with clear news, 3 had (Everett, Indianapolis, Clarksville) and 3 hadn't (SR 225 IN, VT 155, SC 83). That is why this group only takes a short detour, which is softer than "avoid".
4. "Closed in 2025" is code K in the older federal copy.
5. Classes 1 and 2 are freeways, 3 to 6 main and collector roads, 7 or none local.
6. A bridge within 120 m may be the replacement or the other half of a divided road. The app can't tell which one the route takes, so it only warns.
7. Replaced means: a bridge that gives this number as its former one and is open, or one built since 2015 within 250 m on a road of the same name.
8. A state layer is as new as the day it was read. Virginia's says open for 6 of 7 bridges that the federal file calls closed in both years. Neither is clearly newer.
9. Only the truck route is checked, not the line Google Maps draws where it differs. Google closes roads itself.
10. On a planned route that was already settled, group `a` is not asked about again between the fuel stops.
11. South Carolina's own list isn't used (its terms). Its 10 strong cases stay in group `a`.
12. Street View wasn't used: its pictures are mostly older than these closings.
13. Interstate bridges are left out, ramps excepted. 20 of the 23 that the map crosses have an open bridge right beside them: one side is being rebuilt and the traffic uses the other, or a new bridge. Before that, ordinary trips on I-90 in Boston and I-35 in Waco got a false warning.
14. **Local roads with a doubtful place on the map (2027-01-01).** The app warns when the route passes within 8 m of the listed point, in the direction of the doubtful match (up to 35° off) and on that same road: the match's name or the listed one, or no name on both. It never goes around. It says nothing on a freeway, on the road beneath, or on another road. Why: a test of the whole list drove over 65 such bridges without a word. This warns at most of them. It stays silent at 8 that are 9 to 14 m from the listed point (near 31.50,-90.63; 31.91,-88.23; 36.45,-84.65; 37.02,-83.66; 40.45,-93.11; 41.18,-96.57; 41.18,-99.67; 43.38,-96.08) and where the route crosses the listed road or runs at an angle to it. To undo it, set `LOCAL_M` in `assets/web/closedbridges.js` to 0.

## Checked on the truck map (2026-12-30)

Short semi trips across 99 of the bridges. All 10 of group `c` that the map would cross were gone around. The new route was 2 to 32 miles longer, and in one case 1.4 miles shorter. The other 21 couldn't be tested this way: the map doesn't cross them, or no truck route comes near. 36 ordinary trips between cities kept their routes.

## Cost

Reading the list takes about 5 ms and checking a 3,000 mile line about 50 ms on a PC. A route that crosses none asks the truck map nothing more. Going around costs one or two more requests, within the same limit of 10 as for low bridges.

## Later

- **Cars.** A closed bridge is closed for cars too. For now only truck and bus routes look for them, because car routes come from Google, which knows most closings.
- The list ages. Run the generator again when a new federal file comes out, and look at `closed-bridges.json` first.
