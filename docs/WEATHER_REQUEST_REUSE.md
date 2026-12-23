# Weather screening request reuse (322)

## Evidence and cause

Use owner log gasket-log-2026-10-30-17-21-38.txt, not earlier incorrectly attached log. It contains multiple app versions; the latest321 run starts17:18Z. Six roads produce1188 route-hour readings.131 complete in25.7s, then149 by183.8s. Open-Meteo explicitly responds HTTP429; subsequent warning lines summarize15/16 suppressed failures per minute. This is real provider limiting. Exact request URLs are not in that log, so it cannot prove each distinct coordinate batch or whether the minute/hour/day/IP allowance caused the refusal. Code inspection shows fallback batches depend on which locations lack NWS coverage at that hour. URL-level failure/cache memoization therefore misses when the subset/grouping changes. Retrying each newly shaped refusal twice at2s/6s recreates the observed tail.

## Transport

WeatherNet handles request-shaped Open-Meteo forecast/air batches. Store each complete hourly series against provider/path + sorted non-coordinate/non-horizon parameters + exact requested coordinate + UTC query day + requested horizon. Never combine different models, variables or locations; never round beyond RouteWx’s existing precision. A larger saved horizon may satisfy a smaller query. Output preserves request order and duplicates. Concurrent overlapping batches reserve per-point flights, fetching only missing locations. Keep original observation age45min; import legacy exact responses with original age. Partial refusal retains already-known rows; missing rows remain missing, not benign weather. Missing shorter-horizon disk keys are memoized to prevent repeated bridge/disk work before using a hot larger horizon. Bounds:512 hot points,4096 indexed payload records,8192 remembered disk misses. Index flushes after2s/pagehide; eviction tombstones payloads. Clear-cache generation guards discard late old replies. Weather namespace remains Android cache; restart reuse works unless cleared/evicted. Full backups do not need these short-lived forecasts.

Global network concurrency8 remains. Open-Meteo reservations use estimated weighted locations (duration/variables/models) and app guard bands500/min4500/hour9000/day. This is a conservative local pacing estimate, not an authoritative bill/quota counter: other apps/devices behind the same public IP and requests outside this transport can still consume service allowance. Minute guard waits with visible countdown; hour/day guard returns explicit rate-limited coverage rather than waiting hours. A server429 stops immediate retries and applies a shared persisted cooldown across Open-Meteo weather/air endpoints. Native fetchJson preserves HTTP status, Retry-After and bounded Open-Meteo reason. Respect Retry-After; otherwise use reason-informed minute/hour/day cooldown with bounded escalation between separate refusal episodes. Parallel responses in the same episode do not multiply the delay. Normal transient503/network retries remain bounded. NWS is independent and cached forecasts remain eligible during Open-Meteo cooldown.

