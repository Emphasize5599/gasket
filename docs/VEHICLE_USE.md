# Consumer / Commercial when adding a vehicle

Owner: "a consumer / commercial dropdown above the vehicle type, then from there, the user can select epa stuff or custom if
consumer, and non-epa stuff or custom if commercial … if only gas / diesel exists, don't keep the stuff after that."

Code: `assets/web/vehicleuse.js`, `switchMode` in `garage.js`. Tests: `vehicle-use`, `vehicle-use-ui`.

## What each side has

| Side | Vehicle type | From |
| --- | --- | --- |
| Consumer | Gas / Diesel / E85 / CNG / Hydrogen · Plug-in hybrid · three EV types · Custom | EPA list |
| Commercial | Gas / Diesel · Electric · Custom | NHTSA list (vPIC) |

- The old name said LNG. The EPA's list (50,744 vehicles, November 29, 2026) has no LNG vehicle; its natural gas is CNG.
- Commercial has no hydrogen type: NHTSA names a few fuel-cell trucks and buses (BYD, Nikola), but the hydrogen stations
  Gasket knows are for cars. Custom takes one. Same for CNG buses: Gasket has no natural gas prices.
- A pickup the EPA rates stays Consumer, also when it tows.

## What NHTSA's list can and can't do (checked December 23, 2026)

- Makes by type: 208 truck, 133 bus, 125 incomplete (chassis), 111 multipurpose. Models per make and year.
- It doesn't say weight, body or fuel, and it repeats old models in new years. Only some names say more
  (`Electric 126" Day cab`, `XC-S … Motor Home Chassis`, `Tractor`).
- So Gasket asks the kind of vehicle, the fuel and the mileage. The kind chooses which NHTSA types are read, which makes come
  first ("Common") and which are left out (car makers, models the EPA rates).
- Electric lists makers of only electric vehicles and models NHTSA names electric. An electric model without such a name is
  under Gas / Diesel or not listed; Custom takes it.
- Motorhomes are thin: NHTSA has ten useful makes, often the chassis maker. Most brands need Custom.

## What the kind fills in

| Kind | Truck routes and size (`largeVehicle`) | Weigh stations as rest stops |
| --- | --- | --- |
| Semi tractor | semi | on |
| Box truck or other straight truck | straight | on |
| Heavy-duty pickup or van | none | on |
| Bus | straight | off |
| Motorhome | motorhome | off |

The size section opens up for it, but no size is guessed. Changing the kind changes these, except a weigh-station answer you
changed yourself. A bus counts as a straight truck, so its routes also keep off roads closed to trucks that allow buses.

City and highway mileage are required: without an EPA rating a trip would otherwise use 25 / 33 mpg. Brave isn't asked for a
trim or a tank size, because on these the buyer chooses the tanks.

## Nothing typed is lost

While the editor is open, each category keeps its own answers; going back to one restores them. A category you haven't been to
starts with the name, VIN and picture, and with the tank and mileage if the units are the same. The two menus only show while
adding. Saved vehicles and backups have no `use` and open as before.
