# Automatic hazard decline and the Summary map's speed

Owner: "instead of automatic hazard approval, we should have automatic hazard decline. If a specific hazard is present on a
route at a given time, the time should be crossed out. Then if the user feels their times are too limited, they can scroll
through and see what they're okay with."

## How it works
- Settings → Trip → Automatic hazard decline: pick hazard kinds. `S.hazardDecline = {version:1, kinds:[], endMiles:0}`.
- `TimeWindows.declinedHazards(reading, rules, totalMi, kinds)` gives the hazards that cross a time out. The Summary map
  works it out from the forecast each time, so changing the setting changes the times; nothing is written for it.
- The route's tile says "Crossed out: Rain", and a line above the times names every hazard that crossed one out.
- `trip.hazardExclusions` holds your answers: `routeKey|depart` = Don't leave, `ok:routeKey|depart` = restored. A restored
  time isn't crossed out automatically again. One list, so saved trips, copies and new trips need no extra code, and an
  older Gasket ignores the `ok:` entries.
- Other hazards are reviewed as before. A time with an incomplete forecast isn't crossed out for that, and isn't shown as clear.
- After stops are planned (`windowConditions`), a picked hazard at the real driving times brings the time back crossed out.
  Restore it there, or leave it and it stays out.

## The old setting
`S.hourlyHazardApproval` listed kinds to let through: the opposite. It is never read as this setting; everyone starts with
nothing picked. Trip defaults, saved trips and shared `.gasket` files carry `hazardDecline`; the old key in one is ignored.
`approvalRules` / `autoAllowed` stay in timewindows.js only because `restCommit` calls them, and always answer no.

## "Near starts and destinations, within N miles"
Kept, as one number for all picked kinds: a picked hazard is ignored if all of it lies within N miles of a leg's start or end.
It still answers a real need (rain in your own town shouldn't cross out the whole morning). It starts at 0 (off), not the old
50: 50 would quietly ignore most of a short leg. The separate list of kinds for the ends is gone.

## Assumptions
1. A picked kind counts at any level and for any length of road.
2. A warning that isn't rated yet, or whose area couldn't be placed, counts. An unknown kind counts as Weather alert.
3. An exact forecast replaces the hourly one for that time. If the exact one is incomplete, both count.
4. Restoring a time covers every picked hazard there, also one that appears later. The separate check for extreme weather
   (tornado, flooding, tropical storm, severe warning) after planning still asks.
5. Don't leave on a restored time undoes the restore.
6. If all of a leg fits inside the end miles (twice N covers it), picked hazards on it are ignored.
7. A plan you already accepted (after rests or a traffic refresh) keeps its times; they count as restored.
8. While scrolling, the map may skip times it can't keep up with. Dragging to select still shows every time first.

## Speed
Suspected and measured: `quiet`, `legend` and `previewComprehensive` were cheap (under 0.5 ms). The cost was
`map.forecast` (redrawing every hazard with thousands of points, and placing labels) and building every route's hazard list
although the tiles were closed; each route's exact forecast repeated both.

Now: hazard lines keep only the points visible at the zoom, one line per kind; labels wait for a 140 ms pause; a hazard list is
built when its tile is open; exact forecasts that arrive together repaint once; and a scrolling map repaints only as often as
its last paint allows, always for the selected time.

6 routes × 120 times × 14 hazards, 6,000 points a route, desktop Edge slowed 4×, 412 px (not a phone):

| | Before | After |
|---|---|---|
| Flick through 60 times | 7.9 s | 1.3 s |
| Slowest 5% of frames, flick | 459 ms | 35 ms |
| Slowest 5% of frames, a time every 150 ms | 311 ms | 17 ms |
| One map repaint | 59–80 ms | 1–1.5 ms |
| Tasks over 50 ms (both runs) | 114 | 0 |
