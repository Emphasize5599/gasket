# Newer official numbers for the bridge lists

Done 2026-12-23. Every state with rows in the bridge lists was compared with newer official data, for clearances and posted weights. Older numbers stay unless a newer official source is clearly about the same bridge.

| File | What it does |
|---|---|
| `tools/gen-bridge-updates.js` | compares the lists with the newer data; the rules are in `decide()` and `signs()` |
| `tools/bridge-updates.json` | the result: one line per corrected or added bridge, with source and date |
| `tools/bridge-roads.json` | which road beneath a low height belongs to, checked one at a time, with sources |
| `tests/bridge-updates.test.js`, `tests/low-bridges.test.js` | tests |

The three list generators (`gen-low-bridges.js`, `gen-rail-bridges.js`, `gen-bridge-weights.js`) read the result. **To undo a correction**, delete its line in `bridge-updates.json` and run that list's generator again.

## What changed

| List | Before | Now |
|---|---|---|
| Low bridges the road goes under | 18,745 | 19,738 (823 changed, 1,174 added; bridges now above 15 ft 1 in drop out) |
| Bridges with low framing above the deck | 2,476 | 2,620 (82 changed, 188 added) |
| Railroad bridges with a height from a state or federal list | 1,444 | 2,481 |
| Posted weight limits with tons | 2,079 | 6,087, and 6,055 since 2027-01-01 (1,478 from Oklahoma, 1,148 since the replaced ones are left out, 391 from the federal file, 222 from Iowa, 307 from Nebraska, 209 instead of 33 from North Carolina, 190 from West Virginia, 90 from Illinois's local list, 56 from North Dakota, 16 from Montana, 11 from Delaware, 9 from Vermont, 484 from Louisiana, 207 from Virginia, 222 from Texas, 127 from Missouri, 4 from Alabama, 13 from Connecticut, 4 from Washington) |
| Marked posted, tons unknown | 410 | 304 (271 since the weight signs of 2026-12-29) |

For a 13 ft 6 in rig plus 3 in, 384 bridges are newly too low and 28 no longer are.

## Rules

**Clearances**

1. The same bridge means: the same number, or the number the new file gives as its previous one, within 500 m. A number used twice within one state is skipped (44 numbers). Since 2026-12-29 the file is read state by state, so a number used in several states is no longer a problem.
2. A difference up to 5 cm (2 in) is the same height. New York's new numbers are whole feet, so an old height within the same foot stays.
3. **Lower:** taken. Exceptions: only the edge dropped a lot while the lane is as before; on interstates and freeways, only the edge is low; under 5 ft, a mistake.
4. **Higher:** taken only if it was measured later and every road beneath has a height. A rise over 35 cm (14 in) also needs work or a rebuild listed since 2022. All 40 such raises have that.
5. If the state's own list still has the old height, it stays.
6. A bridge missing from the new file, or without a height there, stays as it was.
7. New low bridges are added, except where only the edge of the road is low, or for a freeway under 14 ft that the older copy doesn't have.
8. State lists only lower a height or add a bridge. Higher numbers are noted, not used.
9. The lists of Indiana, Kentucky, Louisiana, Utah, Delaware, Iowa, Virginia and Kansas count only for bridges the federal file has, and only where it has a road beneath: 1,065 rows without one, mostly railroads and creeks, are left out.
10. Virginia writes 3 in less than the measured height and Kansas 4 in less, on nearly every bridge. A gap of that size is the same height. Only a larger gap counts (4 lowered and 18 added in Virginia, 4 added in Kansas), and then the state's own number is used as printed.

11. Texas's second list (TxDOT Bridges, 2025-09) is only used for what no other list has, by the owner's decision of 2026-12-24: 55 low bridges, 310 railroad bridges that had no height, and 8 posted limits. Where we already have a number, it changes nothing.
12. Colorado's list has no dates by row and still has bridges that were replaced around 2013 (US 36, US 6 in Denver, I-76). So it counts only for a bridge the federal file still has under that number and doesn't measure at 15 ft 1 in or more, and for tunnels, which the federal file doesn't list. It lowered 10 bridges, all county and frontage roads under I-25, I-70 and I-76, and added 9 tunnels.
13. A sign that was read on the bridge counts over every list. It only lowers a height, except over Colorado's undated list. The lowest sign over a lane is used, not one over the shoulder.
14. A freeway bridge listed under 10 ft is a typing mistake and is left out (13, such as I-35 in Austin at 1 ft; `mistake()` in `gen-low-bridges.js`). On other roads a height of 5 ft or less stays in the list, but the app only says that the real height isn’t known.
15. **"ROAD ON TOP OVER ROAD BENEATH".** 209 rows (134 in Vermont, 59 in Ohio) name the road on top first. Only what comes after OVER is beneath (`beneath()` in `gen-low-bridges.js`). Before 2026-12-24 a truck on I-89 counted as going under its own bridge. The railroad and weight lists don't have this problem.
16. **One height, several roads.** The older federal copy has one height for all roads under a bridge and often names the interstate. `bridge-roads.json` gives the height to the road it was measured over. The roads known to have more room (`clear`) are not stopped or warned there. A low height itself isn't removed unless no road beneath is that low.
17. Where the 2026 file has a height for the usable lane and a lower one for the lowest point, and no height sign is on the bridge, the usable lane counts. This was done by hand for three bridges (I-90 at Weston, I-465 at Township Line Rd, I-710 at Wardlow Rd), not as a general rule.
18. **Read state by state since 2026-12-29.** The whole-US file joins its tables by bridge number alone, so 32,453 numbers used in more than one state carried each other's statuses, tons and heights, and those records were skipped. FHWA's zip of state workbooks doesn't have this problem. See "The per-state files" below.
19. A height above a bridge's own deck is left out when the usable lane has no limit and the lowest point is the same as the height of the road beneath: it was written down for the wrong road (14 bridges, such as I-40 near Adamana, Arizona).
20. A former number counts only when both bridges are within 500 m.

**Weights from the federal file**

1. Used only for states without a list of their own. Missouri, Oklahoma, Louisiana and Virginia have their own, so the federal tons aren't used there. Texas, Washington and Alabama use both, because their own lists don't have every bridge; a bridge in the state's list isn't taken from the federal file as well.
2. Only posted tons for the ordinary trucks: type 3, 3S2 and 3-3, and in Iowa the state's own trucks (`iowaSigns()`). A sign written as `T|L` with one number (truck limit and lane limit) is read since 2026-12-24: 5 more limits in West Virginia, one corrected there, and one more Texas sign known to be for ordinary trucks. A 3S2 or 3-3 limit is for combinations. Limits for emergency vehicles and trucks with 5 to 7 axles never count. Since 2026-12-31 the ones for single trucks with 4 axles and on single and tandem axles are kept apart in `more` (`beyond()`): state, number, date, tons for type 3, for combinations, for SU4, on a single axle, on a tandem. Rules: assumptions 34 to 36 in [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md#assumptions).
3. "No longer posted" only removes a note about unknown tons. It never removes a limit.
4. Missouri's 2018 list gives way to MoDOT's undated but newer layer. 13 of its limits are gone because a new bridge (2019 or later, not posted) stands within 100 m on the same road over the same thing (`replaced` in the file).

5. Texas's list doesn't say when a sign is only for emergency vehicles or trucks with 4 to 7 axles. The federal file does; for ordinary trucks those bridges are left out (`texas` in the file: `x`), but a limit for 4 axles counts. Where the federal file has no tons, the Texas limit only warns. `n`: posted in the older copy, open in the 2026 file; TxDOT's second list isn't used for those.
6. The federal file writes several limits for one truck together, like `G|D` and `30|16` (30 tons gross, 16 on a tandem axle). Until 2026-12-24 such rows were skipped. Now the gross limit is read: 22 more bridges have federal tons, and Texas limits that only warned are certain where the federal file has the same sign. 8 Texas limits turned out to be for emergency vehicles only and are gone.

## Interstate rows under 13 ft 9 in (2026-12-24)

All 51 rows whose road beneath was an interstate were compared with the 2026 federal file's height for each road. 38 bridges are in `bridge-roads.json` (two only because Ohio's text is cut off). After both changes, 16 interstate rows under 13 ft 9 in are left, instead of 62.

