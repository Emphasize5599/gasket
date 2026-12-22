# What makes real-world mileage change

Research, 2026-12-22. For TODO 76 (trips while towing). Covers cars and light trucks, heavy-duty pickups including
duallies, and Class 8 tractor-trailers. Nothing here is in the app yet.

Already covered elsewhere: tire type and wear (TIRE_FUEL_ECONOMY.md), traffic and EV cabin loads
(TRAFFIC_ENERGY_EVIDENCE.md), EV and hydrogen energy (PROPULSION_MODELS.md).

## Reading the numbers

- **Fuel use and mpg are not the same percentage.** 50% lower mpg means 100% more fuel. Each figure says which it is.
- **Evidence grade.** A: read in the report or paper itself. B: read in its abstract, or in a review that cites it.
  C: search summary, or a secondhand figure. Don't build on C without checking it.
- Effects overlap (cold air is also denser air), so they must not simply be added or multiplied together.

## Main findings

1. Speed, trailer or body drag, weight on hills, wind and cold matter most on the highway.
2. A trailer's shape can matter more than its weight. A tall box is mostly a drag problem; a low, heavy load is mostly a
   hill problem.
3. Weight matters modestly on flat road and strongly on climbs. Downhill doesn't pay all of it back.
4. A simple road-load model gets the *changes* about right but the *absolute* mpg wrong by roughly 20% or more. It has
   to be scaled to the driver's own mileage.
5. Heavy-duty pickups have the weakest evidence. No controlled academic test of a dually was found.

## Effects by vehicle

### Speed

| Vehicle | Finding | Grade |
|---|---|---|
| 74 light vehicles, 2003-2012 | mpg about 27% lower at 80 than at 60 mph; best at 40-50 mph [1] | A (DOE summary of ORNL) |
| Same study | mpg loss 12.4% for 50 to 60, 14% for 60 to 70, 15.4% for 70 to 80 mph [1] | C |
| Class 8, 70,000-80,000 lb, flat | 8.7 mpg at 59, 7.9 at 65, 7.7 at 69 mph [2, Table 6] | A |
| Class 8, about 60,300 lb, flat | 10.02 mpg at 59, 8.58 at 65, 7.98 at 70 mph [2, Table 9] | A |

The best speed for a loaded Class 8 was about 58-60 mph. The apparent drop at 55 mph rests on few miles and was not
statistically significant.

### Weight

| Vehicle | Finding | Grade |
|---|---|---|
| Cars | +100 kg (220 lb): 5-7% more fuel for a 1,500 kg car in real driving [3] | B |
| Cars, lab | 10% less mass: about 3.5% less fuel city, 3% highway (one conventional V6) [4] | A |
| Class 8, flat, 65 mph | 9.5 mpg at 34,300 lb, 9.2 at 44,900, 8.6 at 55,500, 7.9 at 66,600, 7.9 at 73,200 [2, Table 7] | A |
| Class 8, 1-3% climbs | falls quickly with weight, levelling near 3.4 mpg when very heavy, at any speed [2, sec. 4.2] | A |

More than doubling a truck's total weight (34,300 to 73,200 lb) cost about 17% of its mpg on flat highway. The car
figure is mixed driving; steady highway driving should be much less sensitive.

### Hills

| Vehicle | Finding | Grade |
|---|---|---|
| Light passenger vehicles (gas, diesel, hybrid) | 5% climb: 107% more fuel than flat; 5% descent: roughly half less [5] | A |
| Car, hilly vs flat route, same ends | 15-20% more fuel on the hilly one [3] | B |
| Light vehicles, average trips | grade adds 1-3%; some trips up to 40% (simulated from GPS) [6] | A (fact sheet) |
| Class 8, 40 miles including a 7-mile, 2.2% climb | 5.2 mpg, against 6.5 on the 40 miles before it, 69,000 lb [2, Table 3] | A |
| One Class 8 trip, 65,500 lb | 7.4 mpg before, 6.3 climbing section, 10.7 descending section [2] | A (one trip) |

An average trip hides hills. A mountain route needs its own grade calculation, especially when towing.

### Towing and cargo

| Setup | Finding | Grade |
|---|---|---|
| SUV, 3,500 lb enclosed trailer | mpg 30% lower in the city cycle, 50% lower at 80 mph [7] | B |
| Car, low trailer, 680-1,240 lb, 43-56 mph | 33-43% more fuel empty, 37-45% loaded [3] | B |
| Compact sedan, roof box | mpg up to 25-27% lower at higher speeds [7] | B |
| Hitch cargo tray | very small loss [7] | B |
| All windows open | mpg 4-8.5% lower (sedan), 1-4% (SUV) [7] | B |

