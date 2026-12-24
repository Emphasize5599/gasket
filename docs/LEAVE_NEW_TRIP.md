# Leaving from a stop makes a new trip

When you open a saved trip, Gasket asks where you are leaving from. The start needs nothing new. Any later destination makes a **new trip** from there, with the fuel level you give, and Gasket asks whether to keep or delete the old one. Keep is the default, and Cancel changes nothing.

`leavetrip.js` works out the new trip's stops and settings and touches nothing else. `askLeaving`, `askNewTrip` and `leaveFrom` in `tripui.js` do the asking, routing and saving. Tests: `leave-trip`, `leave-trip-ui`, `leave-trip-truck-ui`.

Before this, the same trip was planned from part-way (`trip.leaveFrom`, `startMi`). Its clock still started at the original start, so arrival times, windows and weather after the stop were off by the drive already behind.

## Order of work

1. The new stops and settings are built and their routes are fetched fresh, not from the 24-hour route cache.
2. The new trip is saved and read back.
3. Only then is the old trip deleted, if you chose that.

If any step fails, the old trip is put back on screen and its saved record is untouched. The new trip has its own entry in Recent trips. If the list of 25 is full, the oldest other trip makes room, never the one you kept.

## What carries over

Vehicle, hooked trailers, trip preferences (including what a template set), road type choice, and the later destinations with their arrival choice, extra miles, waits and time windows.

## What doesn't

Everything before the stop, and everything worked out for the old trip: plan, stations and prices, tank price, hazard answers and exclusions, road choices, truck detours, traffic, leg departures, reviewed times, battery start temperature and the old Maps link.

## Decisions

- **Round trips.** The way back ends at the original start (`trip.returnTo`), also after Round trip is turned off and on, and after sharing. Leaving from the last destination makes a one-way trip to the original start.
- **Departure.** The new trip leaves now, or within that stop's own leaving window if it isn't over.
- **Times already past.** Past windows, head-back times and rests are left out and listed for you. If the final arrival deadline has passed, Timing asks for a new one. A trip allowed to be in the past keeps its windows.
- **Later rests and hotels.** Kept, but when to leave each one must be worked out again (Calculate rest timing).
- **Daily driving limits.** Counted from zero, because the driving already done today isn't known. The popup says so when rests are on.
- **Settings kept by position.** Windows, time zones, EV charging, rest traffic minutes, skipped nights and repeated places move with their stop.
- **Plug-in hybrids.** The battery starts full only if you plug in at that stop, otherwise empty.
- **Name.** Made from the new places, like any trip.
- **Last stop before the end.** A two-place trip.
- **Demo.** There are demo vehicles but no demo trips. The vehicle's fuel level is updated with the level you give.
- **Sharing.** The new trip shares like any other.

## Older saved trips

`leaveFrom` in a saved trip is ignored and the question is asked again. Its place in the plan's identity key is kept as `null` (`plannedtrip.js`), so other plans saved earlier still match.
