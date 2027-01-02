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
- **Older demos** (0.0.143 to 0.0.693): at the next start, one that nobody edited gets the new data and keeps its place, photos, recalls and trip choices. If
  anything on it was changed, it stays exactly as it is. To get the new version, remove it and add its set again.
- A demo changed into another vehicle (another make or model) loses its example answers: heat pump, adapters, driving hours, electric range.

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
| | its own mileage, 71.3 city and 60.9 highway | I | the averages of its made-up log |

Also filled in on these three: the Prius Prime's electric range today, 23 miles (I: 25 when new); the Model 3's heat pump and heated steering wheel
(C: Electrek on the 2021 update, which doesn't name the trim [35]), its J1772 adapter (C: Tesla's shop says one came with every car [36]) and warming the battery
before fast charging (I: the car does that when its own navigation leads to the charger). Mileage logs on all three are made up (I): five, three and four entries.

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
- A spare's size and make: the app has no box for them.
- Tread, tire dates, the mileage log and climate settings are made up on all of them. The four original demos keep their deliberate tire problems.

## Which demo shows what

Every box and choice in the Garage, and everything elsewhere that depends on the vehicle, gone through on 2026-12-29. **None** = no demo shows it; the reason or what it
would take is in the last column. Trips themselves are in the test matrix further down.

### Kind of vehicle and engine

| Feature | Demo | Note |
|---|---|---|
| EPA-rated car or pickup | prime, tesla, mirai, silverado, tundra |  |
| Custom, no EPA rating | ram3500 |  |
| Commercial: semi, straight truck, bus, motorhome | the trucks and buses sets |  |
| Commercial: heavy-duty pickup or van | **None** | the Ram is entered as an ordinary custom pickup. New demo 4 below |
| Gas; diesel | tundra, npr, f650, classa, classc; silverado, ram3500, semis, coach, artic |  |
| Plug-in hybrid; EV with a known battery pack; hydrogen | prime; tesla; mirai |  |
| Hybrid that doesn’t plug in | **None** | new demo 1 |
| EV with an efficiency curve only, or no curves; a typed charging curve; CCS port; commercial electric | **None** | new demo 3 (the first four). An electric bus or truck: not worth one yet |
| Midgrade or premium gas; E85, natural gas | **None** | premium: new demo 2. E85 and natural gas aren’t in the fuel choices of a trip |
| Name of your own | semi, daycab, tanker | the others go by year, make and model |
| VIN, VIN scan, open-recall check by VIN | **None** | on purpose: no demo has a VIN |
| Recalls on record | every one whose name NHTSA knows | looked up on the phone, nothing stored in the demo |
| Engine, air intake, transmission and its gears, drive | all; gears on every ordinary automatic except coach and artic | their gears weren’t found |
| Air intake: none, turbo, twin turbo | prime; the diesels; tundra | supercharger: **None** |
| Transmission: automatic, automated manual, hybrid, single speed | silverado; semis; prime; tesla | manual, dual-clutch, CVT: **None**, new demo 2 (manual) |
| Drive: front, rear, all-wheel, part-time 4WD | prime; mirai; tesla; tundra | all-wheel when needed: **None**, new demo 1 |
| Features list | all; most on prime and tundra | cylinder shut-off: **None**, new demo 1 |
| “Worth turning off” advice | tundra (engine stops at red lights) | left unanswered, so the question shows |
| Weather-risk profile | found by itself: tall for trucks, buses, motorhomes | low-riding: **None**, new demo 2 |
| Picture: photo; drawing; color | thirteen; classa, classc; all | Fuel API colors need your key |
| Order, compare vehicles | any two |  |

### Mileage, fuel and charging

