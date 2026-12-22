# DEF (diesel exhaust fluid): use, cost and refills (T13)

Written 2026-12-22. Code: `assets/web/def.js` (calculation), `assets/web/defcar.js` (Garage settings). Tests: `tests/def.test.js`, `tests/defcar.test.js`.

**Owner's decision (2026-12-22): no truck stop prices for now.** Don't read any chain's prices, and don't contact Pilot. Trips show the gallons of DEF used and where a refill is needed. They show no cost, and don't mention that a price is missing.

**Status:** the calculation and the settings card are done. `def.js` can still work out a cost (`fills[].price`, `fills[].cost`, `cost`), but nothing gives it a price, so these are always null. The screens must ignore them.

## Prices: what each chain allows (why there are none)

Terms read on 2026-12-22. Quotes are short; read the pages before relying on this. This is a reading of the terms, not legal advice.

| Chain | Publishes DEF per store? | robots.txt | Terms | Result |
|---|---|---|---|---|
| Pilot / Flying J | Yes: [pilotcompany.com/fuel-prices](https://pilotcompany.com/fuel-prices), 886 entries, DEF as its own column (footnote 1; its text wasn't found) | Page allowed; `/api/` disallowed | [Terms](https://pilotcompany.com/terms-and-conditions): personal, non-commercial viewing. Automated systems are barred only when they send more requests than a person could. But without written consent you may not copy, distribute, display or reproduce information from the site, or reproduce any part of it in another application | **Not built** (owner). Reading at a person's pace is within the automation clause; saving the prices and showing them in Gasket is not within the copying clause |
| Love's | Has a [price search page](https://www.loves.com/location-and-fuel-price-search); not examined after reading the terms | Allows all | [Terms](https://www.loves.com/terms-of-use): not allowed to "mine, scrape" or display information without written consent | **Not allowed** |
| TA / Petro | Not examined after reading the terms | Doesn't block location pages | [Terms](https://www.ta-petro.com/terms-conditions-web/): no "robot, spider or other automatic device" for any purpose | **Not allowed** |
| Road Ranger | Has a [fuel price page](https://roadrangerusa.com/fuel-prices); no DEF price found in the page as delivered | Allows it | [Terms](https://roadrangerusa.com/terms-of-use): only through its public interfaces; names "scraping" as prohibited | **Not allowed** |
| Sapp Bros, Kwik Trip, Bosselman | No per-store DEF price page found (guessed addresses only) | – | Not read | No source found |
| Maverik | Refused the request (HTTP 403) | – | Not read | Left alone |

OPIS sells store-level truck stop DEF prices commercially ([sample](https://www.opis.com/es/wp-content/uploads/sites/2/2019/01/trucksto-spread-sample.pdf)).

What the calculation takes per station: `def: {pump: true | false | null, jug, price, at}`.
- `pump: null` means nobody says. Never turn a missing price into "doesn't sell it".
- `price` is pump DEF per gallon, `at` when it was read (ms). Not used now.
- Jugs are a separate product: `jug` never makes a station a DEF pump and a jug price is never used.

## Who has a DEF pump

Whether a planned stop sells DEF decides whether a truck stop must be added.

### What OpenStreetMap says

OpenStreetMap has separate tags for the pump (`fuel:adblue`) and jugs (`fuel:adblue:canister`); `Def.fromOsm(tags)` reads them. **In the US they are almost never filled in.** Every US fuel station in OpenStreetMap, 2026-12-22:

| Stations | Mapped | Pump: yes | Pump: no | Share with yes |
|---|---|---|---|---|
| All | 111,232 | 90 | 14 | 0.1% |
| Tagged as selling diesel | 8,371 | 84 | 10 | 1.0% |
| Tagged for trucks | 2,776 | 43 | 1 | 1.5% |
| **The five chains together** | **1,820** | **20** | **1** | **1.1%** |
| Pilot | 555 | 6 | 1 | 1.1% |
| Flying J | 239 | 1 | 0 | 0.4% |
| Love's | 837 | 13 | 0 | 1.6% |
| TA | 114 | 0 | 0 | 0% |
| Petro | 75 | 0 | 0 | 0% |

Jugs: one yes and three no in the whole country.

How it was counted: Geofabrik's five US regional extracts (12.2 GB, data to 2026-12-22), each read to the end. "Tagged for trucks" = `fuel:HGV_diesel=yes` or `hgv` = yes / designated / only. Chains were matched on brand, name or operator. Rows are map objects, not sites: a truck stop whose car and truck pumps are mapped separately counts twice. By brand tag alone the five chains have 1,691, and Overpass gave 1,692 the same day.

So a missing tag tells us nothing, and using the tag alone would warn about nearly every truck stop.

### What the chains have said

- Love's: DEF at the pump at [all 245 of its travel stops](https://www.truckinginfo.com/news/love-s-completes-installation-of-def-at-the-pump-at-all-of-its-travel-stops-nationwide1) on the diesel islands, and containers in its locations (July 2013).
- [DiscoverDEF's 2013 count](https://www.truckinginfo.com/news/north-america-exceeds-1-000-locations-offering-diesel-exhaust-fluid-at-the-pump) of stations with pump DEF: Pilot Flying J 435, Love's 235, TA 223.
- Pilot: 823 US stores listed DEF on 2026-12-21 (TODO 77), before the decision above.

This makes DEF likely at a big chain's truck stop, not certain at a given one. A pump can be out of order, and the chains also run small stores without truck lanes.

### Recommended rule for a truck stop with no tag (not built; needs the owner's OK)

Until it's approved the current rule stands: "probably; check first", never "has DEF" and never "doesn't".

| What is known | Planner | Wording |
|---|---|---|
| Tag says yes | Counts as a DEF stop | "Listed as having DEF at the pump" |
| Tag says no | Never counts | "Listed as having no DEF pump" |
| No tag; Pilot, Flying J, Love's, TA or Petro truck stop | **Counts as "likely"**: may cover the refill, always marked | "Probably has DEF at the truck pumps; check first" |
| No tag; any other station | Doesn't count | Nothing, or "might have it" when a refill is needed |

For a refill at a "likely" stop:

1. **Keep a spare.** Choose one that has another DEF stop, known or likely, after it and before `byMi`. If the first has none, the driver can still reach the next. Name both.
2. With no spare in reach, plan the likely stop anyway and warn: "This is the only likely DEF stop before mile 667. Call ahead or carry a jug."
3. A stop known to have it beats a likely one, even if it means refilling earlier.
4. With no known or likely stop in reach, add a big chain's truck stop between `fromMi` and `byMi`.

"Truck stop" needs more than the brand: leave out names with Convenience, Country Store or Express unless they're tagged for trucks. Only 702 of the 1,820 chain stations are tagged for trucks, so a missing truck tag must not rule one out.

Why not the alternatives: calling them unknown (today) makes almost every low-DEF trip ask for an extra truck stop, even with a Love's already planned. Calling them certain could leave a driver short on a guess.

In code this would be a third state, `def: {pump: null, likely: true}`, set from `Restrooms.chainOf` (pilot, loves, ta) and used by the refill walk in `def.js`.

## The calculation

`Def.trip({settings, dieselMpg, totalMi, dieselTo, stops, now, maxAgeMs})`; inputs and results are described at the top of `def.js`.

- **DEF used = diesel burned x the driver's share.** GM says to compare DEF with fuel used, not miles, and that towing raises DEF per mile ([bulletin 20-NA-082](https://static.nhtsa.gov/odi/tsbs/2024/MC-11006470-0001.pdf)). So towing, wind and hills carry through once they change `galTo`.
- **Miles per gallon of DEF** is turned into a share of diesel once, using the truck's own mpg without a trailer: 20 mpg and 800 miles per gallon of DEF = 2.5%. The driver's figure must be from driving without a trailer, as the field says.
- **Refill level:** 10% unless the driver changes it. This is **Gasket's own cushion**, shown in the field. Federal rules let engines start limiting the truck when DEF falls to 2.5% of the tank or about three hours of driving ([40 CFR 1036.111](https://www.govinfo.gov/content/pkg/CFR-2024-title40-vol36/pdf/CFR-2024-title40-vol36-sec1036-111.pdf)); DEF gauges are also coarse (same GM bulletin). Older engines follow other rules.
- **Refills:** buys at the last planned DEF pump before the refill level, fills the tank, and repeats. That gives the fewest stops, not the lowest price.
- **No planned DEF pump in reach:** `stop` is null and `fromMi`-`byMi` is where the planner has to add a truck stop. Later refills assume it was filled at `byMi`.
- **Detours:** half of a stop's detour diesel counts before it, the rest after.
- **Cost** (unused; see the decision above) is for the DEF the trip uses, not a full tank. It uses the average price of the refills when all are known; when no refill is needed, the lowest published price among the planned stops; otherwise there is no cost.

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

**Garage (`garage.js`, one line).** In `infoPanel(c)`, right after `if (fuel) h += '<div class="grid2">' + fuel + '</div>';`:

```js
if (window.DefCar) h += DefCar.html(c);
```

Nothing to bind. It returns '' unless `c.power === 'diesel'` and the model year is 2009 or later (the [2009 Mercedes BlueTEC SUVs](https://www.autoblog.com/2008/03/13/mercedes-benz-launching-urea-injected-diesel-suvs-this-fall/) were announced as the first US ones). Whether a diesel uses DEF is asked: no data source says so reliably. If a car's identity changes to another vehicle, delete `c.def`.

**Trips (`vehiclecompare.js`).** Add `def` to the names `profile()` leaves out. Otherwise typing a new tank level makes every finished plan look like it's for a different vehicle.

**Trips (`tripui.js`).** After a plan for a diesel, and again on `defchange`:

- Call `Def.trip` with `settings: car.def`, `dieselMpg` = the car's combined mpg **without a trailer**, `totalMi` / `dieselTo` from the plan's model (`totalMi`, `galTo`), and the planned stops with their detour diesel.
- `reason: 'notUsed'`: show nothing. `'missing'`: one line, "Add your DEF use and tank level in Garage to include DEF."
- Otherwise a small DEF card:
  - "DEF: about 1.5 gal". No cost, no "price unknown", and nothing added to the trip's total.
  - Not low: "Enough for the trip: about 70% left at the end."
  - Low, with a stop: "Fill DEF at Stop 2 (mile 600). It gets low by mile 667." when that stop is known to have a pump, and a DEF note on that stop.
  - Low, no known pump: a warning, "You'll need DEF by mile 667, and none of your planned stops is known to sell it." List the `unknown` stops as "might have it; check first".
  - `low.mi` 0: "DEF is already low. Fill it before you leave."
- To add a truck stop, the planner needs one between `fromMi` and `byMi`, then runs `Def.trip` again with it.
