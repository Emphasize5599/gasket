# Truck routes on the Route step

Design, 2026-12-22, written before the code and corrected to match it. Decided by the owner: for a rig that needs a truck route, the whole trip is planned on
truck roads from the start. Before this, the truck route was made on Departure from a plan that used car roads.

Status: **built on trips/truck-route-step; see "What is built" at the end.** Router: Valhalla on the driver's Umbrel ([VALHALLA_UMBREL.md](VALHALLA_UMBREL.md)).
Leg planning, bridges and drive times: [TRUCK_ROUTES_AND_WIND.md](TRUCK_ROUTES_AND_WIND.md). Towing mileage: [TOWING_RANGE.md](TOWING_RANGE.md).

## In short

1. **Route** asks the Umbrel for truck routes between the trip's own stops. Each answer becomes a route in the shape Google's have, with a
   `truck` part. Everything after it (weather, stations, fuel, rests, traffic, saving) uses that shape already.
2. **One check decides if a route may be used:** `TruckRoads.fits(raw, want)`. A truck route fits only the exact rig it was made for. A car
   route fits a rig that needs a truck route only when the driver chose car routes for this trip.
3. **Hazards** also shows possible low bridges and truck bans by hour.
4. **Departure** builds the Google Maps links along the planned roads. Only the short stretches to and from fuel stops are new.
5. **Nothing falls back to a car route by itself.**

## The route shape

    { description, distanceMeters, duration, polyline:{encodedPolyline}, legs:[{distanceMeters, duration, steps:[…]}],
      truck: { v, sig, hasToll, likely:[…], unsure:[…], avoided:[…], checked, listDate, local, topMph, needIn, accessMi, shape, heights } }

- `duration` is the truck's own time without traffic (posted limits, state truck limits, the driver's top speed; truckdrive.js).
- `steps` are the roads joined by name and speed, so fuel use and speed limits see each stretch's real speed.
- `truck.sig` is a fingerprint of everything that changes the roads: height, width, length, weight, hazmat, toll choice.
  The driver's top speed isn't in it: it changes the time, not the roads. `truck.topMph` keeps the one used, and Departure says when it has changed.
- `truck.shape` keeps the line at the router's own precision for the later checks.

Why this and not a separate truck planner: T.buildRoute and every later step need no special case, and a missed special case can't
quietly use car roads. The check in 2 runs again right before planning, as the towing check does.

## Step by step

**Route.** The card has two choices, Truck routes and Car routes. Truck is the default for a rig that needs it. Car routes carry a red note on
Route, Hazards and Departure: "Not checked for your rig." The choice belongs to the trip (`trip.truckRoads`: absent = truck, 'car').
Each stretch between two stops gets the best route and up to two real alternatives. Routes that are nearly the same are listed once.

**When it can't.** The Route step says which, and offers Try again and Use car routes:

| What happened | What it says |
|---|---|
| No height for the rig | Add your rig's height first |
| Companion not set up / app not installed / no map / map being built | The same words as the truck page has now |
| Umbrel not reachable | Your Umbrel didn't answer |
| The trip leaves the installed map | The truck map doesn't cover this trip |
| No truck route / only with tolls / toll limit / closed at that hour / low bridge in the only way | That, for the stretch it concerns |

**Tolls.** Toll choice and limits work as now. A truck route with tolls has an amount only if the driver typed one or HERE priced it for this truck (below); otherwise it
says "truck toll not known", is refused when a limit is set, and no car price is shown.

**Hazards.** Weather and departure times follow from the route's shape. Above the weather is a card for the chosen route: bridges listed too
low that it probably goes under, bridges near it, bridges it was kept off, and bans by hour. The list takes any kind of bridge, so railroad bridges of
unknown height can be added without a new place for them. If the roads can't be read back (asked twice), a bridge the route goes under can't be told from one
beside it, so the card says in red that low bridges weren't checked.

**Stops.** No change: stations, detours, fuel and range read the route's model.

