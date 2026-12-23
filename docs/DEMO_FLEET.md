# Demo vehicles

Rebuilt 2026-12-23. Fifteen example vehicles for trying Gasket and for testing it. Data: `assets/web/democars.js`. Picker: Settings > Help & troubleshooting >
Demo vehicles (`assets/web/demoui.js`). Tests: `tests/demo-fleet.test.js`, `tests/demo-fleet-ui.test.js`. Router check: `tools/demo-fleet-check.js`.

**They are examples. Nobody should plan a real drive with their size, weight or mileage;** the app says so on each one.

## How they are added and removed

- Four sets, each added or removed with one button: Everyday (3), Towing (3), Semis and box trucks (5), Buses and motorhomes (4). "Remove all demo
  vehicles" is at the bottom. Removing always asks and never touches your own vehicles.
- The setup walkthrough's "Try demo vehicles" still adds four: `demo-prime`, `demo-ram3500`, `demo-tesla`, `demo-mirai`.
- Adding, choosing or removing a demo changes no trip setting and no template. Before, adding them wrote a buffer, detour, price and minimum
  saving into the trip settings, and choosing one wrote its own maximum detour, also while a template was open. The only thing a demo still
  brings to a trip is how full its tank is.
- **Older demos** (0.0.143 to 0.0.673): at the next start, one that nobody edited gets the new data and keeps its place, photos, recalls and trip choices. If
  anything on it was changed, it stays exactly as it is. To get the new version, remove it and add its set again.

## Grades

A: read in the maker's sheet, the EPA's list, a government report, or the tester's own article. B: read on a reseller's or trade page.
C: only a search summary of the page was read, or one owner's log. **I**: illustrative, made up to be plausible. Nothing here is an AI's estimate of a mileage.

## Vehicles

### Everyday

| Vehicle | Figure | Grade | Source |
|---|---|---|---|
| `demo-prime` 2021 Prius Prime LE | 55 / 53 / 54 mpg, 25 mi electric, 25 kWh per 100 mi, 2 h at 240 V | A | EPA 42814 [1] |
| | 11.4 gal | C | Edmunds, TrueCar |
| `demo-tesla` 2021 Model 3 Long Range AWD | 353 mi, 23.96 / 26.52 / 25.11 kWh per 100 mi | A | EPA 43401 [1] |
| | 76 kWh usable and the charging curve | A | [TESLA_PACKS.md](TESLA_PACKS.md) |
| `demo-mirai` 2021 Mirai XLE | 76 / 71 / 74 mi per kg, 402 mi | A | EPA 47543 [1] |
| | 5.6 kg | I | carried over from the old demo; not re-checked |

Their size and weight are left out: the app asks for them only on large or towing vehicles.

### Towing

| Vehicle | Figure | Grade | Source |
|---|---|---|---|
| `demo-ram3500` 2024 Ram 3500, dual rear wheels | 96.5 in wide, 78.9 to 79.3 in tall | A | Ram's 2024 specifications [2]; the PDF's table is jumbled, so which cab is which was inferred |
| | 15 mpg over 750 miles with no trailer; about 8,900 lb empty | A | TFLtruck, 2019 truck, same engine [3] |
| | 8.7 mpg at 70 mph, trailer loaded to 29,000 lb, 50 ft, three axles | A | TFLtruck [4] |
| | that trailer's height (10 ft) and its dual tires; 32 gal; city 12 | I | |
| | fifth wheel: 41 ft 4 in, 14,866 lb empty | A | Grand Design 380FL [5] |
| | fifth wheel: 13 ft 5 in tall, 16,800 lb at most (other listings say 18,000 and 19,000) | C | dealer listings |
| | flatbed: 102 in wide, 34 in deck, 23,900 lb at most | A | Big Tex 22GN [6] |
| | flatbed load: 18,000 lb in all, 6 ft high | I | |
| `demo-silverado` 2024 Silverado 1500 2WD, 3.0 diesel | 23 / 29 / 26 mpg | A | EPA 46815 [1] |
| | 14.3 mpg at the pump, 24 ft enclosed trailer, 4,000 lb, 115 highway miles | A | TFLtruck [7] |
| | 75.5 in tall; 24 gal | C | automobile-catalog.com and a spec listing, other engines |
| | 5,000 lb empty; trailer 9 ft 6 in tall | I | |
| `demo-tundra` 2022 Tundra 4WD | 17 / 23 / 19 mpg | A | EPA 44900 [1] |
| | 11.6 mpg at the pump, 24 ft camper, 6,395 lb, 50 hilly miles | A | Pickup Truck Talk [8] |
| | camper 11 ft 2 in tall | C | a similar one, Grand Design 2600RB; the tested camper's height isn't given |
| | 32.2 gal, 78 in tall, 5,600 lb empty | I | |