| Bridge | Listed beneath | Height | Now | Source |
|---|---|---|---|---|
| 53 0005663A0000000 | I-5 | 11 ft 10 in | LINCOLN ST (clear: I 5) | 2026 federal file, a height for each road beneath: Lincoln St 11.9 ft, I-5 15.4 ft both ways |
| 53 0007954A0000000 | VIADUCT STA 1396 US 2 | 12 ft 9 in | S WALL ST; S BERNARD ST 14 ft 9 in (clear: US 2) | 2026 federal file, a height for each road beneath: S Wall St 12.8 ft, US 2 16.4 and 24.5 ft, S Bernard St 14.8 ft |
| 53 0016469A0000000 | SB I-5 | 13 ft 3 in | no longer listed | 2026 federal file, a height for each road beneath: I-5 17.8 ft, its ramp 18.2 ft; the other things beneath are a maintenance area, a trail and a creek |
| 47 22I00400005 | I40-RL / EAST PINEY RD. | 12 ft 11 in | EAST PINEY RD (clear: I 40) | 2026 federal file, a height for each road beneath: East Piney Rd 12.9 ft; I-40 is on top |
| 47 22I00400006 | I40-LL / EAST PINEY RD. | 13 ft 0 in | EAST PINEY RD (clear: I 40) | 2026 federal file, a height for each road beneath: East Piney Rd 13.0 ft; I-40 is on top |
| 47 71I00400015 | I-40 EB / ELMORE TOWN RD | 12 ft 9 in | ELMORE TOWN RD (clear: I 40) | 2026 federal file, a height for each road beneath: a local road 12.7 ft; I-40 is on top |
| 47 71I00400016 | I-40 WB / ELMORE TOWN RD | 12 ft 9 in | ELMORE TOWN RD (clear: I 40) | 2026 federal file, a height for each road beneath: a local road 12.7 ft; I-40 is on top |
| 47 47I00750063 | I75 /BULL RUN VALLEY RD. | 13 ft 8 in | BULL RUN VALLEY RD (clear: I 75) | 2026 federal file, a height for each road beneath: Bull Run Valley Rd 13.6 ft; I-75 is on top |
| 47 79I00400151 | I40-LL-RP-B/2 RTS & RR | 10 ft 0 in | N FRONT ST (clear: I 40) | 2026 federal file, a height for each road beneath: N Front St 10 ft at the lowest point, N Main St 17 ft; I-40 is on top |
| 34 0904153 | I-78 WB & LOCAL RDS | 12 ft 9 in | COLES STREET; I-78 WB 14 ft 9 in (clear: I 78) | 2026 federal file, a height for each road beneath: Coles St 13.0 ft, Monmouth St 19.5 ft, I-78 14.8 ft in the usable lane |
| 34 0904154 | I-78 & Coles Street | 12 ft 9 in | COLES STREET (clear: I 78) | 2026 federal file, a height for each road beneath: Coles St 12.8 ft, I-78 18.3 ft |
| 34 4500010 | DEL RIV I-95 RR&ROADS | 13 ft 8 in | LOCAL ROADS; I-95 14 ft 5 in (clear: I 95) | 2026 federal file, a height for each road beneath: local roads 13.6 ft, I-95 14.5 ft |
| 42 000000000039265 | DEL RIV I-95 RR&ROADS | 13 ft 8 in | LOCAL ROADS; I-95 14 ft 5 in (clear: I 95) | 2026 federal file, a height for each road beneath: local roads 13.6 ft, I-95 14.5 ft |
| 36 000000001055090 | RTE I678 FLUSHING RIVER | 12 ft 0 in | MEADOW LAKE PROMENADE (clear: I 678) | 2026 federal file, a height for each road beneath: Meadow Lake Promenade 12 ft; I-678 is above |
| 36 000000001055100 | RTE I678 FLUSHING RIVER | 12 ft 11 in | MEADOW LAKE PROMENADE (clear: I 678) | 2026 federal file, a height for each road beneath: Meadow Lake Promenade 12 ft; I-678 is above |
| 36 00000000105578D | RTE I495 FLUSHING RIVER | 11 ft 6 in | MEADOW LAKE PROMENADE; I-495 14 ft 11 in (clear: I 495, I 678) | 2026 federal file, a height for each road beneath: Meadow Lake Promenade 11 ft, I-495 15 ft; I-678 is above |
| 36 000000001076199 | RTE I495 CEMETERY UNDER | 11 ft 5 in | CEMETERY UNDERPASS (clear: I 495) | 2026 federal file, a height for each road beneath: Cemetery Underpass 11 ft; I-495 is above |
| 36 000000001240090 | 87I 87IX1M11022 RTE I87 | 11 ft 6 in | WEST 155 STREET; I-87 14 ft 11 in; EAST 161 STREET 13 ft 11 in (clear: I 87) | 2026 federal file, a height for each road beneath: W 155 St 11 ft, E 161 St 14 ft, I-87 15 ft both ways |
| 36 000000002248160 | QUEENS BLVD RTE I495 Q | 13 ft 5 in | QUEENS BLVD (clear: I 495) | 2026 federal file, a height for each road beneath: Queens Blvd 13 ft both ways; I-495 is above |
| 17 016259500000000 | I-290 MAINT DRIVE | 13 ft 5 in | MAINT DRIVE (clear: I 290) | 2026 federal file, a height for each road beneath: a local road 13.5 ft is the only one beneath; I-290 is on top |
| 46 000000043428241 | I90 EF | 13 ft 3 in | LOCAL ROAD (clear: I 90) | 2026 federal file, a height for each road beneath: a local road 13.3 ft is the only one beneath; I-90 is on top |
| 46 000000043466262 | BIG CK I90 WF | 13 ft 3 in | LOCAL ROAD (clear: I 90) | 2026 federal file, a height for each road beneath: a local road 13.2 ft is the only one beneath; I-90 is on top |
| 39 3114783 | HIRES LANE UNDER I-71 | 13 ft 5 in | HIRES LANE (clear: I 71) | 2026 federal file, a height for each road beneath: a local road 13.4 ft is the only one beneath; I-71 is on top |
| 39 1804839 | W 154 ST SB RAMP TO I-71 | 13 ft 5 in | W 154 ST SB RAMP | 2026 federal file, a height for each road beneath: W 154th St is the only road beneath |
| 39 2500639 | S 4TH ST(US-23) OVER I-7 | 14 ft 7 in | I-70 / I-71 | the name is cut off in the list ("OVER I-7"); it is the same freeway as under S 3rd St next to it |
| 39 7703570 | 76WB(KENMORELEG) OVER I7 | 14 ft 9 in | I-76 | the name is cut off in the list ("OVER I7"); 2026 federal file, a height for each road beneath |
| 11 1303(RAMP 1) | I-66 TO W.H. FRWY. | 13 ft 7 in | RAMP 7 WHITEHURST FRWY | 2026 federal file, a height for each road beneath: Ramp 7 13.6 ft; Rock Creek Parkway and 29th St 20 ft |
| 56 AFP | I-25 Service Road | 13 ft 8 in | SERVICE ROAD (clear: I 25) | the list's own names: I-25 is on top, its service road beneath |
| 56 AJT | I-25 Service Road | 13 ft 5 in | SERVICE ROAD (clear: I 25) | the list's own names: I-25 is on top, its service road beneath |
| 56 APQ | I-80 Service Road | 13 ft 8 in | SERVICE ROAD (clear: I 80) | the list's own names: I-80 is on top, its service road beneath |
| 56 ASS | I-80 Service Road | 12 ft 11 in | SERVICE ROAD (clear: I 80) | the list's own names: I-80 is on top, its service road beneath |
| 06 35 0220K | INTERSTATE 380 (FUTURE) | 13 ft 1 in | no longer listed | 2026 federal file, a height for each road beneath: "INTERSTATE 380 (FUTURE)" is no road, it was never built |
| 06 53 0727 | INTERSTATE 710 | 13 ft 8 in | S710-WARDLOW RAMP (clear: I 710) | 2026 federal file, a height for each road beneath: the ramp 13.6 ft, I-710 15.2 ft in the usable lane, and Google Street View (2025-04, 2026-11): a 13 ft 10 in sign over the ramp, none over I-710 |
| 25 W290394Q0DOTNBI | I 90 | 12 ft 11 in | I-90, 14 ft 5 in | 2026 federal file, a height for each road beneath: I-90 14.5 ft in the usable lane both ways, 12.9 ft only at the lowest point, and Google Street View (2025-07): no height sign either way |
| 18 050530 | I-465 | 13 ft 4 in | no longer listed | 2026 federal file, a height for each road beneath: I-465 15.1 and 15.2 ft in the usable lane, 13.4 ft only at the lowest point, and Google Street View (2026-05): no height sign either way |
| 22 071008101905251 | I-10 | 13 ft 1 in | no longer listed | 2026 federal file, a height for each road beneath, inspected 2025-05-28: I-10 15.9 and 16 ft, its ramps 17.3 and 17.9 ft, and Google Street View (2026-11): no height sign eastbound |
| 22 071008101905252 | I-10 | 13 ft 1 in | no longer listed | 2026 federal file, a height for each road beneath, inspected 2025-05-28: I-10 16.5 and 16.6 ft, its ramps 17 and 17.7 ft, and Google Street View (2026-11): no height sign eastbound |
| 48 121020050801478 | IH 10 Buffalo Byu UPRR | 11 ft 8 in | ROTHWELL/PROVIDENCE/NANCE ST (clear: I 10) | Google Street View (2026-03): the bridge stands far above the trucks on I-10, without a height sign. Texas has one height for the whole bridge, over 8 local streets; which one is low isn't known |
| 36 000000001066267 | RTE I95 (Jerome Ave and E 174th St) | 13 ft 3 in | I 95, 13 ft 9 in | Google Street View (2026-09), signs read by the owner, New York's show 1 ft less than measured: 12 ft 10 in northbound over the left lane and southbound over the entrance ramp, so 13 ft 10 in. The low 13 ft 3 in is the southbound left lane (sign 12 ft 3 in), closed to trucks; 2026 federal file: 15 ft in the usable lane both ways |
| 36 000000001066480 | RTE I95 (Castle Hill Ave) | 13 ft 1 in | I 95, 13 ft 9 in | Google Street View (2026-09, 2024-07), signs read by the owner, New York's show 1 ft less than measured: 12 ft 10 in over the left lane northbound and the right lane southbound, so 13 ft 10 in. The low 13 ft 1 in is the shoulder (sign 12 ft 2 in); 2026 federal file: 15 and 16 ft in the usable lane |
| 42 000000000039439 | I-95;INDUSTRIAL HWY;RAMP | 13 ft 8 in | I-95;INDUSTRIAL HWY;RAMP, 14 ft 11 in | 2026 federal file, inspected 2025-06: the lowest of the five roads beneath has 15.0 ft, and Google Street View (2026-08), looked at by the owner: no height sign either way |
| 36 000000001001579 | 190IX RTE I190 BUFFALO | 13 ft 6 in | ERIE ST (clear: I 190) | 2026 federal file, a height for each road beneath: Erie St 13 ft at the lowest point, none for I-190, and Google Street View (2025-09, 2026-05), looked at by the owner: no height sign on I-190 either way |
| 11 3RD ST TUNNEL | (new) I-395 northbound, 3rd St Tunnel | not listed | I 395, 12 ft 11 in | Google Street View (2026-10), found by the owner: a 13 ft 0 in sign over the northbound entrance |
| 39 SCHRADER RD ARCH | (new) Schrader Rd, Chillicothe | not listed | SCHRADER RD, 10 ft 1 in | Google Street View (2024-06), found by the owner: a 10 ft 2 in sign on the arch under the CSX tracks |
| 48 142270001513072 | IH 35 LOWER LEVEL (Manor Rd) | 13 ft 3 in | 13 ft 11 in | Google Street View (2024-11, 2024-03), signs read by the owner: 14 ft 0 in northbound and 14 ft 5 in southbound over the right lane; the low signs, 13 ft 1 in and 13 ft 9 in, are for the shoulder. The 2025-08 measurement (13.4 ft in one direction) is taken to be at the shoulder |
| 48 142270001513071 | IH 35 LOWER LEVEL (E 32nd St) | 13 ft 5 in | 13 ft 11 in | Google Street View (2024-10, 2024-11), signs read by the owner: 14 ft 6 in northbound over the right lane, 13 ft 10 in there for the shoulder, and 14 ft 0 in southbound over the lanes. The same for its 13.4 ft |
| 29 6 | US 169 (I-29 northbound, St. Joseph) | 9 ft 8 in | no longer listed | 2026 federal file, a height for each road beneath, inspected 2024-08: US 169 15.0 ft both ways, and 15.0 ft under the southbound bridge beside it |
| 22 022604230100031 | US 90 (Causeway Blvd, Jefferson) | 13 ft 4 in | BUS U-TURN (clear: US 90, CAUSEWAY BLVD) | 2026 federal file, a height for each road beneath, inspected 2025-10: the bus U-turn 13.4 ft, Causeway Blvd 14.2 ft, US 90 16.7 and 17.0 ft |
| 54 00000000010A020 | Kanawha River US60 WV61 (WV 6, Montgomery) | 13 ft 4 in | 5TH AVE (clear: US 60, WV 61, 4TH AVE) | 2026 federal file, a height for each road beneath, inspected 2025-09: 5th Ave 13.4 ft, US 60 17.0 ft, WV 61 21.6 ft, 4th Ave 21.2 ft |
| 48 150150007308346 | US 281 NB EXIT RAMP (I-410, San Antonio) | 12 ft 11 in | NB EXIT RAMP (clear: US 281) | 2026 federal file, a height for each road beneath, inspected 2024-08: the exit ramp 13.0 ft, US 281 itself 15.1 and 16.7 ft |
| 18 015050 | US 41 NB (Old US 41, Terre Haute) | 13 ft 5 in | US 41 NB, 14 ft 1 in | Google Street View (2026-09): 14 ft 2 in over the traffic lane, 13 ft 6 in over the right shoulder; 2026 federal file: 14.7 ft in the usable lane, 13.5 ft only at the lowest point |