**Departure.** For each fuel leg the line is: a stretch from the last stop back to the planned road, the planned road, a stretch to the fuel stop.
The router is asked only for the stretches. The leg is then matched in Google Maps as before (9 added stops per link). If Google can't
be made to follow the planned road, the page asks the router for another truck road, as before, and says the link leaves the planned route.
The plan's detour miles are estimates; the links' are measured. When they differ by more than 2 miles or 3% on a leg, or the leg no longer
fits the range, the page says so with both numbers and offers Update plan, which puts the measured detours in and plans again.

## Departure times and bans by hour

A ban is looked for only by asking the router with a time. Requests are limited like this:

1. Routes are asked for **without** a time: Timing comes after Route, so there is no hour yet.
2. Hazards checks only the route picked, once a departure is set: for each stretch, its roads are read back and one route is asked for at that hour. If the answer
   keeps to the route, nothing is shut and that is all. If it differs, a second question without the time tells a ban from the router's own preference.
3. Answers are kept in memory by route, weekday and hour. The same hour isn't asked again.
4. A time window asks nothing for its hours. Hazards says the fuel legs are checked on Departure.
5. Each fuel leg is checked at its own start time when the links are made.
6. "Find routes for that time" asks for the routes again, that once with the departure time.

A ban found means: the page names the hour (and the stretch, on a longer trip), and offers new routes for that time. It doesn't change the plan by itself.

## Changes to the rig, and saved trips

- Another vehicle, hooking or unhooking, a new size, weight or toll choice: the routes no longer fit, so they're dropped with the plan, and the Route
  step asks for new ones. This is checked when Garage changes, when a trip opens, and right before planning.
- Trips saved before this, for a rig that needs a truck route, have car routes. They still open and show their old plan, marked "planned on
  car roads". Planning again asks for truck routes. The driver isn't made to replan.
- A saved trip for the same places is reused only when its routes fit.
- Templates never hold routes. The Truck or Car choice isn't part of a template.
- Vehicle comparison: each vehicle needs routes that fit it.
- Rest stops: the stretches to and from a rest are truck routes too.
- Price rerouting compares only routes that fit.

## Assumptions

Ours unless a source is named. The last column is where to change each.

| # | Assumption | Where |
|---|---|---|
| 1 | Only gas and diesel vehicles, as on the truck page before | `truckOn` in tripui.js |
| 2 | Any change to a size in the fingerprint needs new routes, even a smaller rig | `sig` in truckroads.js |
| 3 | At most 3 routes per stretch | `MOST` in truckroads.js |
| 4 | In traffic, a stretch takes the longer of the truck's own time and Google's forecast for a car. On fast roads that slightly understates delay | `overlay` in traffic.js |
| 5 | A ban is checked for the start of a stretch, not for each hour along it. Fuel legs are checked again at their own start | `hours` in truckroute.js |
| 6 | The planned road is left and joined again at most 3 miles from a fuel stop | `joinMi` in truckroute.js |
| 7 | A leg's miles differ in a way that matters when they are over 2 miles apart, or over 3% apart and at least half a mile | `MATTERS` in truckroads.js |
| 8 | "Avoid highways" and "avoid ferries" are car settings; the truck router isn't given them, and the page says so when they're on | `truckOn` card in tripui.js |
| 9 | Old trips keep their car roads until planned again | `openSaved` in tripui.js |
| 10 | A leg's measured extra miles are split evenly between the fuel stops at its two ends | `detours` in truckroads.js |
| 11 | On truck roads, cruising speed keeps to the state's truck limit. The driver's own "over the limit" setting is added to it, as on any trip | `roadLimit` in tripui.js |
| 12 | A rest stop's way in and out is always routed for the truck, never pieced together from the car's way in | `restAddDraft` in tripui.js |
| 13 | "Car routes" is for one trip and one vehicle: not carried to a new trip, a template or another compared vehicle | `newTrip`, `compareSwitch` in tripui.js |
| 14 | A place known only by its address is looked up through Google's directions page first; its roads aren't used | `truckAlts` in tripui.js |
| 15 | Stations kept from before are matched to the new roads by where they are | `StationStore.routeRows` |