Two things to know about the towing figures:

- **The 14.3 mpg truck was a GMC Sierra 1500 AT4X, a lifted 4WD, not a 2WD Silverado.** Same engine. A 2WD should do a little better. The article doesn't give a speed;
  70 mph is what TFLtruck names for its usual loop in [4]. One of the two trailers weighed 4,000 lb and the other 4,400, and it doesn't say which this truck pulled.
- The Tundra's speed, 55 mph, is what the article gives for the diesel truck and the hybrid on the climbs. It says speeds were kept the same for all four.

Not used: Cars.com's F-250 test (no F-250 in the fleet) and Freightliner's 10.67 mpg. That one was at 60 mph on a closed track [9]; the same truck did 9.31 mpg on the road.

### Semis and box trucks

| Vehicle | Figure | Grade | Source |
|---|---|---|---|
| `demo-semi`, `demo-daycab`, `demo-tanker`: Freightliner Cascadia | 7.9 mpg at 65 mph near 73,200 lb; 9.5 at 34,300 lb. Flat road, trucks of 2006 to 2008 | A | Oak Ridge National Laboratory, Table 7 (source 2 in [MILEAGE_VARIABLES.md](MILEAGE_VARIABLES.md)) |
| | DEF tank 23 or 13 gal | B | Freightliner bulletin naming 6, 13 and 23 gal tanks [10] |
| | DEF use 3% of diesel | A | [DEF.md](DEF.md), 2 to 3% |
| | 240 gal of diesel | C | dealer listing. 120 for the day cabs: I |
| | tractor heights (13 ft sleeper, 10 ft day cab), empty weights, city 6 mpg | I | Freightliner doesn't publish them for these cabs |
| 53 ft van | 13 ft 6 in tall, 102 in wide | C | Wabash |
| | about 14,000 lb empty | C | Great Dane, trade review |
| 48 ft flatbed | 48 ft, 102 in wide, deck 59⅝ in | A | Utility [11] |
| | 10,420 lb empty | C | Fontaine listing |
| 9,500 gal tank | 45 ft, 9,500 gal | A | MAC LTT DOT-406 [12] |
| | 10 ft 6 in tall, 8 ft wide | I | |
| `demo-npr` 2023 Isuzu NPR-HD | 14,500 lb at most, 38.6 gal, 225/70R19.5, chassis up to 267.5 in | A | Isuzu [13] |
| | 7 to 12 mpg | C | an Isuzu manager's statement; one owner's log says 8.3 |
| | 11 ft tall with its box; 21 ft long | I | the cab is 90.9 in |
| `demo-f650` 2024 Ford F-650 with a 26 ft box | 12 ft tall, 25,999 lb at most, 13,140 lb empty, 60 gal, 8 to 10 mpg | A | U-Haul's 26 ft truck [14]. U-Haul calls the mpg an estimate for ideal driving, and doesn't name the make |
| | 35 ft long, tires | I | |

The tires page has no way to enter ten wheels on a tractor, so semis have one answer for all tires.

### Buses and motorhomes