The US 41 row was added on 2026-12-29. The four before it were found on 2026-12-25 by driving test trips under 73 listed bridges on main roads.

**Kept as they were:**

| Bridge | Height | Why |
|---|---|---|
| I-43/94 under S Chase Ave, Milwaukee | 13 ft 5 in | measured 13.5 ft northbound, inspected 2025-10. The owner saw no sign, but a measured height wins |
| I-93 north, Braintree MA | 13 ft 7 in | measured 13.6 ft, inspected 2025-06. The owner saw no sign, but a measured height wins |
| I-278 at the Brooklyn Bridge | 13 ft 3 in | sign 12 ft 4 in, read by the owner: about 13 ft 4 in measured. A truck was seen under it |
| I-94 to WIS 175 ramp, Milwaukee | 13 ft 6 in | higher in the 2026 file, but not measured later |
| CA 110 at US 101, Los Angeles | 13 ft 6 in | the 2026 file has 13.5 ft for the freeway under US 101 northbound (inspected 2025-05), no ramp. A northbound sign says 15 ft 0 in on the lower bridge; not settled |
| I-395 at K St, I-278 (2), I-495 tunnel (2), I-93 (2) | 13 ft to 13 ft 7 in | the 2026 file still has them |

## The per-state files (2026-12-29)

