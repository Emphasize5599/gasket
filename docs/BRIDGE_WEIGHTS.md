# Bridge weight limits on truck routes

Built on `maps/bridge-weights`, 2026-12-23. The app has its own list of posted bridge weight limits, for bridges the rig drives across. It works without an Umbrel update.

| File | What it does |
|---|---|
| `tools/gen-bridge-weights.js` | makes the list; sources and their on/off switches are at the top |
| `tools/bridge-weight-signs.json` | weight signs read by hand in Street View, and bridges that aren't posted any more; survives a rebuild |
| `assets/web/bridgeweights-data.js` | the list, 328 KB (133 KB zipped), loaded only when a truck route is searched |
| `assets/web/bridgeweights.js` | which limit is this rig's, and which bridges a route drives across |
| `assets/web/lowbridges.js` | matching a route to a bridge (`crossing`, `near`), shared with low bridges |
| `tests/bridge-weights.test.js`, `tests/bridge-axles.test.js` | tests |

## What the app does

1. **Certain and over the limit:** kept off, like a low bridge. If every route crosses one, no route is offered and the page says why. A Google Maps link that crosses one isn't offered either.
2. **Probably over the limit:** no detour. A red alert, a line at that link, and a question before the link opens.
3. **Posted, tons not known:** one line under "Watch for": "may have a posted weight limit; the tons aren't known". Never a detour.
4. Exactly at the limit passes. One pound over doesn't. The rig's weight is never rounded; limits are shown in tons and pounds.
5. Where OpenStreetMap has the limit, the router already keeps the rig off. The route then never crosses that bridge, so nothing is said twice.
6. Truck links saved before this version are asked again once. Trips with older saved truck roads say that weight limits weren't checked.

**A bridge under another name (since 2026-12-31).** When the names don't fit, the route is within 8 m of the listed point, and water or a railroad is beneath, the app warns; it never goes around. Before, it said nothing if the map marked no bridge there or one of another length. Testing the whole list on the map of 2026-12-22 found this at about 1,000 of 4,106 bridges, mostly county roads in Oklahoma that the state numbers its own way. The same rule warns about bridges listed as closed. County road names CH, CSAH, CTH and "county highway" now count as the same.

**Ramps without a name (since 2027-01-01).** Maps rarely name ramps, and can draw several as one long bridge. On a bridge without a name, within 8 m of a bridge listed as a ramp, the app warns; it never goes around. Found at the three ramps of WV 6 at 38.184,-81.315 (30 tons for combinations).

"Certain" needs all of these: the route's own bridge matches in place and direction, the road's name fits, the limit is for this kind of vehicle, the source isn't warn-only, and no bridge right beside it on the same road has another limit or none.

## Which limit applies

| Vehicle | Limit |
|---|---|
| Tractor with its trailer | combination; where the list has one by axles (Illinois, Delaware, Connecticut) and all axles are known, that one |
| Tractor alone, box, dump, tanker, motorhome, bus: 2 axles | 2-axle single |
| The same, 3 axles | single with 3 (or more) |
| The same, 4 axles | single with 4 where the list has one, else the one for 3 |
| Pickup or single truck with a trailer | combination, for the whole weight. If the sign only has a single limit and the whole weight is over it: a warning |

A limit for all vehicles applies to everyone. A blank stops nobody, so a limit for single trucks never stops a semi. Emergency-vehicle limits aren't used.

The axles come from Garage when it has them (`corners.axles`). Otherwise up to 33,000 lb counts as 2 axles and more as 3. If such a truck is over a lower limit for 4 axles but not over the one for 3, the app only warns.

### Limits on an axle

Some signs limit a single axle or a tandem (two axles close together) instead of, or besides, the whole truck. The app knows the whole weight and the number of axles, not the weight on each. So `axle()` in `bridgeweights.js` says:

