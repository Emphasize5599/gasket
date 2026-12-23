# Open work

The single backlog for Gasket: features, defects, validation and release decisions. Updated through **0.0.234**, 2026-10-22, including the owner's completed-item confirmations; 2026-12-20 (0.0.645): removed 22 (done in 0.0.218), retired 14, 16, 17 and 48, narrowed 58. 0.0.647: removed 3 (plug-in hybrid planning shipped; charging stops along the route ruled out by the owner). Add new work here. Remove completed work; move retired, irrelevant or out-of-scope ideas to [RETIRED_WORK.md](RETIRED_WORK.md). Historical implementation notes stay in `CHANGELOG.md`, `CLAUDE.md` and `KEYLESS_EXPERIMENT.md`; `COMPLIANCE.md` is a service/rights reference, not a second task list.

Keep existing item numbers so references remain valid; gaps are intentional. New entries start at 71 (do not reuse completed/retired numbers). Items are grouped by category, so numeric order does not imply priority.

Latest research additions: **2026-10-27**, after 0.0.282; older entries were not re-audited in this pass.

## feat — product features

### Vehicles and fuels

4. [ ] **End-to-end flex-fuel / E85 integration.** VIN recognition currently helps match the EPA's flex-fuel versions, but E85 is not a selectable fuel grade or planning option. Expose flex-fuel capability in vehicle setup; add E85 prices/station discovery and EPA alternate-fuel mileage (`cityA08`, `highwayA08`, `combA08`), then compare compatible gasoline/E85 choices by trip cost and range.
5. [ ] **EV/hydrogen map controls and detail sheets.** Add direct connector choices to the fuel-mode options and bring alternative-fuel stations into the common station-detail experience, with usable per-kWh/per-kg prices and availability where the source supports them. Existing connector filtering from the selected car, station popups, speed/pressure selectors and basic route stops must be retained.
6. [ ] **Read prices from more EV networks.** Tesla, IONNA, Blink, ChargePoint and FLO publish station prices Gasket already reads (`docs/EV_PRICE_SOURCES.md`), and DOE/AFDC supplies the station inventory for EV and hydrogen. Still unread, so off by default in Parameters' network list: Electrify America and EVgo (prices only in their apps or at the charger; owner idea: watch what the apps request, without defeating app protections, on a machine that can run an Android emulator, not a cloud session), EV Connect, Shell Recharge, Rivian Adventure, Walmart and other / non-networked stations. For each, find a public station-specific tariff source and verify it before adding a reader. Never invent or infer a price. Also still open: an efficient maintained OCM bulk snapshot (the current OCM option is a route API) and phone validation of the full offline inventory download and long-route coverage.
50. [ ] **Validate and broaden EV/hydrogen energy, speed and fill models.** Initial v3 integration shipped in 0.0.237: hourly-weather reuse, explicit one-car TUM LFP profile, generic EV thermal/taper estimates, metered-energy accounting, speed scenarios and corrected Python reference. See [docs/PROPULSION_MODELS.md](docs/PROPULSION_MODELS.md). Remaining: independent raw-fit verification; model/chemistry-specific road-load curves, better charge curves than Open EV Data's (0.0.264 bundles them and lets the user type one) and their temperature response; verified power sharing; hydrogen pressure, temperature, pre-cooling and back-to-back fill data; validation of hydrogen speed/weather behavior; time/session tariff handling; and a validated joint speed/stop/charging optimizer. Existing five-speed comparisons are estimates, not a proven global optimum. Coordinate with station quality (51) and vehicle comparison (49).

