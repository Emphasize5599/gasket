# Consumer / Commercial when adding a vehicle

Owner: "a consumer / commercial dropdown above the vehicle type, then from there, the user can select epa stuff or custom if
consumer, and non-epa stuff or custom if commercial … if only gas / diesel exists, don't keep the stuff after that."

Code: `assets/web/vehicleuse.js`, `switchMode` in `garage.js`, data `assets/web/commercial-data.js`. Tests: `vehicle-use`,
`commercial-data`, `vehicle-use-ui`.

## What each side has

| Side | Vehicle type | From |
| --- | --- | --- |
| Consumer | Gas / Diesel / E85 / CNG / Hydrogen · Plug-in hybrid · three EV types · Custom | EPA list |
| Commercial | Gas / Diesel · Electric · Custom | NHTSA data shipped with the app |

- The old name said LNG. The EPA's list (50,744 vehicles, November 29, 2026) has no LNG vehicle; its natural gas is CNG.
- Commercial has no hydrogen type: NHTSA names a few fuel-cell trucks and buses (BYD, Nikola), but the hydrogen stations
  Gasket knows are for cars. Custom takes one. Same for CNG buses: Gasket has no natural gas prices.
- A pickup the EPA rates stays Consumer, also when it tows.

## Where the commercial makes and models come from

`assets/web/commercial-data.js` (about 110 KB, 34 KB compressed in the APK) is made by `tools/gen-commercial-vehicles.js` from
two public NHTSA downloads and says which: vPIC database December 2026, recalls to December 18, 2026. Both are read as text.
To update it, download both again (addresses at the top of the script) and run:

    node tools/gen-commercial-vehicles.js <vPICList_lite_YYYY_MM.sql> <folder with the FLAT_RCL files> [report.json]

then `vehicle-use`, `commercial-data` and `vehicle-use-ui`. A model year after the data's last one shows the last one's list.

| Kind | Makes | Models | Makes / models in 2022 (Gas / Diesel) |
| --- | --- | --- | --- |
| Semi tractor | 57 | 675 | 34 / 288 |
| Box truck or other straight truck | 183 | 1607 | 112 / 616 |
| Heavy-duty pickup or van | 18 | 71 | 6 / 29 |
| Bus | 247 | 2126 | 108 / 513 |
| Motorhome | 133 | 1157 | 47 / 228 |

**vPIC** gives everything but most motorhomes. It holds VIN patterns; a model is of a kind when one VIN could match its pattern
and a body pattern of that kind, and its fuels are those on that same VIN. Where a maker's patterns give no body, or only
"Incomplete" (Freightliner before 2025, Ram since), the model keeps the kind it has in other years.

**Recalls** give the motorhomes. Vista, Four Winds or Cornerstone aren't in vPIC, which mostly knows the chassis. The
recall files name them, mixed with travel trailers, and no field tells them apart; the recall's text does ("... Vista, Adventurer and Forza motorhomes"). A model counts in the years
its recalls call it a motorhome and none calls it a trailer. Left out: names with as many trailer recalls as motorhome ones,
names vPIC lists as a trailer unless three recalls say motorhome, longer names of a trailer (`Homestead FW`), and recalls that
list motorhomes and trailers together. So Winnebago's Access is here to 2018 and not in 2025, when it's a trailer. The same
files add buses vPIC lacks or names by a code (Blue Bird Vision, New Flyer XD40).

### Why not NHTSA's live lists (compared December 23, 2026, for 2015 and 2022)

- For the makes compared, semi, box truck and bus models are nearly the same or more; what's gone is mostly bus and motorhome
  chassis from the box trucks and entries like "Other Off-Highway". The live list also offered an F-250 as a semi and 115 "semi" makes for
  2022, among them street sweepers and fire engines; the data has about 40.
- Winnebago had five motorhome entries ("Class C", "200", "R00"...), now 19 to 23 real names. Thor Motor Coach, Entegra, Jayco
  and Roadtrek had none.
- The menus now work offline and at once. The live list had nothing worth keeping, so it isn't asked any more.
- NHTSA's complaints list was checked too: for eight motorhome makers it added a few names, with no way to tell trailers.

### Limits

- Years are those of the VIN pattern, not of sales: old models (`FL50`) can show in new years.
- Some makers' patterns allow every fuel for every model. One fuel is filled in only when the data has exactly one; otherwise
  it's asked. Under Electric, models that are only electric come first, then "If yours is the electric one".
- Motorhomes never recalled in a year aren't listed for it, and recalls don't say the fuel. A few trailers or mislabelled names
  could remain where a recall's own text is wrong. Custom takes the rest.
- Weight isn't shown or used, except to keep light pickups out of the heavy-duty list.

### Recalls

The recall check asks by NHTSA's names there: Fleetwood RV is `FLEETWOOD`, Volvo Truck is `VOLVO`. A name that came from the
recall files is asked exactly, without the shorter tries used for EPA names ("Vision XL" isn't "Vision").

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
