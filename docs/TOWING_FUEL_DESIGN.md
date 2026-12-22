# Towing and road-condition fuel: design (T4-T10)

Written 2026-12-22, before the code. The owner delegated T1-T10, T13 and T14 and asked for documentation detailed enough that
corrections are easy. T11 (engine and gearing) is dropped: average mileage already contains the driver's shifting and
throttle. Subject numbers are in TODO.md. Evidence and grades are in MILEAGE_VARIABLES.md, TRUCK_ROUTES_AND_WIND.md and
ROUTE_ELEVATION.md.

**Rule for every constant:** it lives in one named table at the top of its module, with its source, its evidence grade
(measured, published estimate, our assumption) and what changes if it's wrong. No unexplained number in the middle of code.

## The idea

A road-load model gets *changes* about right and *absolute* mpg wrong by 20% or more. So Gasket never predicts mileage from
physics alone. It takes a known mileage and multiplies it by a ratio:

    fuel per mile here = known fuel per mile x load(here) / load(reference)

`load` is modelled fuel per mile. The reference is the condition the known mileage was measured in: its speed, its weight,
flat road, no wind, 59 F, sea level. At the reference the ratio is exactly 1.

## load()

SI units inside; the interface uses mph, feet, pounds, inches and F.

    v    road speed;  h = headwind, c = crosswind (same units)
    va2  = (v + h)^2 + c^2                    air speed squared
    yaw  = atan2(|c|, v + h)
    Fair = 0.5 * rho * CdA * drag(yaw) * va2  (reversed if v + h < 0)
    Froll = Crr * W * g
    Fgrade = W * g * sin(atan(grade))         signed
    wheel = Fair + Froll + Fgrade             force = energy per meter
    fuel  = max(floor, (wheel / driveline + accessories / v) / slope + friction / v)

- `rho` from temperature and elevation (standard atmosphere).
- `drag(yaw)`: NRC's sleeper-and-van curve for a van trailer, 1.00 / 1.04 / 1.15 / 1.28 / 1.37 at 0 / 3 / 6 / 9 / 12 degrees,
  held flat past 12 (probably low). For campers and other boxes it is an inference; other shapes and cars are the module's
  job to source or label as assumed.
- `friction` and `slope`: an engine burns some fuel just turning, plus an amount for each unit of work. This is what keeps
  a speed or weight change from being passed on one for one.
- `floor`: downhill, fuel falls to near zero and never below. Extra downhill energy goes into the brakes, not the tank. This
  is why hills cost fuel over a round trip.
- Hills must be computed on short stretches (about 0.1-0.25 mi) and then summed. Averaging grade first hides the cost.

It must reproduce the comparison table in MILEAGE_VARIABLES.md ("Does one simple model explain it?") as a test, with the
tolerance written beside each row, plus the climb and descent rows under Hills.

## The known mileage (T4)

1. The driver's own highway mpg with this trailer, and the speed they usually drive with it. City mpg if they have it.
2. Without it, and only when the vehicle has an EPA rating or its own logged mpg: the empty mileage times
   load(with trailer) / load(empty). Labelled an estimate everywhere it shows.
3. Neither: say what's missing. Never plan a tow on the empty mileage without saying so.

Mileage is kept for each combination of trailers (`tires.rigs[key]`), like length and weight. If the driver says the mpg was
at a different weight than today's load, the reference uses that weight.

## Not counting anything twice

| Effect | Where it's counted | So don't |
|---|---|---|
| Speed up to 55 mph, city against highway | existing `gpmAt` blend in trip.js | apply the speed ratio below 55; hold it at its 55 mph value |
| Stop-and-go and idling | traffic.js `congestion` | add idling here; do pass the rig's weight as `massKg` |
| Tires against factory tires | garage.js `tireEffect` | change rolling resistance for tires |
| Usual wind and hills | partly inside the driver's own mpg | correct for it; it's part of the stated uncertainty |
| Trailer drag and weight | inside mileage 1; in the ratio for mileage 2 | multiply mileage 1 by a trailer penalty |

EPA highway mileage is treated as measured at 61 mph (`Propulsion.LABEL_MPH`, already used for EVs), on flat road without wind.