## Truck toll prices (0.0.691)

With a HERE key, `hereTolls` in tripui.js prices each truck route with tolls: truck mode, axles, gross weight, height and trailer from Garage, held to
our road by points along it. The price counts only when HERE's length is within 3% and its line runs along ours. No toll pass is asked for.
Not known yet, until a real answer is seen: whether truck mode is in the free plan, how often HERE's road matches, and whether HERE's axle count includes
the trailer's. Tolls that use an emission class aren't told one. A toll limit still refuses these routes at the Route step, before HERE is asked.

## Roads closed to trucks

Gasket Truck Routes 0.1.2 says with each route whether its map has the roads closed to trucks ([VALHALLA_UMBREL.md](VALHALLA_UMBREL.md),
`gasket.truckBans`). The app keeps that as `truck.bans = {state, date}`: checked, adding, not_checked, missing (no word of it: 0.1.1 or another server)
or old (a route saved before this). Anything but checked is a red note on Route, Hazards and the truck page, with what to do and Get routes again.
Checked gets one small line that says what is still not known. No page says a route has no closed roads.

| # | Assumption | Where |
|---|---|---|
| 16 | From best to worst: checked, adding, not_checked, missing, old. The worst counts, for a trip and for one search | `WORST` in truckroute.js |
| 17 | Every route answer in one search counts, those for routes not chosen too. An answer without a route says nothing | `route` in `session`, truckroute.js |
| 18 | A state the app doesn't know, or `gasket` without one, is not_checked | `bansOf` in truckroute.js |
| 19 | The page uses its own words for each state. The server's message isn't kept or shown | `BANS` in truckroads.js |
| 20 | When the plan's own roads are the worst, new links don't help, so the truck page offers new routes. When only the new stretches are, Find it again is enough | `bans.plan` in truckroute.js, `bansHtml` in truckrouteui.js |
| 21 | Get routes again asks for every stretch, those beside a rest stop too, and never takes them from a saved trip | `refreshRoutes` in tripui.js |
| 22 | The app doesn't watch for "adding" to finish. The driver asks again | `truckRefresh` in tripui.js |
| 23 | A saved trip isn't refreshed by itself, and an unchecked route can still be planned and driven, with the note | `truckBansHtml` in tripui.js |
| 24 | Back roads are OpenStreetMap's tertiary and smaller roads, and unpaved ones. A route counts as using them when it has 3 more miles than another one; less is just the way to a stop | `BACK`, `BACK_MORE` in truckroute.js |
| 25 | Such a route goes after the other one unless it saves the minutes chosen (10 unless changed), before traffic. Not when the other has more bridges that probably don't fit, or higher tolls while time isn't what matters most | `mainFirst` in truckroute.js |
| 26 | The automatic planner takes such a route only when no approved combination has fewer of them. A saved trip keeps its routes until you get them again. When the router offers only one route, it is used as it is | `backs` in tripui.js and truckroads.js |

## What is built

- **truckroads.js** (new, no page or network): the fingerprint, `fits`, the route shape, the planned roads for Departure, and how links and plan compare.
- **truckroute.js:** `tripRoads` (Route step), `hours` (one hour's check), and fuel legs that follow the planned roads (`guided`).
- **truckrouteui.js:** talks to the companion, words for each failure, and links against plan with Update plan.
- **tripui.js:** the Roads card, the Hazards card, dropping routes that no longer fit, and the check right before planning.
- **trip.js, traffic.js, tolls.js:** small changes: joined trips, never quicker than the truck's own time, "Truck toll not known".

Railroad bridges joined later the same day: `truck.rail` in the route shape, `TruckRoads.bridges(raw).rail` for the cards. The rule and its
assumptions are in [RAIL_BRIDGES.md](RAIL_BRIDGES.md).

Tests: truck-bans and truck-bans-ui (each state on all three pages), truck-roads (no page), truck-roads-ui (320 and 448 px, every failure, Route to links) and truck-roads-trips-ui (several stops, comparison,
rest stops, time window, new trip). They use a made-up road network and a made-up Umbrel.