[Open-Meteo pricing](https://open-meteo.com/en/pricing) documents free limits600/min5000/hour10000/day and that larger requests count as multiple calls. Its definition and examples motivate weighted pacing, not the mistaken assumption that one HTTP batch equals one call. [Forecast documentation](https://open-meteo.com/en/docs) describes hourly forecast data and horizons. No alternate IP, identity, credential or restriction bypass is introduced.

## Route and diagnostics

RouteWx avoids air-quality requests beyond its5-day source horizon, and weather beyond the16-day maximum, measured from the UTC query day. These remain explicitly unavailable. Forecast gaps/AI/hazard-consent behavior from321 is preserved. Shared OM hourly objects reuse temperature-array conversion. Hourly start/end logs include total network/OM requests, new locations, point hits/shared flights, budget waits and429 counts. Rate-limit logs give provider group/retry time/limit category without coordinates. Manual Clear cache now includes wx.

## Validation

Deterministic synthetic replay:1188 distinct batch URLs over100 recurring locations ->8 network requests,100 newly fetched locations. This proves reuse for variable grouping; it is not a replay of unavailable raw URLs from the phone log or a physical-phone speed claim. Tests also cover persistent/restarted reuse and age expiry, models/horizons/day keys/order, coalescing, partial failures, Retry-After/recovery, cross-host cooldown, simultaneous429 episode handling, weighted pacing, transient retry and cache-clear races. Existing weather hazard, NWS geometry, hourly window, rest and vehicle-weather tests pass.

Phone checks: rerun the same long saved trip, compare hourly-start/end counters and elapsed time. Then reopen it without clearing cache. If Open-Meteo is still externally limited, progress should continue using NWS/saved data with honest coverage notes; no repeated8-second penalty for every different batch. A large truly fresh corridor may wait for the minute allowance; the status must say so. Inspect the new retry time/category to distinguish external minute/hour/day limits. No request-success or forecast-coverage guarantee is claimed until phone validation.

# Faster route weather (2026-12-23)

The owner: "the slowness was mainly routes and weather". routewx.js and weathernet.js were the same as in 0.0.661, so a route's weather didn't
get slower by itself; more and longer truck options ask for more. What a check took and why:

- 295 of 1,002 requests were warning outlines, nearly all for zones far from the road.
- Forecasts, air and warnings were read one after the other.
- Options that share a road read different spots on it, so little was reused.

## What changed

- **The same spots** (`roadPoints`, routewx.js): a spot already read that is on this road is used again. The wind for towing uses the same spots.
- **At the same time:** forecast, air and warnings. At most 8 requests at once to weather.gov, as before, and 4 to Open-Meteo.
- **Warnings:** an outline is downloaded only if the warning's county, and then the zone's own county, is near this road while the warning is on.
  Seven Maryland zones have an outline in a form (GeometryCollection) that couldn't be read, was never kept, and counted as an error. Now it's read.
- **Kept short** (`slim`): forecasts and outlines are cut to what is read before they're stored.
- **Log:** each route check logs its time, and per source its milliseconds and how many answers were sent, saved or shared. Coordinates aren't logged.

## Before and after

Real truck routes, Little Rock to Hartford and back, 3 options each (1,377 to 1,425 miles), on a PC, live, 2026-12-23. "MB" is text after
decompression, then what was sent. Before and after ran within ten minutes of each other. weather.gov's own speed varies: earlier runs of the
old version took 58 to 100 seconds, so compare the requests first.

| | Requests | MB of text / sent | Seconds |
|---|---|---|---|
| First check, before | 1,002 | 71.3 / 3.7 | 62 |
| First check, after | 531 | 43.2 / 2.1 | 33 |
| Again within 10 minutes, before | 0 | 0 | 0.7 |
| Again within 10 minutes, after | 0 | 0 | 0.5 |
| Forecasts expired, before | 290 | 44.7 / 1.5 | not comparable (it waited for Open-Meteo's allowance) |
| Forecasts expired, after | 190 | 28.4 / 1.0 | 2.9 |

**The same hazards:** both versions were run on one saved set of answers. All 61 weather service warnings were kept, except that two one-mile
"area unverified" flood watches turned out not to touch the road, and one unverified watch became two exact stretches. Forecast stretches start and end a few miles
differently, because the spots differ. In a 20-mile sample a small patch can fall between spots either way: the new spots missed one patch of
heavy rain near Hartford (shown as rain) and found ice and a windy stretch the old ones missed.

## Assumptions

| # | Assumption | If it's wrong | Where |
|---|---|---|---|
| W1 | A spot within half a mile of the road has the road's weather. weather.gov's squares are 1.6 miles wide, coarser than that, in mountains too | the wrong side of a ridge | `SPOT_MI`, routewx.js |
| W2 | Spots are at most 20 miles apart, as before; more over 2,400 miles | small patches are missed | `GAP_MI`, same |
| W3 | Spots are remembered 30 days, the newest 2,000. "Clear cache" forgets them | - | `SPOT_MS`, `SPOT_KEEP`, same |
| W4 | A warning's outline lies within its own counties, give or take 6 miles | a warning at the edge is missed | `COUNTY_PAD`, same |
| W5 | A zone named after a county is in it. Checked on 295 zones: 279 had such a name and none reached over 0.08 degrees past the county's box | same; the pad is 0.15 | `ZONE_PAD`, `zoneCounties`, same |
| W6 | The zone list is worth asking from 4 zones per state | a few more or fewer requests | `ZONE_FEW`, same |