For the low trailer, adding 560 lb of load changed little; having the trailer at all changed a lot.

### Heavy-duty pickups and duallies (magazine tests, not academic)

| Truck and load | mpg | Source |
|---|---|---|
| 2019 Ram 3500 dually, 4.10 axle, hilly 62-mile loop, empty | 13.8 calculated, 15.1 on the dash | [8] |
| Same truck and loop, 16,000 lb on a low equipment trailer | 9.5 calculated, 9.9 on the dash | [8] |
| Three 2017 diesel duallies, 22,800 lb gooseneck, 70 mph | 7.3 / 6.6 / 6.4 on one page, 6.6 / 6.4 / 5.7 on another | [9], [10] |
| 2020 half-ton diesels (Ram, Chevrolet), 7,000 lb box, 70 mph | 12.4 and 12.0 | [10] |
| 2020 Chevrolet 2500 diesel, about 16,000 lb, 70 mph | 9.7, against 19.9 empty | [10] |

The two pages report the same trucks and trailer weight and don't explain the difference (Ram / Chevrolet / Ford order).
Wind and temperature aren't given. Treat any one result as uncertain by at least 1 mpg. On the Ram, the dash read 4-9%
too high, so mileage from fill-ups is the better input.

The low 16,000 lb load cut mpg by 31%; the other 16,000 lb test, at a steady 70 mph, cut it by 51%. Speed, route and
trailer all differed, so this is a warning against one flat "towing" percentage, not a measured shape effect.

### Heavy-duty pickup in detail (government simulation)

Southwest Research Institute modeled a Ram 2500 (single rear wheels) for NHTSA, checked against dynamometer data [16]. These
are simulated results, not road tests.

| Input or result | Value |
|---|---|
| Drag, truck alone | Cd 0.400, drag area 1.505 m2 |
| Drag, with trailer | Cd raised to 0.600, a 50% increase the authors **assumed** |
| Weight empty / with 1,562 lb in the bed / with trailer | 6,876 / 8,438 / 25,000 lb |
| Steady 65 mph at 8,438 lb: 6.7 diesel / 6.2 gas V8 / 3.5 turbo V6 | 17.9 / 13.9 / 15.5 mpg |
| City cycle, same weight and order | 12.6 / 10.9 / 13.3 mpg |
| 10% less drag, 65 mph, no trailer | 3.7% less fuel [17] |
| 30% less tire rolling resistance | 2.2-4.4% less fuel without a trailer, up to 7% with one |
| 500 lb less weight | 1-2.6% less fuel |

- A small turbo gas engine loses its advantage under heavy load, because it burns extra fuel to stay cool. So gas and diesel
  trucks should not share one towing penalty.
- The trailer's drag is a round assumption. A tall travel trailer could be well above it.

### Wind and air

| Vehicle | Finding | Grade |
|---|---|---|
| Cars | 3 m/s (7 mph) wind changes drag by up to 10%; about 2% more CO2 on average [3] | B |
| Class 8 | 5 mph headwind or crosswind: about 5-10% more fuel [11] | C |
| Tractor-trailers | average US wind is 7 mph; drag averaged over wind directions can be 15% higher than head-on (committee finding) [18] | A |
| Tractor-trailers | the same report also cites a 30-55% drag increase from typical crosswinds [18]; the two don't agree | B |
| Cars, about 3,300 ft elevation | air about 10% thinner: 2-3% less fuel [3] | B |

Altitude can also cost fuel when a non-turbo engine is working near its limit: one study found 6.2% more in highway
driving [3]. That is a real risk when towing in mountains with a non-turbo gas engine.

### Temperature, heating and A/C

| Vehicle | Finding | Grade |
|---|---|---|
| Medium and heavy trucks, 12 vehicles, 9 months | fuel efficiency 9-31% lower for a 43 F drop [13] | B |
| Heavy trucks, one year | 18% difference in fuel for a 36 F drop, 6% for a 16 F drop, in two regions [13] | B |
| Trucks, track test | up to 12% lower for 7% air-density and 30 F changes [13] | B |
| Cars | 2-3% more fuel per 10 C (18 F) drop [3] | B |
| Conventional cars, cold start at 20 F, city cycle | 15-20% more fuel than warmed up; hybrids 20-37% [3] | B |
| Hybrids at 18 F against 68 F, city cycle | 56-107% more fuel; the conventional car 23% [3] | B |
| Cars, A/C | about 0.85-1 L/h (0.22-0.26 gal/h) more fuel [3] | B |