624,996 bridges in 53 files (zip dated 2026-10-05, sha256 e3cdc9b87053edd2356f5d8b4b7314f2dd43bdd512f5bdc1772bcea6b4958916). Low bridges in the app: 22,361 before, 22,369 now (26 added, 18 gone, 15 changed). Weight limits, with the unknown ones: 6,380 before, 6,405 now (29 added, 4 gone, 5 changed), most of them in Rhode Island and New Jersey.

Fewer weight limits came in than the rough count of 143. Nearly all of Idaho's are axle limits, and only for trucks with 4 to 7 axles, emergency vehicles and rating loads, with the same number for all. Idaho has none for ordinary trucks (checked 2026-12-31), so they aren't used. Alabama names its trucks in its own way, which isn't read yet.

Every changed height on an interstate or US highway:

| Bridge | Before | Now |
|---|---|---|
| I-95 under Dry Bread Rd, VA | 14 ft 8 in | 14 ft 11 in |
| US 41 NB under US 50, IN | 14 ft 7 in | 14 ft 10 in |
| LP 70 under I-70 E, MO | 14 ft 7 in | 14 ft 10 in |
| I-66 under Ashville Rd, VA | 13 ft 11 in | 14 ft 8 in |
| Wooddale Rd under I-290 WB, IL | 14 ft 7 in | 14 ft 9 in |
| ramp to I-64 E, St. Louis (own deck) | 14 ft 11 in | 14 ft 9 in |
| Midland Ave under I-80, IL | 14 ft 10 in, WB | 14 ft 10 in, EB (one row for the pair) |
| I-95 NB "W Harris St" (a place in Iowa), Payne Rd under I-295 ME | 14 ft 11 in, 14 ft 4 in | gone |
| own deck: US 175 EB TX, I-635 frontage TX, private road over I-15 NV, I-65 at E Ormsby Ave KY | 14 ft 5 in to 14 ft 9 in | gone (rule 19, or no longer low) |
| Service Rd under US 70, Morehead City NC | not listed | 10 ft 10 in |
| own deck: 2 1/2 Mile Rd over I-15, ID | not listed | 11 ft 3 in at the lowest point, lane clear |
| Linn Rd under I-57, IL | not listed | 13 ft 4 in |
| TR 163B under I-57 SB, IL | not listed | 13 ft 10 in |
| own deck: US 2B over the Red River, ND | not listed | 13 ft 11 in, lane 16 ft 8 in |
| I-95 under Coles Hill Rd, ME | not listed | 14 ft 2 in |
| Trendley Ave under I-55/64, IL; Koch Rd under I-255 N, MO | not listed | 14 ft 7 in |
| Exit 19 ramp under I-95 NB, ME | not listed | 14 ft 8 in |
| US 59 under I-29 S, MO | not listed | 14 ft 9 in |
| Kingsley Rd under I-635 WB, TX | not listed | 14 ft 10 in |
| NE Parvin Rd under I-29 S, MO; CR 121 under US 36, OH; NC 49S under I-40/85, NC; I-94 EB under MSAS 154, MN | not listed | 14 ft 11 in |