## Uncertainty and range (T5)

Every result has `low`, `mid` and `high` fuel. Cost and shown mpg use `mid`. **Range, reserve and the choice of fuel stops use
`high` fuel** while towing, so the plan holds if the trip goes worse than expected.

| Known mileage | Margin on fuel while towing |
|---|---|
| Driver's own mpg with this trailer | +10% |
| The same, but the speed it was measured at isn't known (taken as 61 mph, and said so) | +15% |
| Estimated from the empty mileage | +25% |
| Wind or hills not available for a stretch | +5% more on that stretch |

These margins are our assumptions, chosen from the 20% absolute error above and from the spread in the heavy-duty pickup tests.
T12 (fill-ups) is how they get corrected. The user's own buffer still applies on top.

Not towing: speed, hills and wind change `mid` only; range works as it does today. One switch turns the road adjustments off
for the car (default on). With it off, or for EV and hydrogen, results must be identical to today's, and a test proves it.

## Modules and contracts

**rig.js** (Garage). `Rig.fuel(car, trailers)` ->
`{towing, hwyMpg, hwyMph, cityMpg, mpgWeightLb, weightLb, emptyLb, shape, heightIn, widthIn, vehicleClass, missing: []}`.
Null means unknown, as in `Rig.of`. `shape`: `van`, `camper`, `fifthwheel`, `cargo` (enclosed), `open` (utility, car hauler),
`boat`, `flatbed`, `tank`. `vehicleClass`: `car`, `pickup`, `dually`, `motorhome`, `straight`, `semi`. Built: what each field means, where it's
stored and what is assumed is in TOWING_MILEAGE.md. `Rig.needsTruckRoute(car)` says who gets truck routes.

**loadfuel.js** (Maps; pure, no network, no page).
- `LoadFuel.profile({fuel, cityMpg, hwyMpg, hwyMph, rig, roadLoad})` -> profile or `{missing: []}`
- `LoadFuel.ratio(profile, {mph, grade, headMph, crossMph, tempF, elevFt})` -> number
- `LoadFuel.apply(model, profile, conditions)` -> a new trip model (`Trip.restoreModel`) with `segs` cut where conditions
  change and `gpm` set, plus `load: {lowGal, midGal, highGal, parts: {trailer, speed, wind, hills, weight, air}, unknownMi}`.
  `parts` is what each effect added in gallons, taken by removing one effect at a time; the remainder is reported, not hidden.
  A model for range uses `high`.

**roadconditions.js** (Maps; network injected as `io`, cached by route).
- `elevation(points)`: Terrain Tiles zoom 12, cleaned with `TruckDrive.hills` (don't write a second clean-up)
- `wind(points with arrival times)`: speed, direction and temperature by hour. Resolved against the road's direction for
  each stretch. Wind is given for 10 m above open ground; the reduction used for vehicle height is a named assumption.
- Past the forecast's end or when offline: no wind, counted in `unknownMi`, said on the page. Never invented.

**tripui.js, trip.js, traffic.js** (Trips). Order matters: `buildRoute`, then the traffic overlay (which rewrites `gpm`), then
`LoadFuel.apply`. Every place that builds a trip model must go through one function, or a plan and its map will disagree.
Schedule and window planning build hundreds of models, so conditions are fetched once for a route and reused.

## What the driver sees

Trip results show fuel with the rig, then one line for each effect, for example "Wind: +2.1 gal". An estimate says so. When
something is unknown, it's named. No "accurate" or "exact".

## If a result looks wrong

1. Look at `load.parts`: which effect is large?
2. Compare with the driver's real mpg at the reference speed. If that's off, fix the mileage (T4), not the physics.
3. Wind or hills too strong: check their inputs first (forecast height, tile clean-up), then the constants table.
4. Turn the switch off to compare with the old calculation.

## Not covered

Engine and gearing (T11, dropped), rain and snow drag, road roughness, A/C, cold starts and refrigerated trailers.

## Built

The modules, their numbers, results on real routes and corrections to this design: [LOAD_FUEL.md](LOAD_FUEL.md).
