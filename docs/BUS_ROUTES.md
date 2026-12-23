# Bus routes

A bus (Garage: Commercial, kind Bus) is routed in Valhalla's `bus` mode. Before, it was routed as a truck. Every answer is
checked, because bus mode alone would open parkways that ban buses, and transit busways.

Code: `truckroute.js` (`BUS`, `ASSUME_BUS`, `busIo`, `busWords`), `truckrouteui.js` (`isBus`, `BUS_SLOW`), `truckroads.js`
(`BUS_BANS`). Tests: `bus-route`, `bus-route-ui`.

## What the shipped Valhalla does (3.9.3, read in its source on 2026-12-23)

`BusCost` extends `AutoCost` with bus access (`src/sif/autocost.cc`). `AutoCost::ModeSpecificAllowed` checks height, width, length
and weight, and the map builder (`src/mjolnir/pbfgraphparser.cc`) stores all four limits for buses as well as trucks. The
limits `truck-limits.lua` and `bans.js` add for weight and length also apply to a bus.

Lost compared with truck mode: roads marked `hgv=no`, truck bans by hour, hazmat, and axle limits. The first is put back where
it matters (below). The second doesn't bind a bus. A bus carrying hazmat stays in truck mode. **Axle limits are not checked.**

## How a route is found

1. Ask in bus mode, with the bus's four sizes.
2. Follow the answer with a car (`edge_walk`). If a car can't, it uses a busway or bus gate: those roads are left out and it is
   asked again, up to 3 times. A stop the router put on a bus-only road is moved to the street beside it.
3. For stretches on parkways and freeways, ask which of those roads a truck of the same size may use (`map_snap`). If 0.1 mi
   or more is closed to trucks, the route isn't used.
4. When a route fails, can't be checked, or doesn't exist, use the truck route for a vehicle of the bus's size. It uses neither
   busways nor roads closed to trucks.

The map on the Umbrel doesn't need rebuilding, and neither Umbrel app needs an update. An ordinary route costs one more question,
plus one for each group of parkway or freeway stretches.

## Truck and bus compared

Public Valhalla server, 2026-12-23, a bus 12 ft tall with the assumed sizes. Times are the router's own. "Gasket" is after the checks.

| Trip | Truck | Bus mode alone | Gasket |
|---|---|---|---|
| White Plains to the Bronx, NY | 16.0 mi, 35 min | 16.4 mi, 33 min | truck route (uses a closed road) |
| Fort Lee, NJ to Nanuet, NY | 25.5 mi, 46 min | 20.9 mi, 27 min, Palisades Parkway | truck route |
| Hawthorne to Poughkeepsie, NY | 57.4 mi, 81 min | 56.8 mi, 72 min, Taconic Parkway | truck route |
| Laurel, MD to Washington, DC | 19.5 mi, 44 min | 16.2 mi, 35 min, B-W Parkway | truck route |
| Paramus to Clark, NJ | 32.7 mi, 53 min | 34.7 mi, 53 min | truck route (uses a closed road) |
| Chicago lakefront | 16.4 mi, 35 min | 14.8 mi, 21 min, US 41 | truck route |
| Greenwich to Trumbull, CT | 38.1 mi, 52 min | the same, I-95 | bus route |
| Mineola to Commack, NY | 23.9 mi, 38 min | 23.9 mi, 36 min, I-495 | bus route |
| St Paul, MN | 11.6 mi, 16 min | 7.7 mi, 12 min, I-35E | bus route |
| Little Rock to Memphis | 138.2 mi, 140 min | 137.4 mi, 133 min | bus route |
| Amarillo to Colorado Springs | 364.3 mi, 359 min | 364.3 mi, 357 min | bus route |
| Pittsburgh, stop beside the East Busway | no route | 5.7 mi, onto the busway | bus route, 5.5 mi, stop on the street |
| Miami, along the busway | 7.9 mi, 14 min | the same, US 1 | bus route |

More trips beside the Merritt, Hutchinson River and Saw Mill parkways, with a 12 ft and a 7 ft bus: bus mode took the Hutchinson
only for the 7 ft bus, and the check replaced it (6.2 mi became 5.4 mi, 3 minutes slower). It never took the Merritt or the Saw Mill, so
those trips don't show the check working there.

## Assumptions

1. **A parkway or freeway closed to trucks is closed to buses too.** New York bans buses on its state parkways
   ([NYSDOT](https://dot.ny.gov/divisions/operations/traffic/tsmo/parkways)), and the Park Service bans them on the
   Baltimore-Washington Parkway ([NPS](https://www.nps.gov/nace/learn/news/safety-improvements-on-the-baltimore-washington-parkway.htm)).
   Some such roads do allow buses, and then the bus gets a slower route. Chicago's lakefront US 41 and the Garden State Parkway may be
   examples; their bus rules weren't confirmed. "Parkway" is any road with Parkway or Pkwy in its name; "freeway" is
   OpenStreetMap's motorway or trunk. Change: `maybeClosed`.
2. **An interstate closed to trucks is open to buses** (I-35E in St Paul). Change: `maybeClosed`.
3. **Other streets closed to trucks are open to buses.** Most "no trucks" signs are about trucks. OpenStreetMap's own bus bans are obeyed.
4. **No bus-only road may be used**, because a coach or school bus often can't. A transit bus loses its busways. A bus lane beside
   ordinary lanes is part of an ordinary road and doesn't matter.
5. **0.1 mi of closed road** makes a route unusable. Less is a crossing or a map error. Change: `BUS.closedMi`.
6. **Sizes not entered: 45 ft long, 8 ft 6 in wide, 54,000 lb**, a full-size coach with three axles. A 60 ft articulated bus must
   enter its length. Height is never assumed. Change: `ASSUME_BUS`.
7. **A bus towing a trailer gets truck routes, as before**, with 70 ft and 80,000 lb assumed. It is longer than a bus, and
   some states treat it as a truck.
8. **Low bridges and railroad bridges** are checked exactly as for a truck. They depend on height only.
9. **Lower truck speed limits** aren't used for a bus in Arizona, California, Michigan, Montana and Washington. Their laws, read
   2026-12-23, name trucks or leave buses out (ARS 28-709, CVC 22406, MCL 257.627, MCA 61-8-312, RCW 46.61.410). A school bus has
   a lower limit in California and Michigan that isn't applied. Oregon's is kept because it covers several kinds of bus (ORS
   811.111). Indiana's and Arkansas's are kept because their laws couldn't be read. Change: `BUS_SLOW`.
10. **Tolls:** no bus price is known, so a toll is shown without one, and a toll limit that needs a price can't be met.
11. **Mileage, hills and wind** still treat a bus as a straight truck (`largeVehicle: 'straight'`). Nothing changed there.

## Saved buses and trips

A bus saved by 0.0.671 switches by itself: the mode comes from `useKind`. Its saved truck routes no longer fit and are asked for
again. Motorhomes, box trucks, semis and towing rigs keep their questions, saved routes and words.

The log line "Bus roads found" has `bus: {bus, truck, why}`: how many answers came from each mode, and why truck roads were used
(`closed-to-trucks`, `bus-only`, `unchecked`, `no-route`).

## Not checked

- The owner's Umbrel and a phone. The Umbrel's map has truck bans the public server may not have.
- How long the extra questions take on the Umbrel.
- Trips over 621 mi: the public server won't check them. The Umbrel app sets a higher limit.
- Real bus rules on each parkway.