| Vehicle | Figure | Grade | Source |
|---|---|---|---|
| `demo-coach` 2021 MCI J4500 | 45 ft 6 in, 102 in, 11 ft 9 in, 54,000 lb at most | B | Wikipedia; MCI's electric version is nearly the same (45.58 ft, 140.75 in) |
| | 183 gal | C | a 2017 MCI advertisement |
| | 15 gal DEF | C | MCI's D series, not this one |
| | 6.4 mpg, average U.S. motorcoach in 2017 | C | American Bus Association census. Its 2015 edition says 4.0 |
| `demo-artic` 2004 New Flyer D60LF | 60.7 ft, 102 in, 11 ft, 43,500 lb empty, 66,790 lb at most, 125 gal | A | NREL report on ten of them, Table 2 [15] |
| | 2.55 mpg in service; 2.9 to 3.0 on NREL's copy of the route | A | same, Figure 18 and Table 17 |
| `demo-classa` 2022 Winnebago Vista 31B | 31 ft 2 in, 12 ft 5 in, 101.5 in, 80 gal, 18,000 lb at most, 23,000 with a towed car, propane | A | Winnebago [16] |
| | 7.4 mpg | C | one owner's log, 2019 motorhome on Ford's F-53 |
| | the towed car | I | |
| `demo-classc` 2022 Thor Four Winds 28Z | 11 ft, 30 ft, 14,500 lb at most, 55 gal, 40 lb of propane | C | RVGuide, Camping World |
| | 8 mpg | C | logs of ten 2004 Ford E-450s, 142,000 miles, average 7.99 |

City mileage of every commercial vehicle except `demo-artic` is **I**: no source gives one, and the app requires it.

### Left empty on purpose

- DEF use and tank of the two diesel pickups: no maker publishes a pickup's DEF use. The app shows what it needs.
- Mileage of the fifth wheel, both flatbeds behind other trucks, and the class A with its car: Gasket estimates these, so estimating gets tested too.
- VINs: never in a demo.
- Tread, tire dates, the mileage log and climate settings are made up on all of them. The four original demos keep their deliberate tire problems.

## Test matrix

Expected results are for the demo as added. **Checked** says what ran on 2026-12-23: *router* = `tools/demo-fleet-check.js` on the public Valhalla test server;
*app* = automated test or the same calculation outside the app; *no* = nobody has run it. The router trips and their expected results are in
`tests/fixtures/demo-trips.json`. **The owner's Umbrel (Truck Routes 0.1.2), same day, read-only from a PC: every trip in that file came back as expected except the CA 175 gap**, with the CA 152 and Albuquerque limits a plain Valhalla misses. Rows without a router trip weren't run there. Nothing here has run on a phone.

| Capability | Demo and trip | Right result | Checked |
|---|---|---|---|
| Nothing in the way | `demo-semi`, `demo-tanker`, Little Rock to Memphis | I-40, about 138 mi | router |
| Parkway closed to trucks | `demo-semi`, `demo-npr`, `demo-classc`, Fort Lee NJ to Nanuet NY | I-87, 25.5 mi. A car takes the Palisades, 20.7 mi | router |
| Low bridge (12 ft 4 in) | Durham NC, W Main St to S Gregson St | `demo-semi` goes around. `demo-daycab`, `demo-npr` and `demo-f650` go under | router |
| Bridge only the federal list knows is low (13 ft 6 in) | `demo-semi`, Ardmore Trail under Mayflower Road, South Bend IN | A low bridge warning, so the app looks for a way around. None for `demo-daycab` | router, plus Gasket's list; the way around: no |
| Bridge exactly as high as needed (13 ft 9 in) | `demo-semi`, west to south side of South Bend IN, US 20/31 | No warning: 13 ft 6 in and the 3 in margin just fit | router, plus Gasket's list |
| Truck ban | `demo-semi`, Robbinsville NC to Maryville TN | Cherohala Skyway, 92 mi. A car takes US 129, 57 mi | router |
| Length limit (45 ft) | CA 152 over Hecker Pass, Watsonville to Gilroy | `demo-semi`, `demo-coach`, `demo-artic` go around. `demo-npr`, `demo-classc` drive it | router, and it misses this limit as expected. Only the Umbrel's map has it |
| Length limit OpenStreetMap lacks (39 ft) | `demo-semi`, CA 175, Hopland to Lakeport | Should go around. `demo-npr` may drive it | **Known gap, fails everywhere**: the router sends the semi over it. T1 in TODO.md |
| Weight limit for trucks | Albuquerque NM, Paseo del Norte | `demo-semi`, `demo-npr` leave Paseo del Norte (NM 423) at Coors Boulevard, before the limit, and cross the river on Alameda | same |
| Hazardous load | Silverthorne to Georgetown CO | `demo-tanker` takes US 6 over Loveland Pass, 33 mi. `demo-semi` takes I-70's tunnel, 23.5 mi | router |
| Propane | `demo-classc`, Baltimore MD through the Fort McHenry tunnel | Only a "Watch for" line about propane: Gasket doesn't route around it | no |
| Railroad bridges | `demo-semi`, any trip through an old downtown | Listed or unknown heights shown; never "clear" | no |
| Bus mode | `demo-coach`, `demo-artic`, Little Rock to Memphis | A bus route, kept | router |
| Bus mode's fallback | `demo-coach`, Fort Lee to Nanuet | Replaced by the truck route, 25.5 mi | router |
| Truck ban by hours | `demo-npr`, Glen Cove Road NY, 11 PM and noon | Avoided at 11 PM only ([TRUCK_ROUTES_AND_WIND.md](TRUCK_ROUTES_AND_WIND.md)) | no |
| No legal way | `demo-semi`, Mackinaw City to Mackinac Island MI | No route offered. The router stops 2.7 miles short | router; the app's message: no |
| Tolls | `demo-semi`, Harrisburg to Pittsburgh PA | I-76, with a toll | router |
| Nine stops per Google Maps link | `demo-semi`, Little Rock to Denver, 980 mi | Several links, none over nine stops | no |
| Weigh stations as rest stops | `demo-semi`, any interstate | Listed. Not for `demo-coach` | no |
| Towing range | each towing demo | Measured mileage comes back as entered; the fifth wheel, saved flatbeds and class A are estimated | app |
| Hills | `demo-ram3500`, Denver to Silverthorne CO | More fuel going up; a stop sooner than on flat road | no |
| Wind and drag | `demo-tundra`, Amarillo TX to Colorado Springs CO | Range changes with a headwind | no |
| DEF refill | `demo-daycab`, starts at 20% of 13 gal | A refill on a trip of about 330 miles or more | no |
| DEF not filled in, or not used | `demo-silverado`; `demo-artic` | Asks for it; no DEF at all (2004) | app |
| Charging, hydrogen, plug-in | `demo-tesla`, `demo-mirai`, `demo-prime` | As before | app |

