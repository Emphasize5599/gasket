# DEF (diesel exhaust fluid): use, cost and refills (T13)

Written 2026-12-22. Code: `assets/web/def.js` (calculation), `assets/web/defcar.js` (Garage settings). Tests: `tests/def.test.js`, `tests/defcar.test.js`.

**Status:** the calculation and the settings card are done. **No truck stop's prices are read:** three of the four chains found forbid it, and the fourth (Pilot / Flying J) forbids showing its information in another app without written consent. The owner decided on 2026-12-22 to go without DEF prices for now, so trips show gallons and where to refill, with no cost and no "price unknown".

**Connected on 2026-12-22 (T5):** the Garage card, and a card on Departure (`assets/web/deftrip.js`; see [TOWING_RANGE.md](TOWING_RANGE.md)). Not done: clearing `c.def` when a car's identity changes to another vehicle.

## Prices: what each chain allows

Terms read on 2026-12-22. Quotes are short; read the pages before relying on this. This is a reading of the terms, not legal advice.

| Chain | Publishes DEF per store? | robots.txt | Terms | Result |
|---|---|---|---|---|
| Pilot / Flying J | Yes: [pilotcompany.com/fuel-prices](https://pilotcompany.com/fuel-prices), 886 entries, DEF as its own column (footnote 1; its text wasn't found) | Page allowed; `/api/` disallowed | [Terms](https://pilotcompany.com/terms-and-conditions): personal, non-commercial viewing. Automated systems are barred only when they send more requests than a person could. But without written consent you may not copy, distribute, display or reproduce information from the site, or reproduce any part of it in another application | **Not built. Owner's decision.** Reading at a person's pace is within the automation clause; saving the prices and showing them in Gasket is not within the copying clause |
| Love's | Has a [price search page](https://www.loves.com/location-and-fuel-price-search); not examined after reading the terms | Allows all | [Terms](https://www.loves.com/terms-of-use): not allowed to "mine, scrape" or display information without written consent | **Not allowed** |
| TA / Petro | Not examined after reading the terms | Doesn't block location pages | [Terms](https://www.ta-petro.com/terms-conditions-web/): no "robot, spider or other automatic device" for any purpose | **Not allowed** |
| Road Ranger | Has a [fuel price page](https://roadrangerusa.com/fuel-prices); no DEF price found in the page as delivered | Allows it | [Terms](https://roadrangerusa.com/terms-of-use): only through its public interfaces; names "scraping" as prohibited | **Not allowed** |
| Sapp Bros, Kwik Trip, Bosselman | No per-store DEF price page found (guessed addresses only) | – | Not read | No source found |
| Maverik | Refused the request (HTTP 403) | – | Not read | Left alone |

OPIS sells store-level truck stop DEF prices commercially ([sample](https://www.opis.com/es/wp-content/uploads/sites/2/2019/01/trucksto-spread-sample.pdf)).

**Ways forward for the owner:** ask Pilot for written permission (it has the most useful page), or accept the risk knowingly, as was done for Francis Energy (COMPLIANCE.md #14). If Pilot is approved, the reader would load that one page as a person would, not `/api/`, at most once per price-age period.

What the calculation needs from any future source, per station: `def: {pump: true | false | null, jug, price, at}`.
- `pump: null` means nobody says. Never turn a missing price into "doesn't sell it".
- `price` is pump DEF per gallon, `at` when it was read (ms). Too old, undated or missing = price unknown.
- Jugs are a separate product: `jug` never makes a station a DEF pump and a jug price is never used.

## Who has a DEF pump

This matters more than price: whether a planned stop sells it decides whether a truck stop must be added.

OpenStreetMap has two separate tags: `fuel:adblue` (pump) and `fuel:adblue:canister` (jugs). `Def.fromOsm(tags)` reads them. Worldwide, 8,372 stations say yes for the pump and 868 for jugs (taginfo, 2026-12-22). **US coverage wasn't measured:** the public Overpass server was over capacity on every try. About 1,690 US stations carry a Pilot, Flying J, Love's, TA or Petro brand. Gasket already asks OpenStreetMap for stations (`keylessgas.js` `osmUrl`, `out center tags`), so these tags may come at no extra request; nothing is connected yet.

Don't mark every truck stop as having DEF. A truck stop brand is a good place to look, but a trip may only say "probably; check first" (`Restrooms.chainOf` already recognizes pilot, loves and ta).

## The calculation

`Def.trip({settings, dieselMpg, totalMi, dieselTo, stops, now, maxAgeMs})`; inputs and results are described at the top of `def.js`.

- **DEF used = diesel burned x the driver's share.** GM says to compare DEF with fuel used, not miles, and that towing raises DEF per mile ([bulletin 20-NA-082](https://static.nhtsa.gov/odi/tsbs/2024/MC-11006470-0001.pdf)). So towing, wind and hills carry through once they change `galTo`.
- **Miles per gallon of DEF** is turned into a share of diesel once, using the truck's own mpg without a trailer: 20 mpg and 800 miles per gallon of DEF = 2.5%. The driver's figure must be from driving without a trailer, as the field says.
- **Refill level:** 10% unless the driver changes it. This is **Gasket's own cushion**, shown in the field. Federal rules let engines start limiting the truck when DEF falls to 2.5% of the tank or about three hours of driving ([40 CFR 1036.111](https://www.govinfo.gov/content/pkg/CFR-2024-title40-vol36/pdf/CFR-2024-title40-vol36-sec1036-111.pdf)); DEF gauges are also coarse (same GM bulletin). Older engines follow other rules.
- **Refills:** buys at the last planned DEF pump before the refill level, fills the tank, and repeats. That gives the fewest stops, not the lowest price.
- **No planned DEF pump in reach:** `stop` is null and `fromMi`-`byMi` is where the planner has to add a truck stop. Later refills assume it was filled at `byMi`.
- **Detours:** half of a stop's detour diesel counts before it, the rest after.
- **Cost** is for the DEF the trip uses, not a full tank. It uses the average price of the refills when all are known; when no refill is needed, the lowest published price among the planned stops; otherwise there is no cost.

Assumed constant: the share of diesel (it really varies with load, temperature, humidity and altitude) and the level the driver typed. The level's entry time is kept in `levelAt`.

## Typical use (shown as a hint, never filled in)

| Source | DEF per 100 gal of diesel |
|---|---|
| [Truck makers' prediction, and fleets reporting close to 3](https://www.truckinginfo.com/151301/dont-forget-to-factor-def-into-fuel-costs) (highway trucks; one dealer saw 3-4) | 2-3 |
| [International, A26 engine](https://static.nhtsa.gov/odi/tsbs/2017/MC-10130858-9999.pdf) (2017) | 3-6 |
| [Cummins, off-highway Tier 4 engines](https://www.cummins.com/sites/default/files/2018-07/4087312.pdf) | 3-5 |
| [Geotab](https://www.geotab.com/blog/how-diesel-exhaust-fluid-works/) (a vendor, not a manufacturer) | 2-3 |

No manufacturer figure for a pickup was found.

## Connecting it

Done, except where the status above says otherwise. Kept as the contract.

**Garage (`garage.js`, one line).** In `infoPanel(c)`, right after `if (fuel) h += '<div class="grid2">' + fuel + '</div>';`:

```js
if (window.DefCar) h += DefCar.html(c);
```

Nothing to bind. It returns '' unless `c.power === 'diesel'` and the model year is 2009 or later (the [2009 Mercedes BlueTEC SUVs](https://www.autoblog.com/2008/03/13/mercedes-benz-launching-urea-injected-diesel-suvs-this-fall/) were announced as the first US ones). Whether a diesel uses DEF is asked: no data source says so reliably. If a car's identity changes to another vehicle, delete `c.def`.

**Trips (`vehiclecompare.js`).** Add `def` to the names `profile()` leaves out. Otherwise typing a new tank level makes every finished plan look like it's for a different vehicle.

**Trips (`tripui.js`).** After a plan for a diesel, and again on `defchange`:

- Call `Def.trip` with `settings: car.def`, `dieselMpg` = the car's combined mpg **without a trailer**, `totalMi` / `dieselTo` from the plan's model (`totalMi`, `galTo`), and the planned stops with their detour diesel.
- `reason: 'notUsed'`: show nothing. `'missing'`: one line, "Add your DEF use and tank level in Garage to include DEF."
- Otherwise a small DEF card with the costs:
  - "DEF: about 1.5 gal · $7.20", or "· price unknown". Keep DEF out of the fuel total; add it as its own line.
  - Not low: "Enough for the trip: about 70% left at the end."
  - Low, with a stop: "Fill DEF at Stop 2 (mile 600). It gets low by mile 667.", and a DEF note on that stop.
  - Low, no known pump: a warning, "You'll need DEF by mile 667, and none of your planned stops is known to sell it." List the `unknown` stops as "might have it; check first".
  - `low.mi` 0: "DEF is already low. Fill it before you leave."
- To add a truck stop, the planner needs one between `fromMi` and `byMi`, then runs `Def.trip` again with it.
