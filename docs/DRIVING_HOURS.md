# Truck drivers' driving hours (US freight)

Trips for a vehicle on the freight rules are planned within the driver's legal hours: 10-hour stops, 30-minute breaks, a backup
for each 10-hour stop, and the hours left at every stop.

**This is a plan, not a log.** The driver keeps their own log. Gasket doesn't track or record hours, and there is no live clock.
The hours left are typed in for each trip.

## Where things are

| File | What it does |
|---|---|
| `assets/web/drivinghours.js` | The clocks, the choice of stops, which places suit a truck, and the time-window calendar's version. No page code; it also runs in Node. |
| `assets/web/drivinghoursui.js` | The Garage choice, the hours-left form in Timing, the Driving hours card in Stops and Departure, and adding the stops to the trip. |
| `assets/web/tripui.js` (`hoursUI`) | What the trip planner lends to the page part. |
| `assets/web/windowschedule.js` (`restParts`, `plannedTimeline`) | With time windows, `leg.hours` puts the stops into the same timeline as daytime and nightly rests. |
| `assets/web/trip.js` (`stopDelay`) | `opts.holds` makes a fuel stop last 30 minutes so it counts as the break. |
| `tests/driving-hours.test.js`, `tests/driving-hours-ui.test.js` | The clocks; the pages at 320 and 448 px. |

The stops become ordinary rest stops in the trip (`rest.hours` holds the kind and the backup), so routing, fuel, weather and
hazards treat them like any other rest.

With the rules off, no hours are asked for, no places are searched, `opts.holds` is never set and `leg.hours` is null.

## The rules used

Read on 2026-12-25 in the eCFR, 49 CFR part 395, up to date as of 2026-12-22.

- **395.3(a)(1)**: driving starts only after 10 hours off duty in a row.
- **395.3(a)(2)**: no driving after 14 hours in a row since coming on duty. Breaks, fueling and loading don't pause it.
- **395.3(a)(3)(i)**: at most 11 hours of driving in that time.
- **395.3(a)(3)(ii)**: no driving once more than 8 hours of driving have passed without at least 30 minutes in a row not driving.
  Off duty, sleeper berth and on-duty work that isn't driving all count.
- **395.3(b), (c)**: 60 hours in 7 days or 70 hours in 8 days, and the 34-hour restart. **Not calculated.** The app warns about
  them wherever it shows hours left.

The limits stop *driving*, not work. A driver may still unload after hour 14, so a delivery is only called late when the arrival is
late.

### Seen only in search summaries, not read

FMCSA's own pages refused automated reading, so check these before relying on them:

- FAQ 17 (2020): fueling can count toward the 30-minute break if it is 30 minutes in a row.
  <https://www.fmcsa.dot.gov/sites/fmcsa.dot.gov/files/2020-11/FMCSA-HOS-2020-395-FAQ17.pdf>
- Pilot programs for split duty and for 6/4 and 5/5 sleeper splits: not started; comments closed 2026-12-07.
  <https://www.fmcsa.dot.gov/regulations/hours-of-service>
- Personal conveyance to the nearest safe parking. Gasket doesn't plan on it.
  <https://www.fmcsa.dot.gov/regulations/hours-service/personal-conveyance>

## How the stops are chosen