- **Certain, kept off:** no legal way of loading could pass. Only a limit for single axles on the sign: the weight is over number of axles × limit. A tandem limit: the weight, less 20,000 lb for the steering axle, is over what the other axles may carry (the limit for each pair, 20,000 lb or the sign's single limit for one alone).
- **Likely, a warning:** over it with a usual load. Semi: 12,000 lb in front, the rest even over the other axles. Single truck: a third in front, at most 20,000 lb. With a trailer behind anything else: a fifth in front.
- **Otherwise nothing.** Exactly at the limit passes; nothing is rounded.
- **Axles not known:** only ever a warning, with a usual number of axles.

Examples for a tandem limit of 24,000 lb and a five-axle semi: over 68,000 lb it is kept off, from 60,001 to 68,000 lb it is warned, 60,000 lb and less says nothing.

The warning names the limit on the sign and says that Gasket estimates the axle weight from the whole weight and the number of axles. The whole-weight limit is checked first.

## Sources

Positions, lengths and names: National Bridge Inventory, NTAD copy edited 2025-08-11, public domain. Road classes 01, 02, 06, 07, 11, 12, 14, 16 and 17. Tons: state lists, and the 2026 federal file for states without one, all in US short tons, read 2026-12-23.

**On**

| Source | Limits read | On these roads | Terms, as stated |
|---|---|---|---|
| [Kentucky, KYTC Bridge Weight Limits](https://maps.kytc.ky.gov/arcgis/rest/services/Apps/BridgeWeightLimits_Ext_Prd/MapServer/1) | 2,856 | 366 | CC0, public domain |
| [Pennsylvania, PennDOT bridges](https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0) | 2,141 | 214 | open data, "informational and planning purposes" |
| [Minnesota, MnDOT Bridges](https://webgis.dot.state.mn.us/65agsf1/rest/services/sdw_infra/BRIDGES/FeatureServer/0) | 1,212 | 215 | no restriction, credit appreciated |
| [Illinois, IDOT truck permit routes, State Ton Structures](https://gis1.dot.illinois.gov/arcgis/rest/services/Permits/TruckPermitRoutes/MapServer/12) | 84 | 57 | liability disclaimer only |
| [Wisconsin, WisDOT weight restricted bridges](https://dotmaps.wi.gov/arcgis/rest/services/agohub/WEIGHT_RESTRICTED_BRIDGES/MapServer/0) | 455 | 43 | liability disclaimer, "not intended to be used for navigation" |
| [Kansas, KDOT Posted Bridges](https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Posted_Bridges/MapServer/0) | 64 | 48 | liability disclaimer. **Warns only**, see assumption 7 |

| [Connecticut, CTDOT bridges](https://services1.arcgis.com/FCaUeJ5SOVtImake/arcgis/rest/services/CTDOT_Bridges/FeatureServer/0), updated nightly | 34 | 14 | disclaimer only |
| [National Bridge Inventory 2026](https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm), 2026-10-05 | 799, and 1,530 with a limit for 4 axles or on an axle | 527 | public domain. Rules and counts per state: [BRIDGE_UPDATES.md](BRIDGE_UPDATES.md) |
| Weight signs read in Google Street View, 2026-12-29 and 2027-01-01 | 27 | 27 | facts read off a sign; no picture is kept. Each with its link and month: [BRIDGE_LOOKUPS.md](BRIDGE_LOOKUPS.md#weight-signs-read-2026-12-29) |

The rest of each list is on smaller roads or didn't match a federal bridge; those two weren't told apart.

**On since 2026-12-23, by the owner's decision.** Their pages don't plainly allow passing the list on. The owner named these six to be in the app and in this public repository.

| Source | Limits read | On these roads | Terms, as stated |
|---|---|---|---|
| [Georgia, GDOT Restricted Bridges](https://enterprisegis.dot.ga.gov/hosting/rest/services/RestrictedBridges/MapServer/0) | 1,810 | 710 | none stated |
| [Arkansas, ARDOT Bridges_WeightRestrictions](https://gis.ardot.gov/referenced/rest/services/BridgeOperations/Bridges_WeightRestrictions/FeatureServer/0) | 616 | 316 | none stated on the list; ARDOT's map portal says use is at your own risk |
| [New York, NYSDOT Structures](https://gisportalny.dot.ny.gov/hostingny/rest/services/Asset/NYSDOT_Structures/FeatureServer/0) | 646 | 130 | "welcome to freely download and use" it, at your own risk; the user agrees to **indemnify the state** against claims. Mentions re-use, says nothing about passing it on |
| [North Carolina, NCDOT Structures](https://gis11.services.ncdot.gov/arcgis/rest/services/NCDOT_Structures/MapServer/0), all roads, published again every night | 2,003 | 209 | disclaimer only: made for emergency response, may not be current. NCDOT's twin layer, NCDOT_DynamicStructures, says it is for NCDOT staff only and isn't used |
| [North Carolina, NCDOT primary list, Dec 2026](https://xfer.services.ncdot.gov/imgdot/DOTPostedBridges/StatewideBridgeTable.pdf) | 52 | 1 | the source until 2026-12-24; now only for a bridge the layer above doesn't have. None on the list. [NCDOT's site](https://www.ncdot.gov/about-us/how-we-operate/policy-process/Pages/terms-use.aspx) allows copying and passing on **for non-commercial use, unaltered**. Gasket takes the numbers out of the list |
| [Oregon, ODOT Route Map 8](https://gis.odot.state.or.us/arcgis1006/rest/services/agol/CCD_Routemaps/MapServer/17), layer dated 2026-11-18 | 21 | 21 | none stated |
| [Missouri, MoDOT list of 2018-09-21](https://www.modot.org/media/20416) | 265 | 111 | none found on modot.org; the owner decided on 2026-12-23 to include it. **Warns only**, because it is old. 30 of the 111 are used: the layer below has 68, and 13 bridges were replaced by new ones since. MoDOT's own link (modot.org/bridgelimits) still gave this file on 2026-12-24, and no newer list with tons was found. In the 2026 federal file, 17 of the 30 are still posted, 4 no longer are, 2 are new bridges of 2025, and 7 have no clear match; it has no tons for any of them |
| [Missouri, MoDOT Restricted Structures](https://mapping.modot.org/arcgis/rest/services/MotorCarrier/RestrictedStructures/MapServer/0), the layer behind MoDOT's own service | 139 | 97 | none stated. Avoided since the owner's decision of 2026-12-24 (warned only before). See assumption 18 |
| Oklahoma, ODOT bridges [on](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OnSystem_Bridges/FeatureServer/0) and [off](https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OffSystem_Bridges/FeatureServer/0) the state system, edited 2026-12-21 | 3,757 | 1,148 | "Authorized reference use only." Read again 2027-01-01 without the replaced bridges, see assumption 19 |
| [Texas, TxDOT load restricted bridges](https://maps.dot.state.tx.us/arcgis/rest/services/LRBM/MapServer/0), 2026-05-30 | 1,826 | 306 | copyright TxDOT, "for informational purposes only". Other TxDOT layers also forbid passing them on without written consent |
| [Texas, TxDOT Bridges](https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Bridges/FeatureServer/0), edited 2025-09-02 | 1,967 | 20 | "Copyright 2022", no commercial use, no passing on without TxDOT's written consent. On by the owner's decision of 2026-12-24, only for bridges the list above doesn't have |
| [Washington, WSDOT truck restrictions](https://wsdot.com/travel/real-time/truck-restrictions), live | 6 | 6 | none seen on the page |

**On since 2026-12-24, by the owner's decision:** facts such as tons have no copyright, and what the lists say about themselves is written down here.

| Source | Limits read | On these roads | Terms, as stated |
|---|---|---|---|
| [Alabama, ALDOT Bridge Posting Report](https://www.dot.state.al.us/business/permits/pdf/BridgePostingReport.pdf) of 2022-12-15, state-owned bridges only | 6 | 4 | none in the report. ALDOT's web pages say "Copyright © … All rights reserved" |
| [Louisiana, DOTD Bridge Information](https://maps.dotd.la.gov/gdw/rest/services/Bridges/Bridge_Information/MapServer/0), updated 2026-12-04 | 1,825 | 484 | none stated; readable without a login. DOTD's separate [Posted_Bridges](https://maps.dotd.la.gov/gdw/rest/services/Bridges/Posted_Bridges/MapServer) service asks for one and wasn't used |
| [Virginia, VDOT bridges and culverts](https://services.arcgis.com/p5v98VHDX9Atv3l7/arcgis/rest/services/VDOTBridgesCulverts_ec/FeatureServer/0), 2026-11-10, the layer behind VDOT's public truck map | 1,047 | 207 | "VDOT's digital data files are for use in performing the official business of the Commonwealth of Virginia. VDOT Divisions set all policy on the allowable uses of this data." At your own risk. Says nothing about passing it on |

**On since 2026-12-24: live layers from the search of all 50 states** ([BRIDGE_SOURCES.md](BRIDGE_SOURCES.md)), the first four in place of the federal file, which still fills the gaps.

| Source | Limits read | On these roads | Terms, as stated |
|---|---|---|---|
| [Nebraska, NDOT Posted Bridges](https://gis.ne.gov/dot/rest/services/PostedBridgesDOT/MapServer/0), edited 2026-10-30 | 3,078 | 307 | "public dataset", credit appreciated |
| [West Virginia, WVDOH Bridge Restrictions](https://gis.transportation.wv.gov/arcgis/rest/services/Projects/Bridge_Restrictions/MapServer/0) | 711 | 190 | none stated |
| [North Dakota, NDDOT bridge inventory](https://services1.arcgis.com/EDijJFsQQwgz8X53/arcgis/rest/services/bridge_gdb/FeatureServer/0), edited 2026-12-21 | 616 | 56 | general reference, as is |
| [Montana, MDT Bridges](https://gis.mtmdt.us/hosting/rest/services/Hosted/Bridges/FeatureServer/0), 2026-12-02 | 326 | 33 | as is |
| [Illinois, IDOT local bridges](https://gis1.dot.illinois.gov/arcgis/rest/services/GAI/ObstructionsRestrictions/MapServer/13) | 657 | 90 | none stated |
| [Delaware, DelDOT bridges](https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Transportation/DE_Roadways_Main/FeatureServer/0) | 38 | 13 | as is, at your own risk |
| Iowa, three official sources joined by bridge number: status from [Bridges_Structures_SNBI, table 2](https://gis.iowadot.gov/agshost/rest/services/Bridges_Structures/Bridges_Structures_SNBI/FeatureServer/2), nightly; tons from the federal file, else from the older service [Bridges_Structures](https://gis.iowadot.gov/agshost/rest/services/Bridges_Structures/Bridges_Structures/FeatureServer/0), last updated 2026-09-14 | 3,516 | 222 and 2 shared with Nebraska | none stated for passing it on. The older service: **"Data should not be used for decision making, as certain data values may not reflect current conditions."** (Wisconsin has a similar line about navigation.) Rules: assumption 32 |
| [Vermont, VTrans bridges](https://maps.vtrans.vermont.gov/arcgis/rest/services/Layers/Bridges/FeatureServer/0), made in 2021 | 134 | 9 | none stated. **Warns only**, because it is old |

To take one out again: `on: false` in the generator, and run it.

**Oklahoma, Texas and Washington** were added on 2026-12-23. The owner first left Texas out because of its terms, then decided to use Oklahoma and Texas for the same reasons as North Carolina (next paragraph), and Washington too. Those reasons were looked up for North Carolina; nobody checked Oklahoma's or Texas's own law. Texas's terms are the plainest ban of all the lists here.

**Why North Carolina stays in** (owner told of the terms, 2026-12-23; not legal advice). Gasket takes bridge numbers, places and tons, which are facts, and not the state's document or its layout. Facts have no copyright (Feist v. Rural, 499 U.S. 340, 1991). North Carolina law calls public records the property of the people (G.S. 132-1(b)); its section that lets an agency forbid commercial use of map data names counties and cities, not the state (G.S. 132-10). NCDOT's terms speak of images, documents and other information and don't say that using the site means agreeing to them. No case about this list was found, and courts have differed on states' own maps (County of Suffolk v. First American, 2d Cir. 2001; Microdecisions v. Skinner, Fla. 2004). Written permission from NCDOT's Office of Communications would settle it, and matters more if Gasket is ever offered commercially.

**Oregon** publishes Route Map 8 as a [list](https://www.oregon.gov/odot/Forms/Motcarr/8121List.pdf) with mile points (May 2026) and as a map layer with positions and bridge numbers (November 2026). The layer is used, so nothing had to be guessed from mile points. All 11 bridges with a limit for ordinary trucks matched a federal bridge by number. The other 438 rows only limit emergency vehicles, single trucks with 4 to 7 axles, or oversize permits, and aren't used.

**Alabama, Louisiana and Virginia against the 2026 federal file.** Louisiana: the file has tons for 946 bridges, but they don't fit the signs (44 to 54 tons where the sign says 10-15 or 15-25), so only the state's tons are used. Virginia: other states use the same bridge numbers; of 93 bridges that seem to have tons, only 21 have a number of their own. Where VDOT and the file both have tons, 3 of 11 differ. VDOT's are used. 463 of VDOT's posted bridges are marked posted in the file too, without ordinary tons; 346 are marked open there, and VDOT's limit stays. Alabama: only one federal limit fits a bridge of ours (LIDAR RD, 5 tons); it is used next to the state's.

**Left out:** weight limits from OpenStreetMap: the router already obeys them. Where a listed bridge is on the map does come from there, as a separate part with its own license ([BRIDGE_MAP.md](BRIDGE_MAP.md)).

No state list with tons found (the federal file has some for a few of them): see the table of all states in [BRIDGE_SOURCES.md](BRIDGE_SOURCES.md).

## What is in the list

- 6,060 bridges with a limit: 1,667 on main roads, 4,393 on collectors (07 and 17) or without a class. 3,869 have a combination limit under 40 tons.
- 611 have a number of their own for single trucks with 4 axles: 459 besides the one for 3 axles, of which 55 are lower, and the rest where the sign has none for 3. 136 bridges have nothing but that one.
- 161 have a limit on an axle (160 in Texas, 1 in Mississippi); 115 of these have no gross limit at all. 21 have semis by axles.
- For 20 bridges only these rarer limits are in doubt; they just warn.
- 209 of them only ever warn (3 weight signs read by hand, 55 in Louisiana, 7 in Iowa, 31 in Missouri, 6 in Oklahoma, 20 each in Arkansas and Nebraska, 29 in Texas and a few elsewhere), and 220 have a bridge beside them with another limit or none.
- 430 aren't marked posted in the federal copy. The state's list is newer, so they stay.
- 257 with unknown tons (304 before the signs were read: 22 now have tons, 11 were replaced or aren't posted any more; 6 more settled by the per-state federal files, 8 by the limits for 4 axles and on axles): main roads that aren't freeways, marked posted, federal operating rating under 20 metric tons. The rig must be heavier than the rating.
- For 282 bridges the federal position was over 500 m off. The state's is used where the road name agrees.

The proposal said 312 with unknown tons. That count had left out bridges with an OpenStreetMap limit nearby, which may not shape this list.

## The gap this closes, and what stays

Of 4,388 posted bridges on main roads, 1,178 (27%) have a weight limit in OpenStreetMap within 150 m. Classes 07 and 17 have 11,777 more. So for most states the app still knows nothing.

"Posted" alone is no warning for a tractor-trailer: Arkansas posts I-55 for 4-axle single trucks only, and most Montana signs are for emergency vehicles.

## Checked on real roads

On the public Valhalla server, 2026-12-23.

- **Matching:** 60 random picks from the bridges with a combination limit under 40 tons (a few came up twice; Kansas left out), a short car route aimed over each. 40 routes crossed the bridge: 19 were certain, 19 probable, 2 silent. The other 20 took another road. The two silent ones had a listed position 29 and 40 m from the road.
- **Matching, the five states added later:** 7 random picks each and Oregon's 8 below 40 tons. Of 31 routes that crossed the bridge, 18 were certain, 11 probable, 2 silent (GA: the map marks no bridge there and the name differs). 5 took another road.
- **Way around, semi at 80,000 lb:** US 45/52 west of Peotone IL (35 tons) 6.4 mi instead of 1.7; CR 3 over Lime Creek MN (26 tons) 5.7 instead of 1.7; CR 2 over the Crow River MN (24 tons) 6.7 instead of 2.1.
- **Not said twice:** US 45 over Opossum Creek KY and the Tyrone bridge on US 62 KY: the router goes around by itself and the app says nothing.
- **Interstates:** 60 listed bridges have a freeway class. 28 have a combination limit under 40 tons: 25 of them are ramps, parkways and city bridges in New York that trucks mostly can't use anyway. Only one is an interstate itself: I-71 south over Beargrass Creek KY, 30 tons, warn only because the bridge beside it has no limit. I-535 between Duluth and Superior is listed at 40 tons by both states, so 80,000 lb passes.
- **Demo trips:** The `weight-` trips in `tests/fixtures/demo-trips.json` come out as expected. They check the router's first answer; see [DEMO_FLEET.md](DEMO_FLEET.md).

## Assumptions

1. A state bridge with the same number as a federal one is the same bridge. Without a number (Kansas), it must be within 200 m and on the same road.
2. Bridges beside each other on the same road can't be told apart by a route's line, so if their limits differ, the app only warns.
3. 33,000 lb is the line between 2 and 3 axles when Garage has no axle data.
4. A rig without a weight counts as 80,000 lb (a bus 54,000), as for the router. The page says so.
5. Kentucky: the tons are the "required" posting, used only where the state marks the sign as compliant. Its number for 4-axle single trucks (`REQPST3`) is used since 2026-12-31. The limits for longer single trucks (SU5 to SU7) and emergency vehicles aren't used.
6. Pennsylvania: only status P (posted). Without a combination limit, its one limit counts for everyone. The same goes for Minnesota, whose limit for doubles isn't used.
7. Kansas doesn't explain its columns A, B and C. They are read as single, tractor-trailer and truck with trailers, the order of the usual sign. That is a guess, so Kansas only warns.
8. Illinois: the combination limit is the one for 5 axles or more (3S2). A 4-axle combination (3S1) has its own number since 2026-12-31, used when Garage knows all axles.
9. Wisconsin: "20 TON" counts for all vehicles. Texts like "15-20-30 TON" and closed bridges are skipped.
10. A bridge listed twice with different tons keeps the lower ones and only warns.
11. Arkansas doesn't explain its columns a25 and a6. They are read as single trucks with 2 to 5 axles and with 6 or more, because the tons only rise from one to the next. So a 2-axle truck gets a25. Rows the state calls open or closed are skipped.
12. Georgia: H is the 2-axle truck, type 3 the 3-axle one, and a combination gets the lower of HS and 3S2. Log-truck limits aren't used. "Posted with restrictive loads" counts as posted.
13. New York gives one number per bridge. It counts for everyone.
14. New York lists ramps under their own number; the federal copy names them after the road they leave. They are called "RAMP …" here, so that the 16 tons of a ramp from I-87 don't close I-87.
15. North Carolina: 99 means no limit for that kind. Its positions have 3 decimals, so within 150 m the federal position is used. The map layer has all roads; the older PDF had primary routes only. Rows named CLOSED and rows with 0 tons are skipped. The state's county numbers follow the federal ones except for four: McDowell comes before Macon, Madison and Martin in the federal list and after them in the state's. Without that, 37 limits would have gone to a bridge in the wrong county.
16. Oregon: 3S2 and 3-3 are combinations (the lower counts), type 3 a single truck with 3 axles. Two-axle trucks only get limits "for all vehicles". Oregon's internal highway numbers (HWY 3 is OR 43) are left out of road names.

17. Connecticut: single and all-vehicle limits count for 2 and 3 axles; semitrailer, 3S2 and all-vehicle limits for combinations (the lowest). Since 2026-12-31 its 4-axle limit is used, and when Garage knows all axles, the semitrailer limit counts up to 4 axles and 3S2 for 5.
18. Missouri's layer has no date. It marks a bridge closed that the federal file says closed on 2025-12-31, so it is newer than that. It gives one number per bridge and doesn't explain it. Where the federal file has both, the number is usually the combination's; a single truck's limit can be lower, and the app then doesn't know. 86 of the 97 are posted in the federal file too; 7 are marked open there, and the state's limit stays. I-49 north over Center Creek Overflow (25 tons), I-44 and I-70 (40 tons) have a bridge beside them with another limit or none, so those only warn. Where the layer and the 2018 list differ (21 of 86 shared bridges), the layer counts.

19. Oklahoma writes three numbers in a row, like 151825. They are read as single truck, semi and truck with trailer; NA means no limit for that kind. The combination gets the lower of the last two. Oklahoma doesn't explain it. The federal file has tons for only 4 of these bridges. One has the same three in this order (15, 18, 25), in two the state's are lower, and in one its 23 for a single truck is higher than the federal 15. The state's list counts. Most signs have the same number three times, so the order rarely matters. Only bridges with the sign up are used. One sign, 123456, looks made up and is skipped. Its layer keeps replaced bridges with their old tons, status R; these are left out since 2027-01-01. R isn't explained there. Only 1 of 3,832 posted bridges with R is in the 2026 federal file, but 3,700 of 3,765 others are, and at 325 of the 345 places this removed the federal file has a newer bridge without a limit. At 15 it has the new bridge's own limit; at 5 it shows no new bridge, so their old tons are kept as a warning only (`KEEP` in the generator).
20. Texas gives thousands of pounds (084 = 42 tons). Codes 3 and 9 are gross limits; for whom, see 36. The codes aren't explained; where the federal file has tons too, 364 of 368 agree. Codes 5 and 6 are axle limits, see 35. TxDOT's second list is read the same way and not at all where the 2026 federal file calls the bridge open.
21. Washington: only bridges where WSDOT gives tons for ordinary trucks: US 101 over the Hoquiam River (25 single, 36 semi), SR 529 over the Snohomish River (25 single, 36 semi), SR 548 over Dakota Creek (15) and S 129th St over I-5 (22 single, 35 semi; I-5 itself has no limit there). Two more limit only 4-axle single trucks (SR 206 over Deadman Creek 26, US 101 over Indian Creek 27). The other rows limit 105,500 lb or permits, see 37. WSDOT lists state roads only; the rest of Washington comes from the federal file.
22. Alabama's report has a legend. Two-axle trucks get the lower of "H truck" and "two axle", 3 or more axles the lower of "tri axle" and "concrete truck", combinations the lower of "18 wheeler" and "six axle". Only AL 212 over the Coosa River in Wetumpka limits a semi (30 tons). The report is from 2022; the federal file still marks the bridges posted in 2026, without tons. Two of the six aren't in the federal copy under their number.
23. Louisiana writes the sign as text. 15-25 means 15 tons for single trucks and 25 for combinations, as DOTD's sign rule [EDSM I.1.1.8](https://dotd.la.gov/media/vpznathx/edsm_i_1_1_8-with-transmittal-letter.pdf) says; 05--- is 5 tons for all. 30-XX and 35-XX are read as no number for combinations; the signs of that rule with 30 or 35 for single trucks have 44 for combinations. Rows that give a limit but call the bridge open only warn (55).
24. Virginia: one number for all, or one for single trucks and one for semis. The limit for 4 and 5 axles is used for 4-axle trucks since 2026-12-31; the ones for 6 and 7 axles and for emergency vehicles aren't. Rows for the road underneath are skipped. 13 bridges whose position and road name both disagree with the federal copy are left out.
25. Nebraska: "30G" is a gross limit for everyone. Otherwise there is one number each for single trucks, semis and trucks with trailers; a combination gets the lower of the last two. The list has no road names, so a position more than 100 m off only warns (20), and 14 bridges more than 500 m off are left out.
26. West Virginia: Gr counts for everyone, H for 2 axles, T3 for 3, and a combination gets the lower of HS and 3S. SU counts for 4 axles since 2026-12-31. Many of its signs are dated before the federal file's.
27. Montana: R12-1 is a gross limit, R12-5 has one for single trucks, semis and trucks with trailers. R12-6 is for single trucks with a number of axles: "4-7" counts for 4 axles, "2-7" for all single trucks, "5-7" and more for none of ours. Signs for emergency vehicles aren't used.
28. North Dakota gives one number. It counts for everyone: 561 of its bridges have the same gross limit in the federal file. Numbers on bridges that are open aren't signs and aren't used.
29. Nebraska, West Virginia, Montana, North Dakota and Delaware: where the federal file has tons for the same bridge, the lower number of each kind counts, unless the state's sign has a later date.
30. Illinois's local list has the same columns as its state list and is read the same way (assumption 8).
31. Vermont's layer was made in 2021. It only warns, and only where the federal list still calls the bridge posted.
32. **Iowa.**
    - **Its own trucks.** Iowa reports its own legal trucks to the federal file: S4 is a straight truck, 3S3A, 3S3B and S4S3 are semis, S5-2 and 3-3 trucks with a full trailer. We used to look only for the usual names (3, 3S2, 3-3), so a semi got the limit for a truck with a full trailer. On 10 of the 60 bridges that was too high, by up to 9 tons. A combination now gets the lowest of them.
    - **County or state method.** The older service has tons by both. The federal value is defined as the number on the sign. Where the two methods differ for semis and the federal file has a number, it is the county's in 110 of 113 cases. So the county's number counts, and the state's only where there is no county number.
    - **Federal file first.** It has later inspections than the older service for 2,302 of 3,664 bridges, and the limit for straight trucks, which the older service often lacks.
    - **One number** and nothing for semis is a limit for everyone. Of the bridges with one number in the older service and a known kind of sign, 81 of 85 are gross limits. If the sign shows truck shapes, it only limits single trucks.
    - **0 tons** isn't a limit: 192 bridges have only zeros, and nearly all of those are closed.
    - **Status codes** (federal manual SNBI, item B.PS.01, March 2022). First letter: P permanent, T temporary bridge, S supported. Second: P posted for weight, D posted but should be lower, M sign missing, R another restriction (speed, lanes), A a sign is recommended but isn't up, O open without a limit. N = new and not open yet, C = closed. "-T" isn't in the manual. All states have it, mostly with the dates of the switch to the new format (June 2022 in Iowa), so it is read as "carried over from the old format", not as a temporary sign.
    - **Used:** PP, PD, PM and C keep the limit. PR, PA and an unclear status only warn. O and N drop it: 45 bridges on our roads have tons in one of the sources but are open without a limit, 8 of them under 40 tons (Fletcher Ave, Ranchero Rd, 326360, 11th St, Little 4 Mile Creek Dr, 235th St, Bridge St over the Turkey River, 188290).
    - **Posted now, no tons in either source:** 91, of which 7 on our roads and 2 on main roads (US 67 over the Mississippi, IA 2 over the Platte River). Their ratings are over 20 metric tons, so by the usual rule they aren't shown as "tons not known".
    - **Positions:** the federal file and the nightly table give one end of a bridge, the older service the middle: on 251 of 260 bridges the two are half the bridge's length apart. The middle is used where there is one (IA 12 in Sioux City moved 680 m).
    - **Shared bridges:** the Bellevue toll bridge (N 370) and the Decatur bridge (IA 175 / N 51) are in Nebraska's list too. They stay one entry with the lower tons and both names. The Plattsmouth toll bridge (3 tons in the older service, no status) isn't in our federal copy, so it isn't in the list.
33. **Signs read by hand** count only where no list has tons. Used as read, since 2026-12-31 with the line for single trucks with 4 or more axles; a combination gets the lower of semi and truck with trailer. If a newer record speaks against the sign (open without a limit, perhaps rebuilt, not on the state's list), it only warns. "No sign seen" changes nothing. Where the sign is lower than the federal file, the sign counts (Boy Scout Rd, Tennessee: 18 instead of 28 tons).
34. **Four axles.** Our vehicles have at most 4 axles, so SU4 is the only one of the longer trucks that counts. Where a list has no number for it, the one for 3 axles counts, as before.
    - The federal file fills in where the state's list has none. If the two have the same number for 3 axles, its SU4 counts. If they differ, it only counts when it is lower than the state's number for 3, and only warns.
    - A bridge that the federal file limits for 3 axles but the state's own list doesn't have stays out. So does an SU4 above 40 tons where nothing else is limited: that is the legal limit anyway.
    - Not from the federal file: Louisiana (its tons don't fit the signs), Virginia (repeats the single limit; VDOT's own list has it), Mississippi (codes mixed up).
35. **Axle limits.**
    - Only for the ordinary trucks (3, 3S2, 3-3) in the federal file, codes A (single) and D (tandem). Never EV, NRL, HL93 or HS20.
    - 10 tons on a single axle and 17 on a tandem are [Texas's legal limits](https://www.txdot.gov/manuals/brg/ins/chapter-6-load-ratings-and-load-postings/section-2-legal-loads-and-load-posting/definition-of-state-legal-loads.html), so such numbers limit nobody and are left out (US 380 A10/D17). Of A10/D14 only the 14 stays.
    - A single limit above the tandem one means codes and tons are out of step (US 377: 10, 17, 34 under G, A, D). No axle limit is read from such a row.
    - TxDOT's code 5 is read as a tandem limit, code 6 as one for a single or tandem axle, because the federal codes for the same bridges say so. The federal file cuts off half tons (21,000 lb is 10); TxDOT's number is used when it is less than a ton higher. When they are further apart, or the federal file has no axle limit, the lower counts and only warns.
    - Checked in Street View: FM 512 "tandem axle 24,000 lbs" (2025-07) and SH 92 "axle or tandem 20,000 lbs, single unit veh 4 axles or more 31,000 lbs" (2024-10) are exactly the numbers in the list. US 180 over the Brazos showed higher numbers in 2025-02, but was posted anew on 2025-12-31; TxDOT's layer agrees with the new ones. On W Lancaster Ave and FM 44 no sign was found in the pictures.
    - Mississippi's codes change their meaning within one bridge, so none are used. MS 25 comes from its sign.
    - With single and tandem limits on a sign, the single one is for axles that stand alone. With a single one only, it is for every axle.
    - Three axles together count as a tandem and one alone. Axles spread far apart count as a tandem too, because Garage doesn't know the distance; the app may then warn or go around although the sign's tandem limit isn't meant.
    - The number of axles is known when more than two were entered for the vehicle, or it is a pickup or car (2), and each trailer has more than one axle, four tires an axle, or a tire size. A big truck or tractor drawn with two axles, or a trailer with the one axle it starts with, may just not have been answered.
    - A weight above what the axles may legally carry (20,000 lb alone, 34,000 a pair) means there are more of them. Then it is never certain.
36. **TxDOT's one gross number is often for one kind of truck only.** Until 2026-12-31 it counted for everyone. Where the federal file knows the same number, its kinds count: US 380 over West Caddo Creek is 29 tons for single trucks and 40 for semis, not 40 for all; SH 92 is 15.5 for 4 axles only. 26 bridges changed. If the federal file knows it only for 5 to 7 axles, no gross limit is used. Where the federal file has no numbers, TxDOT's still counts for everyone.
37. **Washington's axle limits** (17,000 to 21,500 lb for BL, CL-8 and SA) aren't used. WSDOT [says](https://wsdot.wa.gov/about/data/gray-notebook/gnbhome/preservation/bridges/loadrestricted.htm) only posted bridges are signed and other restrictions go out with special permits. No page was found that explains the three letters. Oregon's "20,000 lbs single axle, 34,000 tandem" and "Weight Table" are for permits, or the law, and aren't used either.

**A sign can correct a list (since 2027-01-01).** In `tools/bridge-weight-signs.json`, `instead` puts the tons of a sign in the place of a list's, with the reason. Two bridges have it. US 231, William H. Natcher Bridge: Indiana gives 28 tons there for a truck with a trailer, and the app used that for semis. The sign of October 2026 says 44 for semis and for trucks with a trailer, like Kentucky's record. WV 39/92, Laurel Creek: the sign of May 2025 has 36 tons for a short semi and 40 for a long one, as West Virginia's list does (HS and 3S); the lower one was used for all. To undo one, delete its line.

## Other states with trucks of their own

The same gap in the federal file, found 2026-12-24, **not changed yet**. Counted: posted bridges on collectors and larger roads with a gross or truck limit under names we don't read, and nothing under the usual ones.

| State | Bridges | Names |
|---|---|---|
| Tennessee | 446 | S-NBFSU2 to 6, S-NBFMU3 to 6d |
| Alabama | 258 | S1 to S7 |
| Colorado | 79 | SCOH3, SCOH3-2, SCOH3S2 |
| Montana, Nebraska | 57, 23 | their own lists are used |
| Iowa | 9 | done |
| Mississippi, Washington | 3, 2 | S-HS…, S01 |

Too-high limits like Iowa's: New Jersey names its semi SNJ3S2. On 8 of 92 posted bridges of all sizes it is lower than the 3-3 limit we take (28 instead of 33 tons on one). In Tennessee 46 bridges have a gross limit that we only apply to single trucks. Both need the state's definition of its trucks first.

## Doubts

- Lists have mistakes and signs change. The federal copy is from 2025; read the lists again once a year.
- Many short bridges aren't bridges on the map. Those come out as "probably" instead of being avoided.
- The weight on each axle is an estimate. A badly loaded truck can be over an axle limit without a word.
- Alabama's list may have a column for 4 axles; its heading isn't clear, so it isn't used.
- Only 27 weight signs were compared with real signs, and nothing here ran on a phone.
