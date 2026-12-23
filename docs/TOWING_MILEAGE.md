# Towing mileage and large vehicles (T3, T4)

Written 2026-12-22. What the driver enters, where it's kept, what `Rig.fuel` returns and every assumption in it, so a wrong
one is easy to find and change. The fuel calculation is not here: see TOWING_FUEL_DESIGN.md (T5 onward).

Files: `assets/web/rig.js` (pure, no page), `assets/web/rigui.js` (the forms), `assets/web/tires.js` (trailer page, height
and size). Tests: `tests/rig.test.js`, `tests/towing-mileage-ui.test.js`, `tests/trailer-side-ui.test.js`.

## Large vehicle without a trailer (T3)

Garage > Edit car > **Large vehicle**: No, Motorhome, Box truck or other straight truck, Semi tractor. Anything but No opens
**Size without a trailer**. Ordinary cars see only the question.

- `Rig.large(car)` is the driver's choice. Without one, NHTSA's body class from the VIN counts if it says "Truck-Tractor" or
  "Motorhome" outright. Choosing No then stores `largeVehicle: 'no'`. No other body class is used, because names such as "Incomplete"
  cover many kinds of vehicle.
- `Rig.needsTruckRoute(car)` is true for a large vehicle or with a trailer hooked up. "Commercial truck" alone isn't enough: it can be a pickup.
- `Rig.of(car)` with no trailer returns this size. `heightIn` stays null until it's typed.
- Choosing No hides the size but keeps it.

## Mileage while towing (T4)

Garage > Tires > the trailer > **Mileage while towing**. Everything is optional and saves as you leave the box.

| Field | Accepted | Kept in | `Rig.fuel` |
|---|---|---|---|
| Highway mpg while towing | 2-40 | `tires.rigs[key].towMpg` | `hwyMpg` |
| Speed you usually tow at | 35-85 mph | `.towMph` | `hwyMph` |
| City mpg while towing | 1-40 | `.towCityMpg` | `cityMpg` |
| Total weight at the time | 100-200,000 lb | `.towMpgWeightLb` | `mpgWeightLb` |
| Towing vehicle, empty | 1,000-60,000 lb | `tires.vehicleEmptyLb` | `emptyLb` |
| Shape | the 8 in the design | `trailer.shape` | `shape` |

`key` is the ids of the trailers hooked up together, sorted; `''` is the vehicle on its own. A trailer that isn't hooked up is treated as towed alone.

The line under the title says one of: the mileage and speed; that the speed is still needed; that Gasket will estimate it; what it
needs for that; that it can't (no EPA rating and no mileage of the driver's own); or that electric and hydrogen vehicles aren't covered yet.

## Assumptions

| # | Assumption | Grade | If it's wrong |
|---|---|---|---|
| A1 | 2-40 mpg highway and 1-40 city cover every real towing case. A loaded semi can be near 3 | our choice | a real value is refused; change `LIMITS` in rig.js |
| A2 | Nobody's usual towing speed is under 35 or over 85 mph | our choice | same |
| A3 | Highway mpg without a speed doesn't get an assumed speed; `hwyMph` is listed as missing | rule: nothing guessed | the calculation can't use that mpg until the speed is given |
| A4 | An empty "weight at the time" means today's total loaded weight | our choice, said on the page | the weight correction starts from the wrong weight |
| A5 | Two trailers of different shapes: the taller one's shape is used. Unknown until both heights are | our guess at what meets the wind | drag of mixed doubles is off |
| A6 | For air drag, `heightIn` is the tallest known part, even if nobody said whether the towing vehicle is taller | the trailer usually is | area a little low. **Never use this height for bridges**; `Rig.of` stays null there |
| A7 | `widthIn` is the widest point if entered, else the trailer's body width | body only, tires left out | area a little low |
| A8 | A body 6 ft wide on a trailer 12 ft long, or one Gasket lengthened to fit its tires, is the drawing's starting size, so it counts as unknown | certain for new trailers | a trailer that really is 12 x 6 ft shows its width as missing; typing the widest point fixes it |
| A9 | Vehicle class: large vehicle first; then dual rear wheels (VIN, or the dually switch unless the VIN rules it out); then "pickup" in the NHTSA or EPA class, or type "Pickup / van" when neither is known; otherwise car | inference | a van typed as "Pickup / van" with no EPA or VIN data counts as a pickup |
| A10 | Towing mpg above the vehicle's own highway mpg is probably a typo: it's kept, with a note | our choice | only a note |
| A11 | Gasket has no source for a vehicle's empty weight, so it asks. The door sticker's GVWR is the most it may weigh, not its empty weight | GVWR: definition | - |

"Can estimate" on the page means an EPA highway rating or logged highway mileage exists. `Rig.fuel` doesn't decide that; `LoadFuel.profile` does.

## Saving, moving and deleting

- Saved with the car's tires, so it's in backups, the data export and the garage export.
- Discard on the trailer page or in the car editor puts back what was there when it opened.
- Deleting a trailer deletes the mileage of every combination it was in. The vehicle's own height, size and empty weight stay.
- When the car becomes another vehicle (EPA pick, typed year / make / model, another VIN, NHTSA list, completely custom), its own height, size,
  empty weight and "Large vehicle" go, with every combination's length, weight, width and mileage. The trailers stay, and so do their
  hazardous-load and propane answers. Another fuel in the same vehicle clears only the towing mileage. DEF is cleared by either, and by another EPA version.
- **Known gap, not fixed here:** importing skips a car that's already in the garage (same id, or same year, make and model), so
  sizes and mileage in the file don't reach it (`mergeData` in app.js).
- Changing any of this makes saved plans for the car recalculate, like any other change to its tires or trailers.

## If something looks wrong

1. In the console: `Rig.fuel(Garage.car())`. Is the wrong number an entry, or one of A5-A9?
2. A value that was typed but reads as null is outside `LIMITS`, or belongs to another combination: compare `Rig.key(Rig.hooked(Garage.car()))`
   with the names in `Garage.car().tires.rigs`.
3. "Not entered" with a trailer hooked up: tow mode is off, or another trailer is hooked up as well.
