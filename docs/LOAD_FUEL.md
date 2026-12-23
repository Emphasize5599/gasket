# Fuel for speed, wind, hills, weight and trailers: what was built

`assets/web/loadfuel.js` does the sums and `assets/web/roadconditions.js` fetches hills and wind. The method is in
[TOWING_FUEL_DESIGN.md](TOWING_FUEL_DESIGN.md), the evidence in [MILEAGE_VARIABLES.md](MILEAGE_VARIABLES.md). **loadfuel.js is
connected for towing ([TOWING_RANGE.md](TOWING_RANGE.md)); roadconditions.js isn’t yet. Nothing here has been checked against the owner's own fill-ups or run on a phone.**

## How to correct it

1. Look at `load.parts` to see which effect is large.
2. Enter the driver's own mpg with that trailer and its speed. That replaces the weakest guess, the trailer's drag.
3. Otherwise change the one number in the tables below (they are `CONSTANTS` in each file), then run
   `tests/load-fuel.test.js`. It fails if a change breaks a published comparison.

Grades: **A** measured or a published rule. **B** worked out by us from a published test. **C** owner reports or a weak source.
**X** our assumption, not data. Many numbers are X.

## Numbers in loadfuel.js

| Name | Value | Grade | Source | If it’s wrong |
|---|---|---|---|---|
| `CAR_CDA` | 0.8 | A | EPA 2024 test-car file: 491 cars, median 0.89 m2 with, 0.73 without, the mph-proportional part | Speed and wind effects for a car without its own EPA figures scale with it. |
| `PICKUP_CDA` | 1.4 | A | EPA 2024 test-car file: 76 half-ton pickups, C 0.0354 lbf/mph2 = 1.31 m2, plus some of B; SwRI Ram 2500 1.505 | As above, and the trailer’s share of the total. |
| `DUALLY_CDA` | 1.7 | X | SwRI Ram 2500 1.505 m2 (DOT HS 812 146) plus about 13% for the wide rear body; no dually was found measured | Too low = trailer penalty too high when estimating from empty mileage. |
| `MOTORHOME_CDA` | 4.6 | X | about 8 x 11 ft at a drag coefficient of 0.55; nothing published found | Speed and wind effects for motorhomes scale with it. |
| `STRAIGHT_CDA` | 5.4 | X | about 8 x 12.5 ft at 0.58; nothing read for this class | Speed and wind effects for box trucks scale with it. |
| `SEMI_CDA` | van 5.95; cargo 5.95; tank 6.25; flatbed 5.15; open 5.15; bare 4.8 | A | 40 CFR 1037.520 table 5, middle bin: high-roof sleeper with van 5.95, mid-roof 6.25 (with a tank), low-roof 5.15 (with a flatbed). bare (no trailer) is our assumption | Bins run 3.9 to 7.15: a modern fairinged truck is 20-30% lower, so speed and wind are overstated for it. |
| `TRAILER` | camper low 0 k 0.55 typical 2; fifthwheel low 0 k 0.55 typical 2.6; cargo low 0.3 k 0.55 typical 2.3; van low 0.3 k 0.55 typical 3; open low 0.5 k 0 typical 0.5; flatbed low 0.5 k 0 typical 0.5; boat low 0.7 k 0 typical 0.7; tank low 0.3 k 0.45 typical 1.5 | B / C / X | camper B: Volvo V70 with Bailey caravan (about +1.9 to 2.0 m2, k about 0.6) and Car and Driver’s 29 ft camper behind two electric trucks (about +2.3 and +2.5, with battery sizes from memory). cargo B: flat plywood wall on a flatbed, +2.3 m2. open B: the same flatbed empty +0.3, with a car on it +0.7, with a pickup +1.1. boat C: one owner’s report. fifthwheel, van and tank X: camper’s and cargo’s k carried over | The largest unknown for an estimated towing mileage. The driver’s own mpg with the trailer replaces it. |
| `BOX` | car 2.64; pickup 3.97; dually 4.95; motorhome 8.2; straight 9.3 | X | overall height x width in m2 of a Volvo V70 (the caravan test), and typical outside sizes for the others | Shifts which part of a trailer counts as sticking out. |
| `WIDTH_IN` | 102 | X | the widest an ordinary US trailer may be, used when the height is known and the width isn’t, so a guess never understates drag | For an 84 in camper: fuel about 15% high when estimated from empty mileage, about 2% with the driver’s own (more on hills). |
| `YAW_BOX` | 0: 1, 3: 1.04, 6: 1.15, 9: 1.28, 12: 1.37 | A for a semi with a van, X for campers and cargo | NRC LTR-AL-2015-0272, read off a chart; flat past 12 degrees | Side wind effect. Probably low past 12 degrees. |
| `YAW_LOW` | 0: 1, 3: 1.02, 6: 1.06, 9: 1.11, 12: 1.15 | X | shaped on “3 m/s of wind changes car drag by up to 10%” (Fontaras 2017); used for cars, pickups, open, boat, flatbed and tank | Side wind effect without a tall trailer; small. |
| `WIND_ROUGH_M` | 0.03 | X | open grassland roughness in the standard logarithmic wind profile, from the forecast’s 10 m down to half the vehicle’s height | Trees, cuts and traffic shelter more than this, so wind is probably overstated. |
| `HALF_M` | car 0.75; pickup 0.95; dually 1; motorhome 1.7; straight 1.9; semi 2.05 | X | half the typical height; half the rig’s own height when known | Small: 1 to 2 m changes the wind by 20%. |
| `CRR` | car 0.0095; pickup 0.0085; dually 0.009; motorhome 0.008; straight 0.007; semi 0.0055 | A car and pickup, X others | EPA test-car file: median A / test weight 0.0098 cars, 0.0076 trucks, plus half of B; heavy-truck tires 0.0055 is typical | Weight effect on flat road. |
| `CRR_TRAILER` | 0.009 | X | ordinary trailer tires; no measured set found | Weight effect of a loaded trailer on flat road. |
| `EMPTY_LB` | car 3900; pickup 5500; dually 8200; motorhome 18000; straight 15000; semi 18000 | A car and pickup (EPA median test weight), X others | a car, pickup or dually with no weight entered and no trailer. While towing on the driver’s own mpg it only splits the weight between vehicle and trailer tires. An estimate from empty mileage, and a motorhome, box truck or semi, need the real weight | Hills for a car, pickup or dually with no weight entered; under 0.1% while towing. |
| `STOP_ACCEL` | 0.12 | X | m/s2: energy to get back up to speed per mile of town driving. Chosen so 10% less mass saves about 3.5-5% in town (Argonne measured 3.5%) | Weight effect in town only. |
| `ENGINE` | car gas 0.38/5.5/225 diesel 0.43/4.5/185; pickup gas 0.38/11/420 diesel 0.43/9/350; dually gas 0.37/15/560 diesel 0.43/14/520; motorhome gas 0.37/18/650 diesel 0.43/15/550; straight gas 0.37/18/650 diesel 0.43/15/550; semi gas 0.37/24/900 diesel 0.46/20/750 | X | typical engine figures. The even split between per hour and per mile matches measured car and Class 8 speed data better than all per hour (docs/LOAD_FUEL.md) | More friction = every effect smaller. |
| `DRIVELINE` | 0.93 | X | typical gears and axle | Cancels out except downhill. |
| `ACCESSORY_KW` | car 0.5; pickup 0.8; dually 1.2; motorhome 2; straight 2; semi 3 | X | alternator, pumps and fan, no A/C | Small. |
| `FLOOR_GPH` | car 0.25; pickup 0.4; dually 0.5; motorhome 0.6; straight 0.6; semi 0.8 | A semi (DOE idling report), B car (Argonne idle tests, 0.16-0.39), X others | warm idle. An engine that cuts its fuel in gear burns less, so this errs toward too much | Hill cost: with no fuel at all downhill, steep round trips would cost a little less. |
| `LABEL_MPH` | 61 | B | Propulsion.LABEL_MPH: steady speed that matches the EPA highway rating, chosen on the cautious side | 4 mph = about 5% on highway fuel. |
| `TOW_MPH_UNKNOWN` | 61 | X | coordinator’s decision: a towing mpg given without its speed is taken at the EPA figure’s 61 mph, marked speedAssumed, with a 15% margin. A low reference makes faster driving look dearer, so it errs toward stopping sooner | If it was really measured at 65, fuel at 65 and up reads about 7% high; if at 55, about 9% low, which the 15% margin covers. |
| `MARGIN` | own 0.1; ownNoSpeed 0.15; estimate 0.25; unknown 0.05 | X | TOWING_FUEL_DESIGN.md | Range and reserve while towing. |