| Feature | Demo | Note |
|---|---|---|
| EPA mileage; your own city and highway | prime, tesla, silverado, tundra; mirai and all without a rating |  |
| Mileage log: city, highway, mixed, with and without speeds | prime, tesla, mirai | not on the towing and commercial demos: theirs are measured figures, and a made-up log would argue with them |
| Best cruising speed, tuned by the log | prime, mirai | tesla’s isn’t tuned by a log (EVs never are) |
| Tank size, looked up or typed | all | Brave’s answer is only asked for vehicles without one |
| Usable battery and curve from the pack; heat pump; warming the battery first | tesla |  |
| Fast-charging adapter; slow-charging (J1772) adapter | tesla | the second one’s switch is in Route |
| Slow-charging power of the car (kW) | **None** | the app reads it but has no box for it |
| Electric range of an older plug-in battery | prime | usable kWh is left blank: Toyota gives only the full 8.8 kWh [37] |
| Destination charging, networks, prices | tesla, on a trip |  |
| Fuel in the tank at the start | low (1/16) on prime, ram3500, mirai; half on the rest; 80% on tesla |  |
| DEF: % of diesel; miles per gallon; not filled in; none | semis; coach; silverado and ram3500; artic | low at the start: daycab |

### Towing, size, trucks

| Feature | Demo | Note |
|---|---|---|
| Trailer shapes: camper, fifth wheel, cargo, flatbed, open, tank, van | tundra, ram3500, silverado, semi, classa, tanker | boat: **None** |
| Several saved trailers | ram3500 (3), semi (2) |  |
| Two trailers at once | **None** | doubles or a boat behind a camper: rare, no demo suggested |
| Towing mileage measured at one weight and speed; estimated | silverado, tundra, ram3500, semis; fifth wheel, saved flatbeds, classa |  |
| City mileage while towing | **None** | no source gives one |
| Height, length, weight, width; hazardous load; propane | all large and towing; tanker; tundra, fifth wheel, classa, classc |  |
| Weigh stations as rest stops | semis, npr, f650 |  |
| Truck routes, bus routes, low bridges, weights, bans, tolls by size | see the test matrix |  |
| Driving hours: US freight; none; still to choose | semis, npr; f650 (a household move), tundra (a family’s camper), buses; ram3500 with a trailer | FMCSA: trucks of 10,001 lb and up used in business between states [38]. Who uses each demo is made up |
| Your own margin and pre-trip check minutes | **None** | those are the driver’s habits, not the vehicle’s |

### Tires, spares, climate, hazards

| Feature | Demo | Note |
|---|---|---|
| Same set by miles; by depth; every tire by itself | mirai, silverado; tundra; prime, tesla, ram3500 and all commercial |  |
| Different front and rear sizes | **None** | new demo 2 |
| Dual rear wheels; two and three axles | ram3500, npr, f650, classa, classc; semis, coach, artic |  |
| Tire kinds: touring, highway, trailer, commercial steer, drive, all-position, trailer | cars; pickups; trailers; trucks and buses | all-terrain, winter, summer, run-flat: **None**, new demos 1 and 2. An all-terrain for the Tundra was looked for: no maker’s tread depth and grades found together |
| Worn, old, mismatched, never rotated, past warranty | see Problems on purpose |  |
| Spare: full-size, compact, repair kit, none | eleven vehicles; mirai, the car classa tows; prime; tesla, artic | run-flats instead: **None**, new demo 2 |
| Spare’s place: inside; under | mirai, coach, classc; the trucks and pickups | outside at the back: **None**, new demo 1 |
| Spare that fits some axles only; more than one spare | daycab; horse trailer |  |
| Trailer spare | every trailer | its size, make, place and date: no box in the app |
| Air pressure ticks (tires, spare) | not ticked | ticking them would claim a check nobody made |
| Climate presets by season and weather, one of your own | all |  |
| Automatic, two zones, rear controls, heated seats and wheel, rear defroster, no cabin filter | prime; tundra; ram3500; prime; tesla; silverado; semis | cooled seats, sunroof: **None**, new demo 1. The Mirai XLE and Model 3 had them by mistake, see Fixed |
| A/C broken; never fitted | tundra, npr, classc; artic |  |
| Worn tires in rain, tall in wind, no A/C in heat | prime, daycab; the tall ones; tundra |  |

