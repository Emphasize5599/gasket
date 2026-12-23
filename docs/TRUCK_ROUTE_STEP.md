# Truck routes on the Route step

Design, 2026-12-22, written before the code. Decided by the owner: for a rig that needs a truck route, the whole trip is planned on
truck roads from the start. Before this, the truck route was made on Departure from a plan that used car roads.

Status: **design; see "What is built" at the end.** Router: Valhalla on the driver's Umbrel ([VALHALLA_UMBREL.md](VALHALLA_UMBREL.md)).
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
      truck: { v, sig, hasToll, low:[…], unsure:[…], avoided:[…], local, hours, accessMi, shape } }

- `duration` is the truck's own time without traffic (posted limits, state truck limits, the driver's top speed; truckdrive.js).
- `steps` are the roads joined by name and speed, so fuel use and speed limits see each stretch's real speed.
- `truck.sig` is a fingerprint of everything that changes the roads: height, width, length, weight, hazmat, top speed, toll choice.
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

**Tolls.** Toll choice and limits work as now. A truck route with tolls has an amount only if the driver typed one for that route; otherwise it
says "truck toll not known", is refused when a limit is set, and no car price is shown.

**Hazards.** Weather and departure times follow from the route's shape. Above the weather is a card for the chosen route: bridges listed too
low that it probably goes under, bridges near it, bridges it was kept off, and bans by hour. The list takes any kind of bridge, so railroad bridges of
unknown height can be added without a new place for them.

**Stops.** No change: stations, detours, fuel and range read the route's model.

**Departure.** For each fuel leg the line is: a stretch from the last stop back to the planned road, the planned road, a stretch to the fuel stop.
The router is asked only for the stretches. The leg is then matched in Google Maps as before (9 added stops per link). If Google can't
be made to follow the planned road, another truck road is tried, and the page says the link leaves the planned route.
The plan's detour miles are estimates; the links' are measured. When they differ by more than 2 miles or 3% on a leg, or the leg no longer
fits the range, the page says so with both numbers and offers Update plan, which puts the measured detours in and plans again.

## Departure times and bans by hour

A ban is looked for only by asking the router with a time. Requests are limited like this:

1. Routes are asked for with the departure time set when they're found.
2. A time window doesn't ask per hour. Its hours are compared on the same roads (weather and traffic only).
3. When a departure is chosen or changed, the chosen route gets one check per stretch: the router is asked for the same road twice,
   with and without the time. Different answers mean a ban is in the way. The answer without a time is kept, so another hour costs one request.
4. Answers are kept by route, weekday and hour. The same hour isn't asked again.
5. Each fuel leg is checked again at its own start time when the links are made.

A ban found means: the page names the stretch and hour, and offers new routes for that time. It doesn't change the plan by itself.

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
| 5 | A ban is checked for the start of a stretch, not for each hour along it. Fuel legs are checked again at their own start | `hours` in truckroads.js |
| 6 | The line joins the planned road up to 3 miles from a fuel stop | `JOIN_MI` in truckroute.js |
| 7 | A difference under 2 miles and 3% doesn't matter if the leg still fits the range | `MATTERS` in truckroute.js |
| 8 | "Avoid highways" and "avoid ferries" are car settings; the truck router isn't given them, and the page says so when they're on | `truckOn` card in tripui.js |
| 9 | Old trips keep their car roads until planned again | `openSaved` in tripui.js |

## What truck toll prices would need (not built)

HERE's routing takes the axle count, trailer count and trailer axles, and prices a road held by points along it (tolls.js already does this for a car with a trailer).
For trucks it also needs truck mode, gross weight, height, a tax or emission class where a toll road uses one, and the pass (E-ZPass and others change
the price). Gasket has axles and trailers from Garage, and the weight. Still to find out: whether truck mode is in the free plan, and how
often its road matches ours within the 3% now required.
