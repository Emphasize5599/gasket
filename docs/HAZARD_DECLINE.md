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

## No working A/C
Owner: "maybe we can add a broken ac auto decline section for hazards."

`hazardDecline.noAc = {on, maxF, kinds}`, missing until it is touched, which reads as off. It counts only while it is on **and** the
trip's vehicle has no working A/C (`Climate`: marked broken, or "No air conditioning fitted"). That is asked every time, so another
vehicle in a comparison, or A/C marked broken or fixed, changes the crossed-out times from the forecasts already read.

- **Temperature limit**: a time is crossed out when it feels hotter than the limit anywhere on the road, at the hour you'd be there.
  The reason gives the hottest such place: "No A/C: feels like 101°F near Amarillo".
- **Wet weather** (rain, thunderstorms, flooding, tropical storm) and **Fog**: with no A/C to dry the air, the windows fog up.
- Restoring, "Ignore within N miles", templates, saved and shared trips work as for the other kinds.
- Off, with a vehicle without A/C: one line above the departure times points to the setting. No pop-up.

**Where the numbers come from.** No new requests. A reading now keeps `temps` for each forecast point (up to 20 miles apart): air
temperature, feels-like, and the nearest town. Humidity and the town were already in the National Weather Service's answers and
were thrown away; Open-Meteo gets one more field in the same request. Checked on both services on 2026-12-23.

**Feels-like** is the National Weather Service heat index: air temperature and humidity, in the shade, light wind. It is never shown
below the air temperature, though the index can be in very dry air. The main formula was read at weather.gov/ama/heatindex, and
gives the safety page's own example (96°F, 65% → 121°F). NOAA's formula page refused to open, so the simple formula below 80°F and
the two humidity corrections are from general knowledge of that page and were not read again.

**Sun isn't in it.** NWS says full sun can add up to 15°F. The forecasts Gasket reads have no sunshine figure, and how much gets into
a moving car with open windows depends on the car, so the setting says this in words and leaves the margin to the limit you pick.

**The suggested limit, 85°F, is a judgement**, not an official figure for cars. NWS puts "Danger" at 103°F; 15°F of sun on 88°F in the
shade reaches it, and 85 is a little under that. It is also inside NWS "Caution" (80–90°F, fatigue with long exposure). Gasket's own
Heat hazard starts at 93°F of air temperature. This is a comfort and planning limit, not medical advice.

### Assumptions
1. Only above the limit counts; at it is fine. Compared in whole degrees, as shown. 50 to 120°F; empty means no limit.
2. A point stands for the road halfway to the next one, like the other hazards. One hot point is enough.
3. A missing temperature is neither hot nor cool: it doesn't cross the time out, and the time says "Temperature not checked" instead
   of looking clear. The same when humidity is missing between 80°F and the limit. Below 80°F humidity adds too little to matter.
4. Snow and ice aren't "wet weather" here: the heater dries cold air, and A/C mostly doesn't run near freezing.
5. A kind you already decline for every vehicle isn't named a second time for the A/C.
6. National Weather Service heat warnings aren't read for this; the temperatures are.
7. The town is the nearest one within 25 miles, only where the National Weather Service gave the forecast (about 6 days ahead);
   otherwise the mile. Grid squares saved before this version (kept 30 days) have no town yet.
8. An hour you approved can turn out over the limit at the real driving times, or after rests or a traffic refresh. It is asked
   again then, though no hazard changed. After you accept, those times count as restored.
9. It crosses out departure times, so it needs time windows. A trip with an exact departure time has none to cross out.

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