60. [ ] **Validate DC charging curves and departure charge targets for U.S. battery EVs.** Start with Tesla Model 3/Y, then Chevrolet, Ford, Hyundai, Kia, Rivian, Cadillac, GMC, BMW, Nissan, Volkswagen and Toyota. Next cover Acura, Audi, Dodge, Fiat, Genesis, Honda, Jaguar, Jeep, Lexus, Lucid, Mazda, Mercedes-Benz, MINI, Mitsubishi, Polestar, Porsche, Subaru, VinFast and Volvo, plus lower-volume U.S. makes such as Fisker, smart and Wheego where applicable. Use the [EPA U.S. vehicle roster](https://www.fueleconomy.gov/feg/download.shtml) to find remaining makes and retired models, and [Cox new/used market data](https://www.coxautoinc.com/insights/ev-market-monitor-september-2026/) to prioritize. Record variants without DC charging separately. Continue the [Tesla pack evidence table](docs/TESLA_PACKS.md) with measured curves and U.S. installed-pack mapping. Offer confirmed pack choices or a named user-entered curve. Coordinate with item 50 and reuse [existing propulsion evidence](docs/PROPULSION_MODELS.md) and the academic reference under [research/charge-fill-v3](research/charge-fill-v3/README.md).

    For Tesla, map Model 3/Y first, then S/X and Cybertruck, by U.S. model year, trim, drive, build range, pack family/chemistry, usable capacity and software where supported. Rank measured matches by pack and test conditions. Label the closest verified proxy or generic estimate when the exact pack is unknown. Use repeatable measured sessions and check predicted elapsed time across the charge ranges the planner uses. Start with the [U.S. 2021 Model 3 Long Range V3 session](https://insideevs.com/news/506520/tesla-model-3-supercharger-test/), the [P3 test curves](https://www.p3-group.com/wp-content/uploads/2024/04/P3-Charging-Index-en-220718-1.pdf), and the [TUM LFP data](https://doi.org/10.14459/2024mp1735494) for the separate LFP profile. Retain source and test conditions for each curve.

    In Garage, add an installed high-voltage battery profile selector with Auto (factory estimate), compatible pack profiles, and Other / unknown. Use explicit VIN-decoded battery fields or documented make/year/plant rules as factory hints. Keep a manual installed-pack selection through VIN refreshes, including service replacements. If the pack changes, request curve confirmation again and recalculate charging time, usable capacity and departure targets using the selected profile. See the [NHTSA battery fields](https://vpic.nhtsa.dot.gov/api/vehicles/GetVehicleVariableList?format=json) and [Tesla VIN decoding rules](https://service.tesla.com/docs/Model3/ServiceManual/en-us/GUID-0C797294-574D-4EE4-8017-C339A7D58411.html).

    Before the first DC-dependent trip for a battery profile, ask the driver to confirm the match, enter observations manually, or explicitly continue with an estimate. Start with manual state-of-charge, elapsed time and optional kW observations, plus charger and preconditioning context. Defer imports until they can be tested. At each charge stop show a rounded-up departure charge percentage for the next planned stop and arrival reserve, alongside estimated minutes. Update the target when the route or energy assumptions change.

51. [ ] **Distinguish EV charging-station quality and limitations.** Give users useful, evidence-backed ways to compare stations beyond advertised peak kW and price: verified equipment/generation, power-sharing arrangements (including the owner's example of older paired Tesla stalls), usable power for the selected vehicle, compatible ports/stall counts, access restrictions/hours, and reliability or outage information where trustworthy sources provide it. Distinguish permanent hardware limitations from temporary occupancy and live operating status; unknown is not bad, and missing live data is not proof a station works. Show concise facts and their freshness/confidence rather than inventing a single good/bad rating. Feed verified sharing/power constraints into charging-time estimates (50), route choices and vehicle comparison (49) when implemented; coordinate with price-source work (6).
**Trucking and towing subjects, in the order to solve them (renumbered by the owner's request 2026-12-22; T15-T17 are finished apart from checks).** Details are in 76-78 below.

The owner delegated T1-T10, T13 and T14 on 2026-12-22, with detailed documentation so corrections are easy. Fuel design for T4-T10: docs/TOWING_FUEL_DESIGN.md.

| No. | Subject | Status |
|---|---|---|
| T1 | Roads closed to trucks | Truck Routes 0.1.2 adds the bans to the installed map by itself, no new install (docs/VALHALLA_UMBREL.md); 26,958 roads, US and Canada. Whole US estimate: 5 to 6 GB more disk, 1 to 5 minutes; not measured on the owner's Umbrel. The app shows whether a route was checked since 0.0.668. Known gaps: Valhalla ignores the limits without saying so when there is no legal route, and may stay on banned roads for miles near a stop. Later: tell the driver the miles on banned roads |
| T2 | Truck drive times in cities | Released in 0.0.663. Compared with Google's car times, not real truck drives |
| T3 | Rig size without a trailer | Shipped 0.0.665. Needs a phone check |
| T4 | Towing mileage: the driver's own mpg with the trailer | Shipped 0.0.665 (docs/TOWING_MILEAGE.md). Needs real fill-ups to check |
| T5 | Range and fuel stops while towing | Shipped 0.0.665 (docs/TOWING_RANGE.md). Needs real fill-ups to check |
| T6 | Trailer width, height and shape as drag | Shipped 0.0.665 (docs/LOAD_FUEL.md) |
| T7 | Speed above 55 mph in gas and diesel fuel | Shipped 0.0.665 for towing only. Trips without a trailer are unchanged above 61 mph |
| T8 | Headwind and crosswind in fuel | Calculation and wind reader built, not connected to trips. Every towed mile gets 5% extra until then |
| T9 | Load weight in fuel | Shipped 0.0.665 for towing |
| T10 | Hills in fuel | Calculation and height reader built, not connected to trips. Same 5% extra as T8 |
| T11 | Engine and gearing efficiency | Dropped by the owner 2026-12-22: average mileage already includes shifting and throttle |
| T12 | Learning from real fill-ups | Not started. Corrects whatever the subjects above get wrong |
| T13 | DEF use and cost | Shipped 0.0.665: gallons and refill stops, no prices (owner 2026-12-22). Untagged big-chain truck stops count as "probably has DEF, check first" (coordinator decision, docs/DEF.md). |
| T14 | Railroad bridges, and all bridges in Canada | US: shipped 0.0.668 (docs/RAIL_BRIDGES.md). 24,841 bridges, 31% with a height; off interstates an unknown height is avoided (owner 2026-12-22). Needs phone checks, and the search time on the Umbrel. Canada: look for a dataset, else later |
| T15 | Truck routes | Shipped 0.0.661; needs phone and Umbrel checks |
| T16 | Low road bridges, US | Shipped 0.0.661 |
| T17 | Station scouting for rigs | Shipped 0.0.660 |
| T18 | Truck routes at the Route step | Shipped 0.0.667 (docs/TRUCK_ROUTE_STEP.md). Needs phone checks. Left: truck toll prices from HERE (is truck mode in the free plan?) |

76. [ ] **Trip planning while towing (next milestone, owner 2026-12-21).** Trip plans ignore trailers today: tow mode only affects tire warnings and crosswind advice. Remaining: count a hooked trailer in fuel use, range and fuel stops (from its size and weight, or the driver's own towing mileage), then take the "range doesn't include towing yet" note out of the Stations step (stationscoutui.js). First: test ordinary planning with an EPA-rated diesel (2024 Silverado 1500 2WD 3.0L, EPA id 46815).
78. [ ] **Big rigs: size, wind and road restrictions (owner 2026-12-22).** Ordinary big rigs first; no irregular or oversize loads. (a, shipped in 0.0.661) Trailer side view and height. (b) Speed above 55 mph, wind from any direction and hills in gas/diesel trip fuel. (c, first version shipped in 0.0.661: truck route page, low US road bridges, Umbrel app gasket-valhalla; still open: phone and Umbrel checks, railroad bridges, Canadian bridges, size entry for a motorhome or a truck without a trailer) Warn about low bridges and roads closed to trucks or trailers on the planned route in the US and Canada; never claim a route is clear. Research and data sources: docs/TRUCK_ROUTES_AND_WIND.md.
77. [ ] **DEF (diesel exhaust fluid) in trip cost.** The driver enters their DEF usage rate (and tank size / last fill); the trip estimates DEF used, its cost, and whether it needs a refill, preferably at a diesel stop already planned. Depends on enough per-station prices. Found 2026-12-21: pilotcompany.com/fuel-prices lists DEF per store (823 U.S. stores: median $4.899, middle 80% $4.599 to $4.899), so plan by need, not by price. Still open: Love's and TA/Petro sources, and Pilot's terms of use. Never invent a price. **Owner 2026-12-22: go without DEF prices for now** (Pilot needs written permission; Love's, TA/Petro and Road Ranger don't allow it), so show gallons and refill stops, no cost.

### Tires and trailers

38. [ ] **More succinct AI responses.** Make the larger model's responses shorter and easier to scan while preserving essential facts, affected tires and important safety information.

9. [ ] **Tire dry-rot and aging information screen.** Cover sidewall cracking/dry rot, age-related rubber hardening and reduced grip even when tread remains, date-code reading, inspection and tire-maker age/replacement guidance. Keep age/condition separate from the generalized tread estimate; research the guidance before writing the screen.

### Route hazards and climate

62. [ ] **Rest-stop temperature filters.** Let users set upper and lower temperatures and how long a stay may remain above or below each threshold. Evaluate the actual stay window, show forecast freshness and missing coverage, and explain exclusions. Reuse rest-weather providers and coordinate with item 61.

47. [ ] **Redesign hazard warning menus with animations.** Use concise, focused animations to make each hazard and its vehicle-specific consequences understandable without a text wall. Preserve accessible text, reduced-motion support and explicit acknowledgment where required.

59. [ ] **Campsite / rest-stop map mode.** Add a map mode (beside gas / EV / H₂) that shows stored and searched rest places (campgrounds, rest areas, services) instead of fuel stations, with their source, checkable price and amenities, and lets you plan a route between them (pick places as start, stops or destination). Reuse the rest inventories and the same price/amenity filters; no automatic searches on open.

### Vehicle images

11. [ ] **Scenic backgrounds.** Let users place their recreated car image into licensed environments inspired by the idea of Gran Turismo Scapes, without using its assets. Design background selection, placement/compositing and required attribution.
12. [ ] **Richer optional doodles.** Consider more wheel detail, roof racks and two-tone paint. This is an existing enhancement idea, not a replacement for vehicle photos.

### Discounts and trip optimization

53. [ ] **Validate traffic forecasts and energy estimates.** Google future numeric profiles, shared forecasts and default-off HERE traffic shipped in284–287;288 adds earlier departures within a whole-trip delay allowance. Validate dense-city road/direction matching, phone verification recovery, forecast accuracy, quota/cache behavior and stop-aware timing against real trips. Calibrate congestion energy with item50; retain uncertainty for unmatched roads. See [TRAFFIC_BROAD_IMPLEMENTATION.md](docs/TRAFFIC_BROAD_IMPLEMENTATION.md).

55. [ ] **Improve rest-place coverage and media.** 303 adds structured Recreation.gov facility/site/rate/calendar checks, source-specific filters and direct website/Maps-pin links. Validate phone coverage, unfamiliar hours/fees/notices and source changes; see docs/RECREATION_DATA.md.  Persistent NTAD/OSM/RIDB inventory, filtered RV Parky/Campendium handoffs and user-approved rests have shipped.289 uses per-leg directories with external matched Maps pages, source labels and editable fallbacks. Expand current state DOT closures, component-specific hours and trustworthy on-site facilities; validate photo matching/coverage and official-media reuse rights. Validate FreeCampsites area search and remaining provider adapters without silently dropping user filters. Ignore RV Parky reviews/stars; exclude iOverlander. See [CAMPSITE_FILTERS.md](docs/CAMPSITE_FILTERS.md) and [TRAFFIC_BROAD_IMPLEMENTATION.md](docs/TRAFFIC_BROAD_IMPLEMENTATION.md).

56. [ ] **Validate rest-aware timing on real trips.** Rest-site selection, five-minute checked departure suggestions, approval, routing and downstream hazard/energy/arrival revalidation have shipped. Check multi-leg/round-trip waits, charging overlap, stay restrictions and local clock/hours behavior on phones; verify no missing forecast is treated as clear traffic. Check288 earlier-departure tolerance across the whole itinerary. Suggestions remain provisional and recommendations bounded rather than a proof of the global optimum. Related to53 and55.

52. [ ] **Clearer fossil-fuel speed guidance.** Review the gas/diesel speed graph using the EV distinction between lowest energy use, lowest trip cost and an energy/time balance. Show concise choices and their cost/time differences; do not call a percentage-based compromise the most efficient or a proven optimum. Retain per-road controls, speed caps and feasibility checks. Coordinate with energy-model validation (50).

### Onboarding and visual explanations

58. [ ] **Starter trip templates during onboarding.** Trip templates (0.0.641) already save and switch whole sets of trip settings. Remaining: offer a few ready-made starting templates during setup (such as Speed, Eco, Frugal and Relaxing), explain their practical tradeoffs visually, and keep every value editable afterwards.

46. [ ] **Simpler UI flow for everyday users.** Assume users will read very little: make the next action obvious, group related inputs where users expect them, and use concise labels, progressive disclosure and visual feedback instead of explanation walls. Validate common setup and trip tasks with people unfamiliar with Gasket.

57. [ ] **More intentional UI design after placement and flow are correct.** Once features are located in the right menus and the user flow works correctly, refine the app's visual hierarchy, spacing, typography, colors, controls and transitions into a cohesive design. Coordinate with item 46; establish the layout and flow before this visual design pass.

42. [ ] **Tire rules submenu and acknowledged issue alerts.** Put all tire configuration rules in a dedicated submenu instead of explaining every rule in a text wall. When a tire configuration issue occurs, show a compact, initially collapsed alert that expands to explain the specific problem and affected tires. Require the user to acknowledge that they understand the issue; do not treat dismissing it as acknowledgment. Keep this rules-based experience useful without the larger AI.
44. [ ] **How to read a tire size code.** An interactive lesson on a size like `265/45R21 101V`: tap each part (section width, aspect ratio, construction, rim diameter, load index, speed rating, and the DOT date code) to see it on an animated tire drawn to scale, with the app's character (item 45) standing beside it for size. Reach it from the tire size box's (?) and Tire details. Keep a short text explanation for accessibility.
45. [ ] **Design the app's character.** One recurring figure for the app's animations (tire lessons, help screens, onboarding, future explanations). Decide his look, proportions (a real adult height, so he works as a size reference), poses and expressions, and a style that fits the app in light and dark mode. Use the app's own artwork, not licensed or borrowed characters.
33. [ ] **More animated explanation menus.** Use short, focused animations or interactive demonstrations to explain concepts where they communicate more clearly than verbose text. Build on the existing animated tire explanations.
34. [ ] **Visual help behind question marks.** Let applicable (?) controls open video, image or animation explanations when those are more effective than text. Choose the format for the topic rather than using media everywhere; retain a concise accessible text explanation.

61. [ ] **Validate rest-weather providers on the phone.** WU is wired in (0.0.518: comfort, pollen, alerts, current air) with AccuWeather as the one fallback. Still to do: confirm real Android WU and AccuWeather replies (WU answered from the Linux desktop with a plain client), re-check WU pollen and alerts where a season or an active non-US alert makes them non-empty, and keep restriction cooldowns and explicit missing coverage. See [docs/WEATHER_SOURCES.md](docs/WEATHER_SOURCES.md).

## perf — measurements and efficiency

None open (16, 17 and 48 retired 2026-12-20; see RETIRED_WORK.md).

## chore — release, services and rights decisions

18. [ ] **Google data handling before broader distribution.** Recheck current terms and decide how saved Places/Routes answers, persistent station-price history, Google-derived data on the OSM map, and automated directions/station-page reads will be supported. Preserve the implementation inventory in [COMPLIANCE.md](COMPLIANCE.md), entries 1–3. This backlog does not resolve those questions.
19. [ ] **Direct website provider arrangements.** Review supported feeds/permission or an alternative workflow for Walmart, Murphy USA, ExxonMobil, Tire Rack and Brave Search, covering both tank and spare-tire answers. See compliance entries 4–8. Keep restrictions visible and do not bypass site checks.
20. [ ] **Vehicle-image rights for broader distribution.** Resolve NHTSA/EVOX image reuse, Fuel API licensing and any proposed keyless stock-photo source; retain per-photo Commons attribution and applicable image restrictions. See compliance entries 9–11.
21. [ ] **Data-service capacity and distribution model.** Decide whether personal-use service limits fit the intended audience. Recheck Open-Meteo's plan if use becomes commercial and choose hosted/regional OSM data if public Overpass cannot support the audience. No service purchase is authorized merely by this task.
23. [ ] **Beta release setup — later milestone.** Set up the proposed beta/RC version naming and distribution process when a beta candidate is ready; keep Android version codes increasing.