### Trip choices kept with a vehicle

| Feature | Demo | Note |
|---|---|---|
| Save money or time, automatic planning, tolls, detour, saved route choices | **None** | on purpose: a demo doesn’t set trip choices |
| Maintenance, odometer, oil changes | **None** | the app has no such feature |

### Fixed on the way

- The Prius Prime's one log entry was marked `hwy`; the app says `highway`, so it never counted in the averages.
- Not on these versions, by Toyota's 2021 brochures: a heated steering wheel on the Prius Prime LE (Limited only) [37], cooled seats on the Mirai XLE (heated only) [39].
  The brochure mentions no second climate zone for the Prius Prime either. The Model 3's glass roof doesn't open (I, from memory), so it isn't a sunroof. The two motorhomes had automatic two-zone climate and a rear window defroster; they now have plain fan controls (I).
- The Tundra's engine has two turbos [40].

Gears: Ram 6 [2], NPR-HD 6 [13], F-650 6 [41], Vista 6 [16], Tundra 10 [40], Cascadia 12 (Freightliner lists 12-speed automated transmissions; which one is assumed). Silverado 10 and the E-450
under the class C 6 are from memory (I). The Tundra brochure lists the stop-start system; which engines have it is hard to read there (C).

### Suggested new demos

Not built. Each closes several gaps at once:

1. **An ordinary family SUV, gas or hybrid.** The fleet has no ordinary car at all. All-wheel drive when needed, a sunroof, cooled seats, a spare on the back or under the floor, winter or all-terrain tires, and
   cylinder shut-off if it's a gas V6.
2. **A low sports car.** Premium gas, manual, summer or run-flat tires, different sizes front and rear, low-riding.
3. **An EV that isn't a Tesla.** CCS port with an adapter for Superchargers, no known pack, a typed charging curve.
4. **A delivery van or one-ton work truck** (commercial heavy-duty pickup or van), last: it adds only that one kind.

### Suggested new boxes

- A trailer spare's size, make, place and date, and a vehicle spare's size and make.
- An EV's slow-charging power (kW): charging at a destination already uses it, at 7.2 kW for everyone.

## Tires

Every box on every tire page is filled in: each wheel of the vehicle, of every trailer (hooked up or saved), and the spare. The
tire models are real ones sold in that exact size. **How worn they are, their miles and their dates are made up (I).**

| Tire | On | Tread when new | Wear grades, mileage warranty | Grade | Source |
|---|---|---|---|---|---|
| Bridgestone Turanza QuietTrack 195/65R15, 235/45R18, 225/65R17 | Prius Prime; the Model 3's odd tire; the towed car | 10, 9, 9 | 800 A A, 80,000 mi | C | tiresize.com |
| Michelin Primacy MXM4 235/45R18 98W | Model 3 | 8 | 500 A A, 45,000 mi | C | tiresize.com, T Sportline |
| Michelin Primacy Tour A/S 235/55R19 105W | Mirai | 9 | 540 A A, 45,000 mi | C | tiresize.com |
| Michelin Defender LTX M/S2 275/60R20 116H | Silverado | 11 | 820 B A, 70,000 mi | C | tiresize.com, Discount Tire |
| General Grabber HTS60 265/70R18 116T | Tundra | 12 | 680 A B, 65,000 mi | C | tiresize.com |
| General Grabber HTS60 LT235/80R17 | Ram | 14 | not graded, 50,000 mi | C | tiresize.com |
| Firestone Transforce HT2 LT235/80R17, LT225/75R16 | the Ram's odd inner dual; class C | 15, 14 | not graded, none | A for no grades and no warranty (Firestone), C for depth | [17], tiresize.com |
| Goodyear Endurance ST225/75R15, ST235/80R16 | enclosed trailer, camper; horse trailer, flatbed | 8 | none | A | Goodyear [18] |
| Goodyear G114 LHT 215/75R17.5 | fifth wheel | 16 | none | C | Discount Tire, Simple Tire |
| Bridgestone R213 Ecopia 295/75R22.5 | semis, front | 18 | none | A | Bridgestone data book 2022 [19] |
| Bridgestone M713 Ecopia, M760 Ecopia 295/75R22.5 | semis, drive axles; the tanker's odd one | 24, 27 | none | A | [19] |
| Bridgestone R123 Ecopia 295/75R22.5, 255/70R22.5, 11R24.5 | van, flatbeds, tank | 11 | none | A | [19] |
| Bridgestone M704 225/70R19.5 | NPR-HD | 20 | none | A | [19] |
| Bridgestone R250 ED 255/70R22.5 | F-650 | 18 | none | A | [19] |
| Michelin X Line Energy Z Coach 315/80R22.5 | coach | 17 | none | A | Michelin [20] |
| Michelin X InCity Z, X InCity Grip D 305/70R22.5 | articulated bus: front; both rear axles | 22, 24 | none | A | Michelin [21]. The first one's data sheet has a jumbled table: 22 is read next to this size's load and diameter |
| Michelin XRV 235/80R22.5 | class A | 16 | none | A | Michelin [22] |