Argonne found that once the powertrain was warm, use at 20 F was close to 72 F [4]. Those were lab tests with no real
cold air resistance, so the start-up part fades on a long trip while the air and tire part doesn't.

A/C is a cost per hour, not per mile, so it matters more in slow traffic.

### Road, rain, tires, traffic, driver, idling

| Factor | Finding | Grade |
|---|---|---|
| Rough road | car 4%, van up to 3% more fuel at IRI 5 against IRI 2 [3] | B |
| Rough road, per 1 m/km IRI | cars about 2% more fuel at any speed; heavy trucks 1% at 60 mph, 2% at 35 mph [14] | A |
| Standing water, 1 mm | 30% more fuel in one car study [3] | B |
| Underinflation | 0.18 bar (2.6 psi) low: 0.7% city, 1% highway more fuel [3] | B |
| Congestion | about 26% more fuel on average, up to 40% [3] | B |
| Aggressive driving, cars | about 25% more fuel, mostly in town [3] | B |
| Heavy-truck idling | about 0.8 gal/h; about 1,800 h a year for long-haul rest [15] | A |
| Auxiliary power unit | 0.3 gal/h (planning assumption) [15] | A |

The wet-road figure is for standing water in transient driving. It is too large and too specific to apply to every rainy
hour.

## Does one simple model explain it?

I tested a road-load model: air drag (with wind and air density), rolling resistance, grade, accessories, and an engine
with a fixed friction cost. The vehicle values were my own typical guesses, **not** sourced, and were not fitted.

| Check | Model | Measured |
|---|---|---|
| Class 8, mpg relative to 73,000 lb: 34,300 / 44,900 / 55,500 / 66,600 lb | 1.24 / 1.17 / 1.10 / 1.03 | 1.20 / 1.16 / 1.09 / 1.00 |
| Class 8, mpg relative to 65 mph: 59 / 69 mph | 1.10 / 0.95 | 1.10 / 0.97 |
| Class 8, 5 mph headwind | 8% more fuel | 5-10% (grade C) |
| Car, mpg loss 50-60 / 60-70 / 70-80 mph | 11.0 / 13.2 / 14.0% | 12.4 / 14 / 15.4% (grade C) |
| SUV with 3,500 lb enclosed trailer, 80 mph | mpg 48% lower | 50% lower |
| **Class 8, 65 mph, absolute** | **6.3 mpg** | **7.9 mpg** |
| **Dually, 22,800 lb, 70 mph, absolute** | **8.4 mpg** | **5.7-7.3 mpg** |

It also underpredicted a roof box (14% against up to 25-27%) and a very light tractor (1.35 against 1.20). So: use the
model for changes, and the driver's own mileage for the level. This is a plausibility check, not validation.

## Recommended design for Gasket

1. **Start from known mileage.** Best: the driver's own mpg, empty and with that trailer, with the usual speed. Otherwise
   the EPA rating (heavy-duty pickups have none, so those drivers must enter mileage).
2. **Describe the trailer simply.** Loaded weight, and shape: low/open, enclosed box, tall travel trailer or fifth wheel,
   boat, car hauler. Width and height if known. Shape sets the drag.
3. **Adjust along the route.** Speed, grade, headwind and crosswind, air density from temperature and elevation, and
   weight. The app has route, speed and forecast data but **no route elevation** yet. A free source was tested and
   works: see ROUTE_ELEVATION.md.
4. **Add time-based fuel separately.** A/C, idling and cold starts.
5. **Show a range, not one number.** Plan fuel stops on the low end. While towing without the driver's own mileage, use a
   wider margin.
6. **Learn from fill-ups.** Compare predicted and actual fuel for each trailer, and correct the level.

Don't: use one towing percentage, stack every percentage in this file, or treat dash mpg as exact.

## Measured drag for individual trucks

EPA's test-car files (free) give each tested vehicle's coast-down force: `F = A + B*mph + C*mph^2`, in pounds. Gasket already
uses them for EVs (EV_MILEAGE_CURVES.md); the same files cover gas and diesel vehicles, so drag need not be guessed.

- 2024 Silverado 1500 2WD 3.0 diesel: A 31.25, B 0.0123, C 0.03856, test weight 5,500 lb. That is about 195 lb of force at
  65 mph, 84% of it from the speed-squared term (mostly air drag).