The two Virginia bridges and US 41 went up because the clean file shows that only the edge is low there: the usable lane has 15.5 to 16 ft (rule 3). US 206 (S Broad St, Trenton NJ, over Assunpink Creek) now has its 8 tons. US 176 over the NS railroad in Inman SC is open in the clean file, so its note about unknown tons is gone.

The tables above and "Per state" below are from 2026-12-24.

## Sources

| Source | Date | Terms, as stated | Used for |
|---|---|---|---|
| [National Bridge Inventory 2026](https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm), the [zip of state workbooks](https://www.fhwa.dot.gov/bridge/nbi/2026/Excel/2026%20NBI%20Excel%20Data%20Files.zip) | 2026-10-05 | public domain | all states and Puerto Rico |
| [Connecticut CTDOT bridges](https://services1.arcgis.com/FCaUeJ5SOVtImake/arcgis/rest/services/CTDOT_Bridges/FeatureServer/0) | updated nightly, read 2026-12-23 | disclaimer only | clearances, railroad bridges, weights |
| [Ohio ODOT bridges](https://services1.arcgis.com/1AlElnGrgBM62OSj/arcgis/rest/services/View_Bridges_gdb/FeatureServer/0) | 2026-10-12 | public information | clearances, railroad bridges |
| [Minnesota MnDOT bridges](https://webgis.dot.state.mn.us/65agsf1/rest/services/sdw_infra/BRIDGES/MapServer/0) | 2026-07-07 | no restriction, credit appreciated | clearances, railroad bridges |
| [District of Columbia clearances](https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Transportation_WebMercator/MapServer/3) | 2026-05 | CC BY 4.0 | clearances, railroad bridges |
| [Washington WSDOT bridges](https://data.wsdot.wa.gov/arcgis/rest/services/Shared/BridgeData/MapServer/2) | 2026-12-23 | planning use only; the user agrees to **indemnify WSDOT** | clearances, railroad bridges |
| [Missouri MoDOT Restricted Structures](https://mapping.modot.org/arcgis/rest/services/MotorCarrier/RestrictedStructures/MapServer/0) | undated, newer than 2025-12-31, read 2026-12-24 | none stated | weights |
| Oklahoma ODOT bridges, [on](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OnSystem_Bridges/FeatureServer/0) and [off](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OffSystem_Bridges/FeatureServer/0) the state system | edited 2026-12-21 | "Authorized reference use only." On by the owner's decision, see [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md) | clearances, railroad bridges, weights |
| [Texas TxDOT load restricted bridges](https://maps.dot.state.tx.us/arcgis/rest/services/LRBM/MapServer/0) | 2026-05-30 | copyright TxDOT, for information only. On by the owner's decision | weights |
| [Washington WSDOT truck restrictions](https://wsdot.com/travel/real-time/truck-restrictions) | live, read 2026-12-23 | none seen on the page | weights |
| [Indiana INDOT bridge clearances](https://gis.indot.in.gov/ro/rest/services/DOT/INDOT_RH_BRIDGE_CLEARANCE/MapServer/0) | rows edited until 2026-12, many measured in 2020 | none stated | clearances: 55 changed, 20 added, 3 raises undone |
| [Kentucky KYTC bridges](https://services2.arcgis.com/CcI36Pduqd0OR4W9/arcgis/rest/services/Kentucky_Bridge_Locations_view/FeatureServer/0) | edited 2026-12-20 | CC0, public domain | clearances: 3 changed, 2 added |
| [Louisiana DOTD bridges](https://maps.dotd.la.gov/gdw/rest/services/Bridges/Bridge_Information/MapServer/0) | 2026-12-04 | none stated | clearances: kept 10 older heights that the federal file would have raised |
| [Utah UDOT bridges](https://maps.udot.utah.gov/central/rest/services/UDOT/UDOTBridgesOpenData/MapServer/0) | refreshed daily | informational, verify in the field | clearances: 5 added, 2 raises undone |
| [Delaware DelDOT bridges](https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Transportation/DE_Roadways_Main/FeatureServer/0) | live, read 2026-12-24 | as is, at your own risk | clearances (nothing to change), weights |
| [Iowa DOT bridges](https://gis.iowadot.gov/agshost/rest/services/Bridges_Structures/Bridges_Structures_SNBI/FeatureServer) | nightly, from the inspectors' system | none stated | clearances: 4 changed, 2 added. Weights: whether a sign is up; the tons aren't in it yet ([BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md), assumption 32) |
| [Virginia VDOT bridges](https://services.arcgis.com/p5v98VHDX9Atv3l7/arcgis/rest/services/VDOTBridgesCulverts_ec/FeatureServer/0) | live, read 2026-12-24 | see [BRIDGE_WEIGHTS.md](BRIDGE_WEIGHTS.md) | clearances: 4 changed, 18 added |
| [Kansas KDOT vertical clearances](https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Vertical_Clearances/MapServer/0), under 15 ft | read 2026-12-24 | no warranty | clearances: 4 added |
| [Pennsylvania PennDOT bridges](https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0) | 2026-11-23 | informational and planning purposes | clearances |

The older copy of the low bridge list is the federal one of June 2025, edited 2025-08-11. The federal site answered with an error all day, so its 2026 files were read from the Internet Archive (copies of 2026-11-08).
| [Texas TxDOT Bridges](https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Bridges/FeatureServer/0) | edited 2025-09-02 | "Copyright 2022"; no commercial use, and **no passing on to others without TxDOT's written consent**. On by the owner's decision, only for gaps | clearances: 55 added; railroad bridges: 310; weights: 8 |
| [Colorado CDOT vertical clearances](https://services.arcgis.com/yzB9WM8W0BO3Ql7d/arcgis/rest/services/Bridges_Vertical_Clearance/FeatureServer/0) | edited 2026-07, no date by row | as is, no ban found | clearances: 10 changed, 9 added; railroad bridges |
| Height signs on the bridges, seen in Google Street View | pictures of 2025-08 to 2026-11, viewed 2026-12-24 and 2026-12-29 | facts read off a sign; no picture is kept | clearances: 10 changed |

**I-25 in Denver, the signs.** Colorado's list has 12 ft 8 in for Speer Boulevard, the federal file 14 ft 6 in to 14 ft 8 in. The signs explain it: the low number is the shoulder under the arch.

| Bridge over I-25 | Signs, left to right | Picture | Used |
|---|---|---|---|
| Speer Boulevard, southbound I-25 | 12-5 (shoulder), 14-6 (left lane), 16-9, 16-2. A sign before it at 15th Street says "14-6 left lane" | 2026-08 | 14 ft 6 in |
| Speer Boulevard, northbound I-25 | 14-2 (left edge), 14-11, 16-3, 15-2; second bridge 14 ft 7 in and 15 ft 2 in | 2026-11 | 14 ft 6 in |
| 23rd Avenue, southbound | 12-11 (shoulder), 15-1, 16-1, 15-5 | 2025-08 | |
| 23rd Avenue, northbound | about 13-6 (shoulder, partly hidden), 14-6 (left lane), two more | 2026-08 | 14 ft 6 in |
| 15th Street | no height sign on the bridge | 2026-08 | the federal 16 ft 5 in |

So I-25 stays open to a 13 ft 6 in truck. Which of the two Speer bridges has the 14-6 sign isn't certain, so both got it. 

**Other signs in Colorado**

| Bridge | Sign | Picture | Colorado's list | Federal file | Used |
|---|---|---|---|---|---|
| Valley Road under I-25, Johnstown | 12-10 | 2019-08 | 12 ft 8 in | 14 ft 9 in, 14 ft 2 in in 2026 | 12 ft 8 in, the stricter |
| CR 122 under US 285, Morrison | 14 FT 0 IN | 2025-06 | 13 ft 8 in | 14 ft 7 in | 14 ft 0 in |
| CR 1 under I-76, Wiggins | 13-10 | 2026-04 | 12 ft 11 in | 14 ft 0 in | 13 ft 10 in |
| CR 386 under I-76, Roggen | none seen | 2026-04 | 13 ft 7 in | 14 ft 0 in | 13 ft 7 in |
| US 6 tunnels 1, 2 and 3 | none seen at the entrances | 2025-05 | 12 ft 4 in to 13 ft 0 in | not listed | the list; OpenStreetMap has 13 ft 0 in |
| US 550 tunnel, Ouray | none seen | 2022-12 | 13 ft 9 in | not listed | the list |

The frontage roads under I-25 near Carr and South Koepke Road under I-70 have no usable picture; Colorado's numbers stay there.

**Not used**

| Source | Why |
|---|---|
| [Texas clearances](https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Vertical_Clearances/FeatureServer/0) (2025-01) | only ranges ("between 14 and 16 feet"), and they don't agree with the signs, see below. Texas heights come from the federal file |
| Texas DMV's [low clearance pages](https://www.txdmv.gov/motor-carriers/low-clearance) | no date, bridge numbers or positions; still lists Dalhart's old road |
| Tennessee's [posted bridge PDFs](https://www.tn.gov/tdot/traffic-operations-division/oversize---overweight-permits/bridge-information.html) | the site refuses automated reading. Tennessee's 81 limits come from the federal file |
| South Carolina | one posted load per bridge, not per kind of truck |
| Alaska | posted, but no tons |
| [Missouri's clearances](https://mapping.modot.org/arcgis/rest/services/BaseMap/StateBridges/MapServer/3) | 2 in below the federal heights on nearly every bridge; most rows are from 2014 to 2020, older than the federal inspections. Still used for railroad bridges |
| [Illinois's clearances](https://gis1.dot.illinois.gov/arcgis/rest/services/Permits/TruckPermitRoutes/MapServer/15) | no bridge numbers. Still used for railroad bridges |
| [Vermont's clearances](https://maps.vtrans.vermont.gov/arcgis/rest/services/Layers/Bridges/FeatureServer/0) | made in 2021, older than the federal file |
| Michigan | no heights and no tons |

**Texas's ranges, tried and not used.** Of 126 railroad bridges in and around Texas that have both a range and a known height, 17 are signed lower than the range: mostly 13 ft 8 in to 13 ft 11 in against "between 14 and 16", and once 13 ft 6 in against "between 16 and 18" (SH 183). Reading a range as "it fits" could send a truck into such a bridge. 115 bridges are in the range "less than 14 feet"; 61 of them have no low bridge nearby in our lists, mostly highway turnarounds and small streets. The range gives no height, so they aren't in the app.

## Per state, low bridges and tons

"Our low bridges" is the federal copy of June 2025 under 15 ft 1 in, beneath or above the deck, before the list drops rows. Lowered, raised and added include the state lists. "Newest inspection" is the latest among our low bridges in the 2026 file. Tons are from the 2026 federal file; since 2026-12-24 the states' own lists come first in Nebraska, West Virginia, Montana, North Dakota and Delaware. An empty cell for tons means none used, not that the state has no posted bridges.

| State | Our low bridges | Newest inspection | Same | Lowered | Raised | Added | Kept against a higher or odd number | No height in the new file | Not matched | Railroad heights | Tons |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AK | 18 | 2026-02 | 10 | 0 | 0 | 0 | 1 | 0 | 7 |  | 1 |
| AL | 93 | 2026-05 | 61 | 6 | 2 | 27 | 4 | 4 | 16 |  | 1 |
| AR | 91 | 2026-06 | 81 | 3 | 1 | 1 | 1 | 1 | 4 |  |  |
| AZ | 156 | 2026-01 | 79 | 0 | 0 | 2 | 1 | 0 | 76 |  | 1 |
| CA | 1339 | 2026-05 | 1246 | 2 | 1 | 12 | 2 | 55 | 33 |  |  |
| CO | 101 | 2026-02 | 63 | 16 | 17 | 26 | 10 | 4 | 5 |  | 2 |
| CT | 692 | 2026-03 | 277 | 24 | 3 | 12 | 24 | 350 | 14 | 15 |  |
| DC | 98 | 2025-12 | 76 | 4 | 0 | 11 | 1 | 2 | 19 | 56 |  |
| DE | 41 | 2026-02 | 41 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |
| FL | 404 | 2026-01 | 379 | 4 | 1 | 3 | 1 | 1 | 18 |  |  |
| GA | 88 | 2025-12 | 81 | 0 | 0 | 1 | 1 | 4 | 2 |  |  |
| HI | 26 | 2025-08 | 16 | 2 | 4 | 3 | 0 | 4 | 0 |  |  |
| IA | 257 | 2026-06 | 147 | 26 | 2 | 10 | 1 | 74 | 11 |  | 60 |
| ID | 84 | 2026-03 | 66 | 0 | 2 | 0 | 2 | 1 | 13 |  |  |
| IL | 443 | 2026-02 | 345 | 0 | 43 | 378 | 44 | 1 | 10 |  |  |
| IN | 564 | 2026-04 | 479 | 66 | 10 | 33 | 7 | 34 | 23 |  | 2 |
| KS | 253 | 2025-12 | 67 | 0 | 0 | 9 | 1 | 170 | 15 |  |  |
| KY | 215 | 2025-12 | 183 | 5 | 9 | 8 | 4 | 7 | 11 |  |  |
| LA | 191 | 2025-12 | 78 | -2 | 3 | 41 | 36 | 54 | 14 | 1 |  |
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
| TX | 902 | 2026-02 | 288 | 85 | 13 | 238 | 49 | 429 | 39 | 575 | 253 |
| UT | 63 | 2025-12 | 41 | 14 | 0 | 8 | 5 | 1 | 7 |  | 6 |
| VA | 443 | 2026-05 | 382 | 22 | 2 | 7 | 4 | 22 | 31 |  |  |
| VT | 256 | 2026-04 | 210 | 18 | 7 | 1 | 11 | 2 | 8 |  |  |
| WA | 256 | 2025-12 | 172 | 8 | 1 | 68 | 15 | 47 | 13 | 150 | 11 |
| WI | 391 | 2026-01 | 348 | 1 | 15 | 3 | 13 | 3 | 11 |  |  |
| WV | 274 | 2026-06 | 60 | 1 | 54 | 7 | 21 | 121 | 17 |  | 217 |
| WY | 132 | 2026-03 | 106 | 4 | 6 | 12 | 2 | 0 | 14 |  |  |
| **All** | 21320 | | 13007 | 489 | 409 | 1378 | 670 | 5500 | 1327 | 1327 | 823 |

Checked with the 2026 file and nothing to change for clearances: Alaska, Delaware, New Mexico, Puerto Rico. No height changed, and only a few bridges were added, in Arizona, Georgia, Kansas, Michigan, South Carolina and South Dakota. Arizona, New Mexico, New Jersey, Maine, Rhode Island and Pennsylvania have many bridges the new file doesn't clearly match; those are unchanged.

**Weights:** Missouri: a newer source was found, see rule 4. MoDOT's list of weight restricted bridges of [May 2023](https://www.modot.org/media/45673) names 900 bridges but no tons, so it isn't used. Kentucky, Pennsylvania, Minnesota, Illinois, Wisconsin, Kansas, Georgia, Arkansas, New York, North Carolina and Oregon keep their own lists, read the same day. No newer list with tons was found for Hawaii, Puerto Rico, South Carolina, Mississippi's state roads and Massachusetts. On 2026-12-24 every state was searched for a live source: [BRIDGE_SOURCES.md](BRIDGE_SOURCES.md).

## Where it stays thin

- **5,500 of the 21,320 low bridges have no height in the 2026 file**, mostly Pennsylvania (1,591), Michigan (993), Ohio (649), Texas (429), Connecticut (350) and New Jersey (318). The new format doesn't require one off the national highway system. Their old heights stay.
- 1,327 weren't matched for certain: 131 not found, 1,196 found under another place or name.
- 224 of our low bridges are marked closed in the new file. They stay in the list.
- Federal numbers can be wrong. Kept or not added because of doubt: 655 (last clearance column) and others of new bridges; the generator prints the reasons.
- US 281's exit ramp in San Antonio (17 ft 8 in to 13 ft) and a ramp to I-215 south in Las Vegas (17 ft 6 in to 12 ft 3 in) are large drops that nobody checked against a picture.
- News, not checked with an official source: a 17-ton limit on Washington Crossing-Pennington Road over the CSX tracks in Mercer County, NJ. It isn't in the list. Bobtown Road's bridge in Greene County, PA (25 and 30 tons) already was.
- Apart from the I-25 bridges in Denver, nothing was compared with real signs, and nothing ran on a phone.