- Goodyear Marathon (the Endurance's predecessor) is on the two old trailer tires; its 8/32 in is assumed (I).
- The Ram's Transforce has no mileage warranty, so its wear estimate uses the truck's 50,000 miles.
- The Mirai's tires are dated 2016 on purpose, to get the ten-year warning. No 2021 Mirai left the factory like that.
- Which axles have duals: semis both rear axles, coach drive axle only (its tag axle has two tires), articulated bus both rear axles
  (ten tires; not found in a source, I).

Problems on purpose:

| Demo | Problem |
|---|---|
| `demo-prime` | new fronts, worn and aging rears |
| `demo-ram3500` | unrotated fronts past their warranty, a different inner dual, a 12-year-old tire, ten-year-old tires on one trailer axle |
| `demo-tesla` | tread too far apart for all-wheel drive, one different tire |
| `demo-mirai` | never rotated, ten years old, an aging spare |
| `demo-daycab` | second drive axle worn to 3 and 4/32 in |
| `demo-tanker` | one inner dual of another model, 8/32 in deeper than its partner |
| `demo-tundra` | one camper tire over ten years old |

The other eight are in good shape, to compare with.

## Spares

Kind, place and date are filled in for each vehicle's own spare; a trailer's spare has only a kind and which axle it fits. The app has no box for a spare's size or make.
Dates are made up (I). "Assumed" = no source says this vehicle has one; where practice varies it got one.

| Demo | Spare | Grade | Why |
|---|---|---|---|
| `demo-prime` | repair kit | | on purpose |
| `demo-tesla` | none | | on purpose |
| `demo-mirai` | compact, inside | | as before |
| `demo-ram3500`, `demo-silverado`, `demo-tundra` | full-size, under the bed | | as before |
| 50 ft horse trailer | full-size, and one more | A for one: Featherlite lists a matching spare and carrier as standard on its 9600 and 9808 [23]. I for the second | |
| fifth wheel | full-size | C | RVGuide: spare standard, mounted outside, 2024 Solitude 380FL [24] |
| 30 ft flatbed | full-size | A | Big Tex 22GN: spare and mount on the neck, standard [6] |
| 24 ft enclosed trailer | full-size | I | an option from most builders; one builder's 8.5 × 24 has a spare compartment as listed |
| 24 ft camper | full-size | C | RVGuide: standard, mounted outside, on the similar Imagine 2600RB [25] |
| `demo-semi` | full-size, on the frame behind the cab ("under") | I | practice varies: some owner-operators carry one, fleets mostly call for help. Carriers for tractors and for under trailers are sold [26] |
| 53 ft van, both 48 ft flatbeds, gasoline tank | full-size | I | the same; the tank maker's sheet doesn't mention one |
| `demo-daycab` | full-size, on the frame ("under"), a drive tire for the rear axles only | owner | **the owner decided it has one** (2026-12-29). Place, date and "rear axles only" are I |
| `demo-tanker` | full-size, on the frame ("under") | owner | **the owner decided it has one** (2026-12-29). Place and date are I |
| `demo-npr` | full-size, under the frame | I | not standard: a Washington state contract lists the 2024 NPR-HD's spare as N/A [27] |
| `demo-f650` | full-size, under the frame | owner | **the owner decided it has one** (2026-12-29). Place and date are I. U-Haul, whose truck it is, offers roadside help [28] and doesn't say whether there's a spare |
| `demo-coach` | full-size, in the nose ("inside") | C | MCI's J-Series brochure lists a spare tire compartment roller as standard [29]; that a tire is in it is assumed |
| `demo-artic` | none | A for low-floor city buses in general | bid papers: Gillig, "our Low Floor coach design does not allow the Agency to carry a spare tire", and the agency dropped the wish [31]; New Flyer, this bus's maker, "no room for a spare wheel/tire in the bus", it ships loose [32]; Tuscaloosa's bid, "No spare tire/wheel required" [33]. Washington's contract that includes 60 ft articulated buses doesn't mention one [34]. These are bids of 2016 to 2020, and none is about a 60 ft bus by name; nothing found names the 2004 D60LF. A crew brings the tire (TransLink, Vancouver) [30] |
| `demo-classa` | full-size, under the rear | I | not in Winnebago's data; Vista owners add one, one of them on an underbody rack |
| car it tows | compact | I | |
| `demo-classc` | full-size, inside | I | owners report both: some have a well for it in the rear storage, a 2020 Four Winds came without |

## Size of each vehicle, for its drawing

The big vehicles use the lengths and widths in the tables above. The six others have theirs in `SIZES` in `democars.js`, used only to draw them
([TIRE_ESTIMATES.md](TIRE_ESTIMATES.md)). Length × width, wheelbase, inches: Prius Prime 182.9 × 69.3, 106.3; Model 3 184.8 × 72.8, 113.2; Mirai 195.8 × 74.2, 114.9;
Silverado 231.9 × 81.2, 147.4; Tundra 233.6 × 80.2, 145.7 (iseecars.com, KBB and TrueCar, C); Ram 260.8 × 96.5, 169 (Ram [2], A; its table is jumbled). The Model 3's width is from
memory of Tesla's sheet, not found again (I). Bumper to front axle is I on all six. Trailer axles are placed where that kind usually has them (I), 49 in apart on the tank (A [12]).

## Air conditioning

Broken: `demo-tundra`, `demo-npr`, `demo-classc`. Never fitted: `demo-artic` (I: plausible for a Seattle bus of 2004, not looked up).
Working on every other demo. So the Towing, Semis and box trucks, and Buses and motorhomes sets have both; in Everyday, all work.

## Photos

Thirteen demos show a photo from Wikimedia Commons that was looked at by hand: right model and generation, no readable plate, a
license that allows it, credited under the picture. The phone fetches it like any other car's photo. A photo you chose wins, then a Fuel
API color you picked, then this one. The list is `PHOTOS` in `assets/web/democars.js`.

| Demo | What the photo is |
|---|---|
| `demo-prime`, `demo-tundra` | the same year and trim |
| `demo-tesla`, `demo-mirai` | the same year |
| `demo-silverado` | an LT photographed in 2024, with the grille used since 2022 |
| `demo-ram3500` | a 2022 Tradesman with dual rear wheels, same look |
| `demo-npr` | a 2024 NPR-HD gas box truck |
| `demo-f650` | U-Haul's 26 ft truck, the one its figures come from |
| `demo-semi`, `demo-daycab`, `demo-tanker` | sleeper with a 53 ft van, day cab, day cab with a fuel tank. Year not given; this generation's cab |
| `demo-coach` | a J4500 photographed in 2021 |
| `demo-artic` | a Seattle D60LF (Sound Transit, run by King County Metro) |

**No honest match:** `demo-classa` (Winnebago Vista) and `demo-classc` (Thor Four Winds; Commons only has a 1994 one). They keep the drawing.

What the lookups answered on December 23, 2026: NHTSA has a photo for the Prius Prime, Model 3, Mirai and Tundra; for the
Silverado only under "Silverado 1500", which isn't the EPA's name for it; for none of the rest. Commons search answered "too busy"
to about half the requests. Gasket took that for "no photo" and waited a day; now it asks again after 15 minutes.

For real vehicles, two things changed in how Commons photos are matched. "22 Ram 3500" is read as model year 2022. A big truck,
bus or motorhome no longer needs "dually" in the caption. Only the Freightliner Cascadia also accepts any year of its generation, 2018
to 2025 (CCJ calls the previous update the 2018 one, and the next went into production in mid-2025). Cars are matched as strictly as before.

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
| Bridge with low framing the truck drives across | `demo-semi`, US 250 in Philippi WV (10 ft 5 in) and Michigan Street in Sturgeon Bay WI (11 ft 6 in) | A low bridge warning, so the app looks for a way around | router, plus Gasket's list; ways around of 1.8 and 1.0 mi found on the public server |
| The same, edges too low but a lane high enough | `demo-semi`, Edmund Pettus Bridge, Selma AL | Goes around if that adds under 10 miles or 5%, else a red "probably" warning | router, plus Gasket's list |
| Bridge exactly as high as needed (13 ft 9 in) | `demo-semi`, west to south side of South Bend IN, US 20/31 | No warning: 13 ft 6 in and the 3 in margin just fit | router, plus Gasket's list |
| Weight limit only a state's list knows (35 tons for tractor-trailers, 24 for single trucks) | US 45/52 over Forked Creek, west of Peotone IL | `demo-semi` goes around, 6.4 mi instead of 1.7. `demo-f650` drives over it | router, plus Gasket's list; the way around on the public server |
| The same from the lists of Georgia, Arkansas, New York, North Carolina and Oregon | `demo-semi`: GA 208 over Little Patsiliga Creek (30 tons), AR 74 over the Kings River (31), County Road 64 over Singsing Creek NY (20), US 74 Business in Cleveland County NC (17), the Hood River Bridge OR (32) | Over the limit, so the app looks for a way around | router, plus Gasket's list; the ways around: no |
| Exactly at a weight limit (40 tons) | KY 100 over Sulphur Fork Creek, east of Franklin KY | `demo-semi` drives over it. `demo-artic` goes around: 27 tons for single vehicles, and it weighs 30 | same |
| Weight limit from a list that only warns (25 tons) | `demo-coach`, US 160 over the Verdigris River, Independence KS | No detour; a red "probably too heavy" warning and a question at the link | router, plus Gasket's list; the pages: no |
| Posted, tons not known | `demo-semi`, US 176 over Padgetts Creek, SC | One "Watch for" line, no detour | same |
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
17. https://www.firestonecompleteautocare.com/tires/brands/firestone/transforceht2/2766
18. https://usvonpa1prdsharedasa02.blob.core.windows.net/goodyear/endurance.pdf
19. Bridgestone 2022 Truck Tire Data Book: https://www.usautoforce.com/wp-content/uploads/2023/03/Truck-Tire-Data-Book.pdf
20. https://business.michelinman.com/tires/michelin-x-line-energy-z-coach
21. https://business.michelinman.com/tires/michelin-x-incity-z-sl and https://business.michelinman.com/tires/michelin-x-incity-grip-d
22. https://business.michelinman.com/tires/michelin-xrv
23. https://fthr.com/product/horse-trailers/gooseneck/model-9600 and https://www.fthr.com/product/horse-trailers/living-quarters/model-9808/ (search summary)
24. https://www.rvguide.com/specs/grand-design/fifth-wheel/2024/solitude/380fl.html
25. https://www.rvguide.com/specs/grand-design/travel-trailer/2024/imagine/2600rb.html
26. https://www.truckingtruth.com/truckers-forum/Topic-8597/Page-1/spare-tire-carrier and https://raneystruckparts.com/spare-tire-carriers (search summaries)
27. https://apps.des.wa.gov/cars/VehicleSpecifications.aspx?id=2313 (search summary)
28. https://www.uhaul.com/Tips/about-u-haul-roadside-assistance-20869/ (search summary)
29. https://www.mcicoach.com/site-content/uploads/2023/07/MCI-Jseries_Brochure.pdf
30. https://buzzer.translink.ca/2015/06/you-keep-us-moving-burney/ (search summary)
31. https://partnc.org/DocumentCenter/View/1267/Approved-Equal-Response-03092020---Gillig-AE-FORM---TECH-02282020?bidId= (Piedmont Triad region, North Carolina, 2020)
32. https://www.btd.org/wp-content/uploads/2019/11/Heavy-Duty-Bus-Addendum-4-RFP-HDBUS2019.pdf (Brazos Transit District, Texas, 2019)
33. http://www.tuscaloosatransit.com/template/Docs/LowFloorTransitBusRFP2016.pdf
34. https://apps.des.wa.gov/contracting/09214s.doc
35. https://electrek.co/2021/01/03/tesla-updates-model-3-new-design-accent-heated-steering-wheel/
36. https://shop.tesla.com/product/sae-j1772-charging-adapter (search summary)
37. https://www.toyota.com/content/dam/toyota/brochures/pdf/2021/priusprime_ebrochure.pdf
38. https://www.fmcsa.dot.gov/sites/fmcsa.dot.gov/files/2022-04/FMCSA-HOS-395-DRIVERS-GUIDE-TO-HOS%282022-04-28%29_0.pdf (search summary)
39. https://www.toyota.com/content/dam/toyota/brochures/pdf/2021/mirai_ebrochure.pdf
40. https://www.toyota.com/content/dam/toyota/brochures/pdf/2022/tundra_ebrochure.pdf
41. https://apps.des.wa.gov/cars/VehicleSpecifications.aspx?id=2478 (2025 model) and https://ford.ca/commercial-trucks/f650-f750/2024/features/power (search summaries)

## Wheelbase and kingpin distance (set 7)

| Vehicle | Wheelbase | Where from |
|---|---|---|
| Ram 3500, Silverado, Tundra | 169, 147.4 and 145.7 in | the makers' sheets already listed above |
| Cascadia day cab (`demo-daycab`, `demo-tanker`) | 174 in | Freightliner Australia's drawing, 4,425 mm (source d in [TIRE_ESTIMATES.md](TIRE_ESTIMATES.md)) |
| Cascadia with a 72 in sleeper (`demo-semi`) | 233 in | dealer listings of such trucks show 227 and 233 in; the maker's own figure wasn't found |
| Class A and class C motorhome | 208 and 212 in | similar models, sources h and i in [TIRE_ESTIMATES.md](TIRE_ESTIMATES.md) |
| The others | empty | no source looked up |

Kingpin to the center of the last axle is made up for the demos, like their axle positions: 40 ft on the 53 ft van (California's limit; its axles are drawn to match), 41.9 ft on the 48 ft flatbeds and 39.3 ft on the tank trailer (where their axles are drawn, less 3 ft from the nose to the kingpin). The other trailers work the same way from the hitch, with a made-up distance between hitch and body: horse trailer 36.8 ft and fifth-wheel camper 26.7 ft (3 ft less), enclosed trailer 22 ft, travel trailer 21.4 ft and towed car 16.4 ft (4 ft more), gooseneck flatbed 30.1 ft (5 ft more).