- The 2024 file has half-ton trucks but **no 2500, 3500 or dually models** from Chevrolet, GMC, Ford or Ram.
- File: https://www.epa.gov/system/files/documents/2025-05/24-testcar-2025-05.xlsx

## Missing evidence

- Controlled dually tests, including the cost of dual rear wheels by themselves. The NHTSA reports model a Ram 2500 with
  single rear wheels.
- Measured drag areas for travel trailers, fifth wheels, boats and car haulers. NHTSA's study assumed its trailer figure.
- Crosswind effect on pickup-and-trailer combinations.
- The full ORNL trailer paper [7] and SAE cold-weather paper [13]; only abstracts were read.
- The NHTSA and National Academies reports [14, 16-18] were downloaded by the owner and searched for the pickup, trailer, wind
  and road-roughness parts. They were not read in full.
- The EPA/NHTSA Phase 2 regulatory impact analysis is openly available from EPA and was word-searched, not read in full. It
  has no mention of dual rear wheels: https://nepis.epa.gov/Exe/ZyPDF.cgi/P100P7NS.PDF?Dockey=P100P7NS.PDF

Limits: the Class 8 data is from 2006-08 trucks, and newer ones do better. Car evidence is largely European and Asian.
Paywalled papers were read through library access, are paraphrased here and are not stored in this repository.

## Sources

1. Thomas et al., ORNL, 2013, SAE 2013-01-1113; DOE Fact #1240: https://www.energy.gov/cmei/vehicles/articles/fotw-1240-may-30-2022-slow-down-save-fuel-fuel-economy-decreases-about-27
2. Franzese, ORNL/TM-2011/471, 2011 (six trucks, about 690,000 miles): https://info.ornl.gov/sites/publications/Files/Pub33386.pdf
3. Fontaras, Zacharof and Ciuffo, 2017, Progress in Energy and Combustion Science 60, 97 (review): https://www.sciencedirect.com/science/article/pii/S0360128516300442
4. Lohse-Busch, Argonne, 2013: https://www.energy.gov/sites/prod/files/2014/03/f13/vss030_lohsebusch_2013_o.pdf
5. He et al., 2022, Science of the Total Environment: https://www.sciencedirect.com/science/article/pii/S0048969722051440
6. Wood et al., NREL, 2014, SAE 2014-01-1789; fact sheet: https://www.osti.gov/biblio/1129250
7. Thomas, Huff and West, ORNL, 2014, SAE 2014-01-1614: https://www.osti.gov/biblio/1147695
8. Cars.com, 2019: https://www.cars.com/articles/2019-ram-3500-mpg-what-to-expect-with-1000-torques-towing-16000-pounds-454789
9. TFLtruck, 2017: https://tfltruck.com/2017/09/heavy-duty-pickup-truck-towing-fuel-economy-trailering/
10. TFLtruck, 2018, later updated: https://tfltruck.com/2018/06/mpg-challenge-most-efficient-truck-towing-listed-specs/
11. DOE Heavy Vehicle Systems Optimization report, citing Chu: https://www1.eere.energy.gov/vehiclesandfuels/pdfs/program/2006_hvsop_report.pdf (which of the 2004 and 2006 reports carries it is unconfirmed)
12. (Background, not cited above) Transport Canada / NRC review: https://tc.canada.ca/en/programs/ecotechnology-vehicles-program/technical-papers/review-aerodynamic-drag-reduction-devices-heavy-trucks-buses
13. Surcel, FPInnovations, 2022, SAE 2022-01-0528: https://saemobilus.sae.org/content/2022-01-0528
14. Chatti and Zaabar, NCHRP Report 720, 2012: https://www.doi.org/10.17226/22808
15. DOE / Argonne, Long-Haul Truck Idling, 2015: https://afdc.energy.gov/files/u/publication/hdv_idling_2015.pdf
16. Reinhart, SwRI for NHTSA, DOT HS 812 146, 2015 (Report 1): https://www.nhtsa.gov/sites/nhtsa.gov/files/812146-commercialmdhd-truckfuelefficiencytechstudy-v2.pdf
17. Reinhart, SwRI for NHTSA, DOT HS 812 194, 2016 (Report 2): https://www.nhtsa.gov/sites/nhtsa.gov/files/812194_commercialmdhdtruckfuelefficiency.pdf
18. National Research Council, 2010, Technologies and Approaches to Reducing the Fuel Consumption of Medium- and Heavy-Duty Vehicles: https://www.nationalacademies.org/publications/12845