`demo-artic` is let onto US 129 through the Smokies in bus mode, because OpenStreetMap bans only trucks there. The posted limit is about truck length. A real 60 ft bus shouldn't use it.

### Running the router check

```
node tools/demo-fleet-check.js https://valhalla1.openstreetmap.de
TOKEN=... node tools/demo-fleet-check.js <companion address>
```

It prints `gap` for the length and weight trips a plain Valhalla is known to miss and for CA 175 everywhere, `DIFF` for anything else that isn't as expected, and never prints the address or the token. The public server is for testing only: one question a second.

## Sources

1. EPA vehicle list saved Nov 29, 2026 (fueleconomy.gov was down): vehicles.csv
2. https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2024_RAM_2500_3500_HD_SP.pdf
3. https://tfltruck.com/?p=55550
4. https://tfltruck.com/2019/04/2019-ram-3500-hd-and-a-50-foot-trailer-loaded-to-29000-lbs-on-our-highway-mpg-test-video/
5. https://pdf.granddesignrv.com/SpecSheet/Solitude/Solitude-SpecSheet-380FL.pdf (its text gives the length; the weight is from a search summary of the same sheet)
6. https://bigtextrailers.com/wp-content/uploads/2025/02/22GN.25GN.pdf
7. https://tfltruck.com/2024/11/video-small-vs-big-diesel-truck-which-tows-better-costs-less-on-the-denver-100-mpg-loop/
8. https://pickuptrucktalk.com/2026/02/which-full-size-truck-engine-tows-camper-the-best-diesel-hybrid-v8-turbocharged-v6/
9. https://www.truckinginfo.com/152015/freightliner-trucks-unveils-the-cascadia-evolution?page=2
10. https://static.nhtsa.gov/odi/tsbs/2014/SB-10046782-4930.pdf (read as a search summary)
11. https://utilitytrailer.com/flatbeds/specifications
12. https://ns1.utilityne.com/images/pdf/ltt406.pdf
13. https://isuzucv.com/pdfs/npr-hd_gas_specs.pdf
14. https://www.uhaul.com/Trucks/26ft-Moving-Truck/FN
15. https://www.afdc.energy.gov/pdfs/39742.pdf
16. https://www.winnebago.com/models/product/motorhomes/class-a/2022-vista/31b