`ENGINE` reads: work out per unit of extra fuel / fuel burned whatever the load, kW / the same per meter, N.

## Numbers in roadconditions.js

| Name | Value | Grade | Source | If it’s wrong |
|---|---|---|---|---|
| `ZOOM` | 12 | B | ROUTE_ELEVATION.md: 13 and 14 no better, 11 worse at a gorge | Higher = more data, not better hills. |
| `STEP_M` | 50 | B | spacing used in that test | Tiles are about 30 m a pixel, so finer adds nothing. |
| `CLASS_MPH` | 62: motorway, 52: trunk, 42: primary, 32: secondary, 0: tertiary | X | ours | Too fast a class flattens a real steep hill; too slow leaves a bridge or cut in. |
| `WIND_EVERY_MI` | 20 | X | same spacing as Gasket’s route weather | Local gusts and gaps between hills are missed either way. |
| `BEARING_MI` | 0.5 | X | ours: the road’s direction is taken over this distance | Small. |
| `TILES_AT_ONCE` | 6 | X | ours | Speed only. |

## Where the drag figures come from

- Cars and pickups: EPA's 2024 test-car file, target coefficients A, B and C (491 cars, 76 half-ton pickups). Use a vehicle's own
  A, B and C when Garage has them (`roadLoad`).
