# Range and fuel stops while towing (T5)

Built 2026-12-22. Design: [TOWING_FUEL_DESIGN.md](TOWING_FUEL_DESIGN.md). The sums: [LOAD_FUEL.md](LOAD_FUEL.md). What the driver
enters: [TOWING_MILEAGE.md](TOWING_MILEAGE.md). **Not checked against real fill-ups, and not run on a phone.**

Gas and diesel trips with a trailer hooked up in tow mode. Without one, results are the same as before.

## How it works

1. `carModel()` in tripui.js gets the towing mileage from `TowRange.load` (towrange.js), which asks `Rig.fuel` and `LoadFuel.profile`.
2. `Trip.buildRoute` ends in **`Trip.loaded`, the only place a trailer changes a trip model**: `LoadFuel.apply`, then `LoadFuel.high`.
3. The result keeps the road without the trailer (`.plain`) and the towing mileage (`.rig`). `Traffic.overlay` and `Traffic.slice` work on
   `.plain` and go through `Trip.loaded` again. So the order is always route, traffic, trailer, and the trailer never counts twice.
4. `planAsync` is the only way to the planner. It refuses to plan when towing mileage is missing, or when the model was made for
   another trailer setup (`towStale`). A test checks that nothing goes around it.
5. The plan burns the cautious (high) fuel: range, buffer, stops and the truck page's fuel legs. Trip cost, Compare's cost and the mpg
   shown use the expected (mid) fuel (`Trip.likely`). What you buy at each stop stays as planned.

6. Just before planning, `roadFuel` in tripui.js puts the road's hills and this departure's wind on the model (`.plain.cond`, from
   tripconditions.js), and `Trip.loaded` counts them. See "Hills and wind" below.

| Known mileage | Extra fuel range counts on | Of which wind and hills not read |
|---|---|---|
| Driver's own towing mpg, with its speed | 15% | 5% |
| The same without the speed (taken as 61 mph, and said) | 20% | 5% |
| Estimate from the vehicle's own mileage | 30% | 5% |

The last column goes away on each mile where both hills and wind were read.

**Not counted twice:** at the weight and speed the driver measured, the expected mpg is exactly their number. Trailer drag, size, the
vehicle's own mpg and average hills add nothing to it. Only a different weight or speed does. tests/towing-range.test.js checks each.

**Saved plans** made before this, or with another trailer setup, are worked out again when opened (`towFuel` in `VehicleCompare.profile`, 2 since hills and wind;
raise that number when the calculation changes).

## Hills and wind (T8, T10)

Built 2026-12-22. Files: `tripconditions.js` (what is read, shared and kept), `roadconditions.js` (the readers), `loadfuel.js` (the sums).
Tests: `tests/trip-conditions.test.js`, `tests/trip-conditions-ui.test.js`. Trips without a trailer read nothing and don't change.

- **Hills** come with a truck route when the Umbrel's map has them. Otherwise, and for car routes, they are read from Terrain Tiles
  (about 2.4 MB per 100 miles, once; the heights are then kept on the phone).
- **Wind** is Open-Meteo's hourly forecast every 20 miles, at the hour you're there. One read serves every departure, for 45 minutes.
- **Hours:** each trip leg starts when the plan says. After the first plan, its fuel stops and rests move the clock and it is planned once more.
- **Per mile:** a mile with both read has no 5% extra. A mile missing either keeps it, and whichever was read still counts.
- **New times or roads:** `Traffic.overlay` keeps the hills and drops the wind; `planAsync` always puts in the wind for its own hours.
- **On the page:** the towing card says what hills and wind add or save, the climb and drop, and what couldn't be read or is past the forecast.

### Before and after on real roads

Truck routes and heights from a public Valhalla server, live forecast of 22 December 2026, leaving within an hour. Miles per gallon: expected /
what range counts on. "Hills only" is the same trip 20 days ahead, past the forecast. TOWING_MILEAGE.md has the fields but no example rigs, so
these are LOAD_FUEL.md's two and the pickup from the tests.

| Route | Rig | Before | Hills only | Hills and wind | They add |
|---|---|---|---|---|---|
| Flat: Garden City to Wichita, 211 mi, climbs 1,240 ft, drops 2,780 ft | Pickup, 14,000 lb, camper, own 10 mpg at 65 | 10.3 / 8.9 | 11.2 / 9.7 | 8.3 / 7.5 | hills -0.6, wind +5.7 gal |
| | Dually, 22,000 lb, fifth wheel, estimated | 7.8 / 6.0 | 8.5 / 6.5 | 6.4 / 5.1 | hills -1.0, wind +7.0 gal |
| | Semi, 75,000 lb, van, own 6.5 mpg at 65 | 6.6 / 5.7 | 7.5 / 6.5 | 5.8 / 5.3 | hills -2.5, wind +6.8 gal |
| Up: Denver to Silverthorne, 67 mi, climbs 7,110 ft, drops 3,590 ft | Pickup | 9.7 / 8.4 | 8.8 / 7.7 | 8.3 / 7.6 | hills +1.8, wind +0.1 gal |
| | Dually | 7.4 / 5.7 | 6.1 / 4.7 | 5.8 / 4.7 | hills +3.2, wind +0.1 gal |
| | Semi | 6.3 / 5.5 | 3.4 / 3.0 | 3.3 / 3.0 | hills +10.3, wind +0.1 gal |
| Down: Silverthorne to Denver, 67 mi | Pickup | 10.6 / 9.2 | 15.1 / 13.1 | 13.8 / 12.5 | hills -0.9, wind +0.1 gal |
| | Dually | 8.0 / 6.2 | 11.0 / 8.4 | 10.2 / 8.2 | hills -1.2, wind +0.2 gal |
| | Semi | 6.8 / 5.9 | 6.8 / 5.9 | 6.6 / 6.0 | hills +0.9, wind +0.1 gal |

