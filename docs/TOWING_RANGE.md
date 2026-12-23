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

| Known mileage | Extra fuel range counts on | Of which wind and hills not read |
|---|---|---|
| Driver's own towing mpg, with its speed | 15% | 5% |
| The same without the speed (taken as 61 mph, and said) | 20% | 5% |
| Estimate from the vehicle's own mileage | 30% | 5% |

**Not counted twice:** at the weight and speed the driver measured, the expected mpg is exactly their number. Trailer drag, size, the
vehicle's own mpg and average hills add nothing to it. Only a different weight or speed does. tests/towing-range.test.js checks each.

**Saved plans** made before this, or with another trailer setup, are worked out again when opened (`towFuel` in `VehicleCompare.profile`;
raise that number when the calculation changes).

## What stops a plan

Total loaded weight and trailer shape, always. Without the driver's own towing mpg also the vehicle's empty weight, the height of a
camper, fifth wheel, box or tank trailer, and a real mileage for the vehicle (EPA or the driver's). The page names what's missing and
opens the trailer's page. With the driver's own mpg an unknown height is allowed and stated.

## Assumptions

Ours unless a source is named. Correct them here and in the named place.

1. Wind and hills aren't read yet (T6-T8), so every mile gets the 5% for that. It goes away per stretch once they are connected.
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
13. Without wind and hills nothing else changes for trips without a trailer, even though loadfuel.js could count speeds over 61 mph.
14. Electric and hydrogen trips don't count the trailer. The page says so and suggests shorter stretches.
15. DEF gallons shown use the expected diesel; the refill mile uses the cautious one, so it comes a little early.
16. No station is known to sell DEF. A planned Love's, Pilot, Flying J, TA or Petro is named as "probably has it. Check first."
    (coordinator's rule in TODO.md, T13)
17. After a DEF refill the tank is taken as full.

18. Miles whose hills and wind aren't known are never guessed from the area or season.

Not changed: range shown on the Garage page is without a trailer.

## DEF on a trip

deftrip.js, on Departure for diesels from 2009. Gallons and where to refill; no prices or cost, by the owner's decision of 2026-12-22.
Changing the DEF level doesn't throw away the plan.

## If it looks wrong

`__trip.state().result.opts.model.load` has the expected and high gallons and what each effect added. `.rig` is the mileage used,
with its assumptions in `notes`. Unhook the trailer to compare with the old result.