- Semis: [40 CFR 1037.520](https://www.law.cornell.edu/cfr/text/40/1037.520), table 5.
- Camper: a [Volvo V70 with a caravan](https://www.iitf.lbtu.lv/conference/proceedings2025/Papers/TF083.pdf), 4.96 to 10.77 L/100 km at
  56 mph; and [Car and Driver's 29-foot camper test](https://autos.yahoo.com/tested-ev-pickups-trailer-towing-130000822.html).
- Enclosed and open: [one Silverado EV on one 75 mph loop](https://www.theautopian.com/why-your-electric-truck-can-probably-tow-a-heavy-trailer-farther-than-you-think-as-long-as-the-trailer-isnt-a-huge-brick/):
  1.93 mi/kWh alone, 1.45 with a mostly empty flatbed, 1.09 with a car on it, 0.94 with a pickup on it, 0.72 with a plywood wall.
  Adding 4,500 lb behind the wall changed it by 0.01. We assumed 85% battery-to-wheel efficiency.
- Boat: [owner reports](https://www.torquenews.com/17998/2025-gmc-sierra-ev-denali-towed-6000-lb-boat-11-mikwh-and-pilot-charger-let-it-stay-hitched) only.
- **No measured drag was found for fifth wheels, tank trailers or duallys.** Those are assumptions.
- Worth buying or finding: [SAE 2026-01-0431](https://saemobilus.sae.org/papers/quantifying-impact-towing-bev-energy-use-instrumented-road-testing-chassis-dynamometer-reproduction-2026-01-0431)
  (Argonne) measured road load for an F-150 Lightning with two trailers. Only its abstract was read.

## Against published figures

| Check | Module | Published | Test allows |
|---|---|---|---|
| Class 8 mpg against 73,200 lb, at 34,300 / 44,900 / 55,500 / 66,600 lb | 1.21 / 1.14 / 1.08 / 1.03 | 1.20 / 1.16 / 1.09 / 1.00 | 0.035 |
| Class 8 mpg against 65 mph, at 59 / 69 mph | 1.10 / 0.94 | 1.10 / 0.97 | 0.02 / 0.035 |
| Class 8, 5 mph headwind | +9% | +5-10% | 5-10% |
| Car mpg loss 50-60 / 60-70 / 70-80 mph | 7.9 / 14.3 / 14.6% | 12.4 / 14 / 15.4% | 5 / 2 / 2 points |
| SUV, enclosed 3,500 lb trailer, 80 mph (size not published: tried 96 and 102 in square) | -44 to -50% mpg | -50% | 7 points |
| Volvo V70 with caravan, 56 mph (its test also set the camper number) | -55% | -54% | 4 points |
| Ram 3500, 16,000 lb on a low trailer (theirs was a hilly loop) | -36% | -31% | 8 points |
| 5% climb, light vehicle | +136% | +107% | 35 points |
| 5% descent, light vehicle | -81% | about half less | -40 to -90% |
| Class 8, 40 miles with a 7-mile 2.2% climb | 5.3 mpg | 5.2 | 0.3 |

The car's 50-60 mph row misses because the EPA reference is 61 mph and the car's coefficients are generic. Climbs cost more than
published and descents save more; the two mostly cancel over a round trip (+27% at 5%, against +29% from the published pair).

## Real routes

22 December 2026, live forecast, an hour after the run. Roads came from the public OSRM router. Its highway speeds were too low, so
stretches over 48 mph were set to 62 (semi), 65 (dually) and 70 mph (car). Semi: 75,000 lb, 6.5 mpg known at 65 mph. Dually: 22,000 lb
with a 13 ft fifth-wheel camper, **estimated** from 18 mpg empty. Car: EPA 26/36. The rigs were typed in with `Rig.fuel`'s shape, not read from a saved garage.

| Route | Rig | App today | New | New, no wind | Judgement |
|---|---|---|---|---|---|
| Garden City to Wichita, 206 mi, falls 1,540 ft, 17 mph side wind | semi | 6.4 | 6.0 | 7.6 | Calm figure is high for 75,000 lb, even downhill. Wind costs 25%: possible, uncertain |
| | dually | 17.8 | 6.6 | 8.6 | Believable in that wind; the calm figure is probably high |
| | car | 35.6 | 30.0 | 33.7 | Believable |
| I-24, Chattanooga to Murfreesboro, 102 mi, 8 mph tailwind | semi | 6.4 | 6.4 | 6.0 | Believable |
| | dually | 17.9 | 8.6 | 8.0 | Probably 1 mpg or more too high |
| | car | 35.6 | 33.7 | 31.7 | Believable |
| I-70, Denver to Silverthorne, 65 mi, climbs 7,160 ft | semi | 6.4 | 3.4 | 3.4 | Believable |
| | dually | 17.8 | 6.1 | 6.3 | Believable, perhaps high |
| | car | 35.5 | 26.1 | 27.1 | Believable |
| I-70 back to Denver | semi | 6.4 | 6.6 | 6.7 | Believable |
| | dually | 17.8 | 10.4 | 10.9 | Believable for a long descent |
| | car | 35.5 | 41.2 | 43.0 | Believable |

- **The dually estimate is probably 10-25% high.** Duallys at about 22,800 lb and 70 mph measured 5.7-7.3 mpg. This gives 7.9 at
  65 mph on flat, calm road. The 25% margin covers most of that, so range must use `LoadFuel.high(model)`.
- **Worst miles on I-70 (1.3-1.5 mpg for the semi) aren't reliable.** Grades there reach 9-10%; the interstate's real limit is about 7%.
  With road types from OSRM they fell to 8-9% and the trip's mpg didn't change.
- A semi can't hold 62 mph up a 6-7% grade. The module takes the speed it is given, so steep climbs are slightly overstated.
- Little Rock to Denver, 966 mi: semi 5.5, dually 6.7, car 29.2 mpg.

## Time and data

966 miles: 229 tiles, **22.8 MB**, 3.4 s to download and read on this PC's connection. After that the fuel sum took 12-19 ms. In the
1,000-mile test, wind took about 5 ms and fuel about 24 ms. A phone will be several times slower; it hasn't been timed. Only heights are
kept, per route, not the tiles. 23 MB on mobile data deserves a mention to the driver, or Wi-Fi only.

## Using it (Trips)

```js
var RC = RoadConditions.create({ bytes: url => fetch(url).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }),
                                 weather: url => /* the app's wxGet: {body} or {error} */, get, put });
var hills = await RC.elevation(model), fc = await RC.forecast(model, { until });      // once per route
var wind = RC.wind(model, fc, { depart, stops: [{ mi, min }] });                      // once per departure, no network
var m = LoadFuel.apply(model, LoadFuel.profile({ fuel, cityMpg, hwyMpg, rig, roadLoad }), { hills: hills.rows, wind: wind.rows });
var forRange = LoadFuel.high(m);
```

- Tiles allow a web page to download them (checked with curl, not in the app).
- Pass `off: true` when the switch is off. Electric, hydrogen and incomplete rigs return the same model object.
- `profile` needs the same `cityMpg` and `hwyMpg` the model was built with.
- Load `truckdrive.js` and `routewx.js` first. Show `RoadConditions.CREDIT` where hills are used.
- `load.parts` don't add up alone: `otherGal` is what effects share (13% of the dually's fuel on the Denver trip).
- `rig` is `Rig.fuel(car)` as it comes. Use `profile.missing`, not `rig.missing`: the rig lists everything unknown, the profile only
  what stops the calculation.
- `heightIn` is the tallest known part. It is for air drag here and must never be used for bridges.

### When something isn't known

| Not known | Driver's own mpg with the trailer | Estimated from the empty mpg |
|---|---|---|
| Loaded weight, or shape | missing | missing |
| Vehicle's empty weight | typical for its class, `emptyWeightAssumed` (under 0.1%) | missing (about 4.5% per 1,700 lb) |
| Height of a camper, fifth wheel, box or tank trailer | typical drag, `heightAssumed` (1-2% on flat road, up to 10% on a 5% climb) | missing (up to 20%) |
| Width of the same | 102 in, `widthAssumed` | the same (5% high if it's 96 in, 15% if it's 84 in) |
| Speed of that mpg | 61 mph, `speedAssumed`, margin 15% | not needed |
| Weight when it was measured | the weight now | not needed |
| City mpg | worked out, `cityEstimated` | the car's own |

Percentages are for a 20,000 lb dually and camper. Open, flatbed and boat trailers, and semis, don't need a size. Without a trailer, a car, pickup or dually with
no weight gets a typical one (`weightAssumed`); a motorhome, box truck or semi reports `weight` as missing. `classAssumed` means no
vehicle class was given and a car was used. Tell the driver about any of these notes.

## Changes from the design

1. **Below 55 mph the speed ratio fades out** with the highway share of the city-highway blend. Held at its 55 mph value, as written, it
   would also have cut town fuel by about 8%, because the reference is 61-65 mph.
2. **Engine friction is half per hour, half per mile.** All per hour gave a car 11.1 / 13.3 / 14.2% per 10 mph; the split gives
   13.1 / 14.3 / 14.6% with the same inputs, against 12.4 / 14 / 15.4% measured.
3. **Added `LoadFuel.high(model)`**, since range needs a whole model, not a total.
4. **`TruckDrive.hills` needs road types.** Google routes have none, so they're guessed from speed. Bridges and tunnels aren't known;
   the clean-up still brought I-70 to 11,133 ft at the Eisenhower Tunnel, about its real height.
5. `Trip.restoreModel` drops `load` and `_lim`. `apply` puts them back; anything that rebuilds the model later must too.
6. City mpg while towing is worked out when the driver gives only a highway figure. It includes a rough allowance for stop and go.