Thin air at altitude and the forecast temperature change drag too, so the last column isn't the whole difference.

### Assumptions about hills and wind

| # | Assumption | If it's wrong | Where |
|---|---|---|---|
| H1 | The forecast reaches 16 days. Past that no wind is counted, and the page says so | too short: good forecasts go unused | `FORECAST_DAYS`, tripconditions.js |
| H2 | A plan waits 45 seconds for hills and wind, then goes on with the 5% | a slow connection gets the 5% more often | `WAIT_MS`, same |
| H3 | What couldn't be read is tried again after 5 minutes, forecasts after 45 | - | `RETRY_MS`, `FRESH_MS`, same |
| H4 | After 6 height tiles in a row fail, the rest wait 5 minutes | - | `tileBytes`, tripui.js |
| H5 | The driver's own mpg was measured on flat road in calm air. It wasn't quite, so hills and wind are counted a little too much | stops come a little early | `profile`, loadfuel.js |
| H6 | Both must be read before the 5% goes away; one alone isn't enough | - | `apply`, loadfuel.js |
| H7 | The 10, 15 and 25% margins also cover a wrong forecast. They don't grow for days further ahead | a forecast 10 days out is less certain than the margin says | `MARGIN`, loadfuel.js |
| H8 | Fuel stops move the clock once, not again after the second plan | the hours are off by the change in stops, usually minutes | `planAsync`, tripui.js |
| H9 | Driving faster or slower than planned doesn't move the wind's hours on the way | minutes on most trips | `roadFuel`, tripui.js |
| H10 | The extra fuel for driving over the limit is worked out in calm air on flat road | low in a headwind | `TowRange.speedFn` |
| H11 | A slider's quick comparison counts the wind without its fuel stops; the chosen plan counts them | small differences between the two | `planAsync`, tripui.js |
| H12 | Speed doesn't drop on a climb, and the engine is as good at altitude as at sea level | steep climbs a little high, high passes unknown | loadfuel.js |
| H13 | A truck route's heights are its map's. They are smoothed the same way as the tiles | - | `elevation`, roadconditions.js |
| H14 | Road types are guessed from speed for smoothing, on truck routes too | a slow truck speed allows steeper grades | `CLASS_MPH`, roadconditions.js |

**Not part of this:** warnings about crosswind safety. The Hazards step already warns of strong wind while towing; it doesn't use the rig's
size or the wind's angle to the road.

## What stops a plan

Total loaded weight and trailer shape, always. Without the driver's own towing mpg also the vehicle's empty weight, the height of a
camper, fifth wheel, box or tank trailer, and a real mileage for the vehicle (EPA or the driver's). The page names what's missing and
opens the trailer's page. With the driver's own mpg an unknown height is allowed and stated.

## Assumptions

Ours unless a source is named. Correct them here and in the named place.

1. Miles whose hills or wind weren't read get the 5% for that (H1-H14 above).
2. The 10, 15 and 25% margins are the design's (`MARGIN` in loadfuel.js), not measured.
3. The dash's miles left are miles **without** the trailer. If the dash has already adjusted to towing, the tank is fuller than Gasket
   thinks, so it stops too early, never too late. The fuel step says the gauge is better.
4. The buffer in miles means towing miles, so it holds more fuel than without a trailer.
5. Purchases are the planned amounts. With the expected fuel use you'd have room for a little less.
6. The most economical stops are chosen on the cautious fuel use, so savings are measured on it too.
7. Driving over the limit costs more with a trailer: the speed panel and speed plans use the towing curve (`TowRange.speedFn`).
8. In traffic, extra idling and restart fuel (experimental setting) grows with the trailer's share of fuel. Idling doesn't really grow,
   so this is a little high. The rig's weight is **not** also passed to traffic.js, as the design says, because that would count it twice.
9. Plug-in hybrids: battery miles are left out while towing, so cost is gas only and somewhat high.
10. A route section with no speed is taken at its own average speed.
11. An empty tank: the amount to reach a station uses 90% of the cautious highway mpg, because local roads use more.
12. A motorhome, box truck or semi without a trailer keeps its own mileage, with no margin. Only the truck route page treats it as large.
13. Trips without a trailer don't count wind, hills or speeds over 61 mph, even though loadfuel.js could.
14. Electric and hydrogen trips don't count the trailer. The page says so and suggests shorter stretches.
15. DEF gallons shown use the expected diesel; the refill mile uses the cautious one, so it comes a little early.
16. Which stops probably have DEF, and which one is picked, is a rule and not a fact: see "The rule for a station with no tag" in
    [DEF.md](DEF.md).
17. After a DEF refill the tank is taken as full.

18. Miles whose hills and wind aren't known are never guessed from the area or season.

Not changed: range shown on the Garage page is without a trailer.

## DEF on a trip

deftrip.js, on Departure for diesels from 2009. Gallons and where to refill, by the rule in [DEF.md](DEF.md); no prices or cost
(owner, 2026-12-22).
Changing the DEF level doesn't throw away the plan.

## If it looks wrong

`__trip.state().result.opts.model.load` has the expected and high gallons and what each effect added. `.rig` is the mileage used,
with its assumptions in `notes`. Unhook the trailer to compare with the old result.