1. Follow the trip in order (driving, fuel, the trip's own stops and rests) until a clock would run out.
2. If only the break is due, use the latest fuel stop that solves it and make it 30 minutes long. Otherwise add a 30-minute stop at
   a suitable place.
3. If driving or the shift runs out, the **main stop** is the last suitable place with the margin to spare, detour included. If no
   place leaves the margin, it is the latest legal one, and the card says so.
4. The **backup** is the place closest to 30 to 60 minutes before the main stop. If there is none in that range, the nearest
   suitable earlier place is used and the card says so. If there is none at all, it says that.
5. If there is no legal place, planning stops there and the card says where the hours run out. Gasket never plans past a limit.
6. **Add these stops** (or Next on Stops) reads traffic for those hours, places the stops again, adds them and plans fuel again. It
   does this at most three times, then says the plan doesn't fit.

Drive times are the ones the trip uses. On truck roads a stretch never takes less than the truck router's own time, even when the
traffic forecast, which is for cars, is faster (`traffic.js`, `overlay`).

## Assumptions

Unless another file is named, these are in `assets/web/drivinghours.js`.

| # | Assumption | Where to change it |
|---|---|---|
| 1 | 15 minutes to spare at the main stop. The driver can change it in Timing; it is saved on the vehicle. | `MARGIN` |
| 2 | 15 minutes of checks before driving after 10 hours off. They use the shift, so "fresh" is 13 h 45 min of shift, and a 10-hour stop lasts 10 h 15 min. The driver can change it in Timing. | `CHECK`, `full` |
| 3 | Typed hours are what is left at the moment of leaving. | `start` |
| 4 | Hours belong to one vehicle, start, end and departure day. If any of them changes, they are asked for again. | `key` in `drivinghoursui.js` |
| 5 | A semi is on the freight rules. Box trucks, commercial pickups and vans, and pickups or duallies with a trailer are asked, unless the whole rig is known to weigh under 10,001 lb. Motorhomes, buses and everything else are off. | `rule` |
| 6 | Being asked doesn't block the trip. Without an answer the rules are off. A vehicle that is on the rules can't leave Timing until its hours are filled in. | `need`, `timingHtml` in `drivinghoursui.js` |
| 7 | The best backup is 30 to 60 minutes before the main stop. | `BACKUP` |
| 8 | A place known to take trucks is preferred to an unknown one reached up to 20 minutes later. | `SIMILAR` |
| 9 | If a legal place with less than the margin is over 60 minutes further on, the card mentions it. | `LATER` |
| 10 | Known to take trucks: named as a truck stop or a truck stop chain, a rest area with counted truck spaces, or marked as open to trucks. | `suits`, `CHAIN`, `STOP`, `truckStop` |
| 11 | Other rest areas and service stops are allowed, but labelled "truck parking not known". An unknown stay limit is labelled too. | `suits` |
| 12 | Never used: campgrounds, RV parks and stores that aren't truck stops, and places that are closed, private, closed to trucks or have no truck spaces. A place with a stay limit under 10 h 15 min isn't used for the 10 hours. | `suits`, `vehicleCheck` in `restplaces.js` |
| 13 | A place may be up to 3 miles from the route in a straight line. A rest area marked for the other direction is left out. | `NEAR`, `thisSide` |
| 14 | When a detour isn't known, the drive to a place is the straight line × 1.4 at 30 mph, plus a minute each way. Once the stop is added, the routed time is used. | `ACCESS` |
| 15 | Half of a detour is driven before the stop and half after. Driving to the pump isn't part of the break. | `walk` |
| 16 | A fuel stop takes the planner's own time: 3 minutes plus pumping at 8 gal/min. | `stopMinutes` in `tripui.js`, `serviceMinutes` in `trip.js` |
| 17 | A break isn't added if it would gain less than 30 minutes of driving. The 10-hour stop is taken instead. | `propose` |
| 18 | Waiting 10 hours or more at one of the trip's own stops counts as time off. That is only true if the driver is free of all work, and the card says so. | `off` in `context`, `drivinghoursui.js` |
| 19 | The stops are placed at most three times as traffic or the road to a stop changes. | `ROUNDS` |
| 20 | Leaving times are rounded up to 5 minutes. | `time` in `drivinghoursui.js` |
| 21 | With the rules on, 10-hour stops replace nightly rests in a time-window plan. Daytime rests stay. | `restParts` in `windowschedule.js` |
| 22 | While choosing hours in the calendar, later legs are drawn as if they start fresh. The checked plan carries the clocks from leg to leg. | `windowHours` in `drivinghoursui.js` |
| 23 | Alaska has its own limits (395.1(h)), so a trip through it gets no hours plan. | `alaska` in `drivinghoursui.js` |
| 24 | Places come from the government rest-area inventory, RV Parky, and truck stops among the trip's fuel stations. | `look`, `places` in `drivinghoursui.js` |

## Stricter than some drivers need

Some drivers have exceptions that Gasket doesn't apply, so their plan may be stricter than necessary: short-haul (395.1(e)),
the 16-hour day (395.1(o)), farm goods (395.1(k)), retail deliveries in December (395.1(f)) and two extra hours for unexpected bad
conditions (395.1(b)).

## What Gasket can't know

- Whether a lot is full. That is what the backup is for.
- The hours already used in the last 7 or 8 days.
- Often, whether a place limits how long a truck may stay.

## Later

- **Split sleeper time (next).** 395.1(g) allows 7 hours in the sleeper plus 2 hours off. It needs a second way to restart the
  clocks in `stopped`, and a new kind of stop in `propose`.
- **60/70 hours and the 34-hour restart.** One more clock in the state.
- **Buses.** A second rule set next to `freight` in `RULES`. The functions read `RULES.freight` directly today, so the rule set
  has to be passed in.
- Team driving, extra time for bad weather, Canada and Alaska.
