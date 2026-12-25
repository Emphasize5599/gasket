# Truck routes on your Umbrel (Gasket Truck Routes)

A separate Umbrel app that runs [Valhalla](https://github.com/valhalla/valhalla), an open-source routing engine, so Gasket can ask for routes that fit your truck. It is separate from Gasket Companion, so its large map files and long installs can't disturb price reads. For testing.

The phone app has no truck route screen yet (2026-12-22): installing this now gets the map ready.

## Install

1. Update **Gasket Companion** to 0.1.21 or later. Your phone reaches truck routes through it.
2. In the Umbrel app store, open the Gasket community store and install **Gasket Truck Routes**.
3. Open it. **This Umbrel** shows its memory, processor and free disk.
4. Pick **Arkansas** and tap **Install**. This is a quick check. You can close the page while it works.
5. When it says truck routes are ready, install the area you need. A new area replaces the old one, which keeps working until the new one is ready.

Nothing is set up on the phone beyond the companion address and token you already use.

Pick one area that covers the whole trip. Areas can't be combined, so a trip from Arkansas to Pennsylvania needs **Whole US**. The page warns when an area looks too big for the Umbrel's memory or disk.

The app uses half the processor cores at low priority. It stops an install when the disk is nearly full or memory stays nearly used up for a minute. Map files are left out of Umbrel backups because they can be downloaded again. **Hill data** stores each road's steepness; the heights themselves are deleted afterwards.

## If your map was installed by an earlier version

**A map from 0.1.1 needs nothing from you.** When the updated app starts it adds the roads closed to trucks to the installed map. Nothing is downloaded and the map isn't built again; hill data stays. Truck routes keep working meanwhile, marked as not checked, and stop for a few seconds at the end. The app's page then says "Roads closed to trucks are checked". If it can't be done, the map is put back as it was and keeps working, and the page, the status and every route say those roads are not checked. Restarting the app tries again.

A map from 0.1.0 gets the same, but its travel times stay too long because it doesn't know which country and state its roads are in. That can only be fixed by installing it again: tap **Choose (your area) again** in the notice, then **Install**. The whole area is downloaded again (Arkansas about 101 MB). The old map keeps working meanwhile. Nothing reinstalls by itself.

### How the bans are added (`bans.js`)

- **The map file:** one tar with an index (which tile sits where) followed by the tiles. Valhalla 3.9 finds tiles only through the index. Changed copies of the affected tiles are added at the end of the file, then the index is pointed at them. The original tiles are never touched. A running Valhalla doesn't notice the added tiles, so it only has to stop for the last step, the index.
- **The list:** `bans.json` holds what `truck-limits.lua` adds, by OpenStreetMap way and direction. It is made by building the US and Canada's tagged roads twice, with and without our rules, and keeping the difference (`tools/valhalla-bans.sh`). The list of 2026-12-23 has 26,958 roads in 527 map tiles (1.4 MB). So both ways follow the same rules.
- **Long hops:** Valhalla also stores shortcuts over several roads. One that passes a banned road gets the same limits. One that passes a bridge whose limit was raised for tractor-trailers gets its weight limits worked out again from every road under it, however far it reaches. If those roads don't add up to the whole hop, its old lower limit stays.
- **If the full list can't be added:** the map is put back and only the limits are added, without raising any for tractor-trailers. No road is open then that the full list closes; tractor-trailers are only kept off more bridges. The roads closed to trucks are all in, so the state is `checked`, but `message` and `warning` say what is missing and name the roads. If that fails too, nothing is added and the state is `not_checked`.
- **Safety:** what is needed to undo it is saved first (`bans.undo.json`, in the map's folder). Before the switch everything is read back and compared, and the whole list is worked out a second time, which must find nothing left to do. If it does, the error names the roads and what was left. After it, Valhalla opens the map, and it must report a limit on up to five of the roads. Any failure restores the file byte for byte. If the app is cut off halfway, the next start restores it before Valhalla may open it, and begins again. If even that fails, no routes are given and the page says so. A newer list also starts from the original.
- **Refused:** another Valhalla version's map, an unexpected tile layout, an unreadable list, or less free disk space than the changed tiles of this map need (worked out before anything is written).
- **Canada maps without the bans** (0.1.1, or when adding them failed) and the public server read `delivery @ (hours)` backwards. With a departure time, a truck may use such a road during its delivery-only hours, is kept off it when it is open, and finds no route to a stop on it then. This affects about 300 main road segments, nearly all around Montreal, and no road of any size in the US.
- **Other delivery rules are ignored everywhere:** `delivery @ (axles>2)` or `(weight>32000lbs)`, without hours, isn't read by Valhalla or by our rules. About 700 US road segments have one, most of them in Delaware.
- **Limit:** the list goes by way number. A road that was split or redrawn in OpenStreetMap after your map's date can be missed until the next install.

Measured on GitHub's test machines (fast disk), maps installed with the published 0.1.1:

| Map | Roads on the list | Added to the map file | Time | Routes off |
| --- | --- | --- | --- | --- |
| New Mexico, 0.24 GB | 422 | 0.06 GB | under 2 s | not measured |
| US Northeast with hill data, 2.87 GB | 1,367 | 1.27 GB | 15 to 19 s | 7 s |

**Whole US with hill data (estimate, not measured):** about 5 to 6 GB added, from the 490 or so US tiles on the list at the 11 MB each that the Northeast's took. One to two minutes on a fast disk, about 5 on a slow one, with routes off for some seconds at the end.

Compared with a map built new with today's rules: the same limits on every road (4,883 and 143,795 roads with limits, 0 different) and on every long hop, and the same route for 448 and 912 test trips (through, delivery, pickup, at 08:00, long and by car). Six kills while the Northeast map was being written all ended in the same file after the next start.

### Tractor-trailer limits, and limits OpenStreetMap lacks (0.1.3)

**The problem.** Many bridges have one weight limit for single trucks and a higher one for tractor-trailers. The George Washington Bridge is tagged `maxweight=50000 lbs` and `maxweight:hgv_articulated=80000 lbs`. Valhalla reads only the first, so an 80,000 lb semi went by the Tappan Zee: 40.6 miles instead of 2.6.

**What is changed.** Valhalla has one weight limit per road, so:

| Vehicle | Limit it is held to | How |
| --- | --- | --- |
| Tractor with its trailer | the higher one | the road's weight limit for trucks is raised to it |
| Any other truck | the lower one | stored as a number of axles that stands for a weight (below) |
| Bus (bus mode), and all else | the lower one | the old weight limit stays for every mode but trucks |

*The number of axles:* Valhalla can refuse a road by axle count, and the only such limits on US roads are 2, 3 and 4. The numbers 5 to 20 are free. A road gets 5 plus the steps its lower limit reaches on a scale of 7, 10, 13, 15, 18, 20, 22, 25, 27, 29, 32, 36, 39 and 42 short tons. The gateway asks about a single truck with 6 plus the steps below its weight. So a single truck over the limit is always refused. A limit between two steps counts as the lower one: 24 tons is treated as 22. The scale is in `bans.js` and `truck-limits.lua`; a test keeps them the same.

*Who says what:* the phone sends `axle_count: 5` only for a semi with a trailer hooked up. The gateway fills in every truck request without `axle_count`. An older phone app therefore gets the same answers as before: everyone is held to the lower limit.

**The list** (`bans.json`, revision 2, now 3) has two new parts, made by `tools/valhalla-semi-limits.js`. After `tools/valhalla-bans.sh` makes a new list, run that tool again: it writes a new file without them.

- `semi`, from OpenStreetMap on 2026-12-23, US only: 2,238 roads with two weight limits, and 734 road pieces with a limit only for tractor-trailers. Read: `maxweight:hgv_articulated`, `maxweightrating:hgv_articulated`, `maxlength:hgv_articulated`, and `… @ (trailer)` in `maxweight:hgv:conditional` or `maxweight:conditional`. No width, height or axle load tag of this kind exists in the US. A limit is raised only where the map still has the value the list expects.
- `sourced`, from `tools/valhalla-sourced-limits.json`, which has the way ids:

| Road | Limit | Source, read 2026-12-23 |
| --- | --- | --- |
| CA 175, Hopland Grade, 5.4 miles east of US 101 to CA 29 | no vehicle or combination over 39 ft | [Caltrans](https://dot.ca.gov/programs/traffic-operations/legal-truck-access/restrict-list) |
| WY 22, Teton Pass, Wilson to the Idaho line | 60,000 lb at all times | [Wyoming Highway Patrol](https://whp.wyo.gov/commercial-carrier/mountain-road-information), also [WYDOT](https://wyoroad.info/highway/conditions/dist3.html) |

**Which map gets what:**

| Map installed with | Gets when the app starts |
| --- | --- |
| 0.1.1 or older | bans, `semi` and `sourced` |
| 0.1.2 | `semi` and `sourced` |
| 0.1.3 | `sourced`, and the lower limit back for buses. The map rules (`truck-limits.lua`) do the rest during the install |

The list is part of the app's image, so **the Umbrel app must be updated to 0.1.3**. Update the phone app too: the old one is safe but gains nothing. 0.1.2 would ignore the new parts. A map changed by 0.1.2 is put back first, then done again. Going back from 0.1.3 to 0.1.2 is not supported: 0.1.2 doesn't know the axle numbers and would hold single trucks to the higher limit.

**Assumptions, easy to change:**

1. Only a tractor with a trailer counts as a tractor-trailer. A pickup with a gooseneck, an RV with a trailer and a tractor on its own are held to the lower limit.
2. A length limit for tractor-trailers closes the road to every truck that long, because Valhalla has no second place for a length. This matters for 48 ft (386 road pieces, mostly North Carolina) and 30 ft (110).
3. In North Carolina the 48 ft probably means the trailer, not the whole truck. It is taken as tagged, so a semi with a 48 ft trailer is kept off too.
4. The limits from official pages have no exception for deliveries on the road itself.
5. Hopland Grade starts at the OpenStreetMap way that begins about 0.15 miles after the official milepost.
6. On a map installed with 0.1.3, a bridge tagged after the list was made lets a bus use the higher limit until the next list.

**Known, not corrected: buses on I-580 in Oakland.** Trucks over 4.5 tons are banned between San Leandro and Grand Avenue, but passenger buses and paratransit vehicles are exempt ([Caltrans](https://dot.ca.gov/programs/traffic-operations/legal-truck-access/restrict-list), read 2026-12-23). OpenStreetMap is right: `maxweight:hgv=4.5 st` is only for trucks. Our rules put it in Valhalla's field for every vehicle, so a coach goes by I-880: 14.7 miles instead of 10. Correcting it takes two changes: leave buses out of that limit on those 108 road pieces, and let the app's bus check use the road (it treats freeways closed to trucks as closed to buses, docs/BUS_ROUTES.md). Not done for every `maxweight:hgv` road, because many of those are weak bridges.

**Not covered: winter on Teton Pass.** No trailer of any kind is allowed from November 15 to April 1, and that can start earlier. Valhalla's timed closures apply to all trucks, so adding it would also stop box trucks and buses, which are allowed. It needs the phone app: leave the pass out (`exclude_locations`) for a rig with a trailer on those dates. Until then **an empty semi or a pickup with a trailer can still be sent over it in winter**. Drivers of RVs, of anything with a trailer, and of vehicles of 10,000 lb or more must also certify first at [WY 22 Safe Pass](https://safepass.wyoroad.info); the app doesn't say so.

### Fixed in 0.1.4: bans missing on large maps

**What happened.** 0.1.3 raised old weight limits first and added new ones after. A long hop can pass both a bridge whose limit is raised (from 50,000 lb, say) and another road that gets a new limit of the same 50,000 lb. The check at the end took that new limit for the old one, changed it, and found it missing again. So it refused the whole list, and the map worked without any bans. A new limit equal to the raised one did the same. New Mexico, the only map this was tested on, has no such place. The whole US has.

**A second fault, found on the way.** 0.1.3 looked only at the map tiles next to a raised bridge. A long hop with a lower limit further along could then be raised too, and **let a tractor-trailer over a bridge that is too weak for it**. A hop that started more than a tile away from a closed road could miss that road's limit; 0.1.2 has this one too. A limit with an exception for deliveries could also hide one without.

**What changed.** A hop's weight limits are worked out from all roads under it, and hops are looked for on the whole map. The list is now revision 3, so a map that 0.1.3 did change is put back and done again when 0.1.4 starts. Nothing is downloaded.

**How it is checked.** `tools/valhalla-bans.js hops <map.tar>` compares every long hop with the roads under it, apart from the code that makes the change. `tests/valhalla-bans.test.js` does it for 150 made-up maps, and `tools/valhalla-bans-maps.sh` for real ones (GitHub: "Truck bans on real maps", by hand).

**Checked so far (2026-12-24):** the tests, and real maps of Arkansas (new install) and New Mexico (installed with 0.1.1, then updated). Then on larger ones:

| Map | 0.1.3 | 0.1.4 |
| --- | --- | --- |
| Whole US, tertiary roads and up (1.3 GB), installed with 0.1.1 | "Some truck bans were missing after adding them" | full list added, 83 and 93 s, 0.6 GB of memory |
| US Northeast, every road (2.8 GB), installed with 0.1.1, 0.1.2 and today's rules | added, but on the map with today's rules 6 limits of roads were missing on long hops | full list added, 18 to 29 s, 0.6 GB of memory; no limit missing |

All three Northeast maps then have the same limits on all 143,820 roads with one. A whole-US map with every road wasn't built on GitHub: the download alone is 12.3 GB, and the build was stopped after 50 minutes. The owner's Umbrel has one, and 0.1.4 added the bans there. **Left as it is:** when two roads under a hop have the same limit and only one has an exception for deliveries, Valhalla itself can keep only the one with the exception.

### Wrong heights (0.1.4, more in revisions 4 and 5 of the list)

I-95 east through the Bronx (OpenStreetMap way 950301343, under Castle Hill Ave) is tagged 12'2". That is the sign over the shoulder. The left lane's sign says 12'10" and the middle lane has none (Street View picture of 2026-09, read by the owner on 2026-12-24). New York posts 1 ft less than measured, so 13 ft 10 in fits. The tag sent every truck over 12 ft 2 in a long way round.

- `sourced.heights` in `bans.json` replaces exactly 371 cm by 421 cm, on that road only. Any other value, or none, is left alone, so a later correction in OpenStreetMap wins.
- It is done at the start on every map, installed or new. A long hop over the road gets the lowest height left on all its roads.
- The source is in `tools/valhalla-sourced-limits.json`. After a change there: `node tools/valhalla-semi-limits.js sourced umbrel-store/gasket-valhalla/bans.json`.
- The fallback without higher limits leaves it out too.
- **Revision 4** adds two more in New York: I-678 north under 14th Ave (12'7" to 13 ft 7 in) and Express Drive North, the service road of I-495, under the Sagtikos Parkway (12'6" to 13 ft 6 in). The tag plus 1 ft is used, because it is lower than the federal file: 15 and 16 ft.
- **Revision 5** (2026-12-24, after the owner looked at the signs in Street View): five tags on I-91 near Springfield MA, where no sign was seen, get the lowest height of the 2026 federal file (14.2 to 16.4 ft). I-90 west in West Springfield gets its signs' 13'11". I-95 north in Petersburg VA gets the file's 14.2 ft: the 13'1" sign there belongs to the exit ramp beside it (way 20590352), which had no height and now gets 13'1".
- **A height OpenStreetMap doesn't have** can be added since then: `type: "height", cm` in `roads` of the same file. Long hops over the road get it too (`lasts` in bans.js).

**Counted, not changed (OpenStreetMap, 2026-12-24):** New York State has 562 road pieces open to trucks whose height tag stops a truck that needs 4.11 m (13 ft 6 in), but would let it through if the tag is a sign 1 ft too low. 440 of them are on tertiary roads or larger. Only 103 have a bridge of Gasket's measured list within 30 m. For 54 of those (45 bridges, 50 on larger roads) the measured height is 20 to 40 cm above the tag and at least 4.11 m, so they are likely signs. Among them is I-278, the Brooklyn-Queens Expressway: 12'9" tagged, 4.22 to 4.26 m measured. Not every tag is such a sign: the Lincoln and Holland Tunnels are among the 562.

### What will need a new install

| Change | New install? | Hill data |
| --- | --- | --- |
| Limits, delivery hours or closures on roads the map already has | No, a new list is enough | kept |
| Newer roads and names from OpenStreetMap | Yes | read again |
| Another or larger area | Yes | read again |
| A Valhalla version with a new map format (its first number changes, or the format does) | Yes | read again |
| Rules that decide which roads exist, their class, speeds or borders | Yes | read again |

Grades are stored in the map, and the downloaded heights are deleted after an install. Heights don't change, so a later version could keep them between installs and skip that download. It would cost disk space all the time, so it isn't done now.

## Measured

On 2026-12-22, on GitHub's test machines (4 cores, 16 GB of memory, fast disk), using 2 cores. Memory and disk were sampled every 5 seconds, so short peaks can be missed.

| Area | Download | Time, all steps | Extra memory at most | Disk at most | Finished map | Memory when idle |
| --- | --- | --- | --- | --- | --- | --- |
| Arkansas, hill data | 0.1 GB | 1 min 8 s | about 0.8 GB | 2.0 GB | 0.24 GB | 134 MB |
| US Northeast, hill data | 1.8 GB | 23 min (10 of them downloading) | about 2.8 GB | 15.3 GB | 2.9 GB | 269 MB |
| US Northeast, no hill data (0.1.0) | 1.8 GB | 19 min (7 of them downloading) | about 2.9 GB | 13.2 GB | 2.8 GB | 249 MB |
| Canada, no hill data | 6.5 GB | 35 min (20 of them downloading) | about 2.8 GB | 15.0 GB | 2.0 GB | 223 MB |
| New Mexico, no hill data (test only) | 0.1 GB | 1 min 18 s | about 1.0 GB | 1.4 GB | 0.24 GB | not measured |

Travel times with the borders, against the public Valhalla server for the same truck: Harrison to Conway 113 minutes on both (175 with 0.1.0), Harrisburg to Newark 164 on both (171 with 0.1.0), Ottawa to Montreal 133 on both, through Ontario and Quebec.

Truck routes through the companion: Little Rock to Fayetteville, 192 miles, in 0.10 s; Harrisburg to Newark, 161 miles, in 0.14 s. `trace_attributes` along each whole route gave a speed limit for 99% and 98% of the distance.

Larger areas haven't been measured, nor has a real Umbrel or an ARM machine. The page's figures for those are estimates: about 7 times the download plus 1 GB of disk while building (Canada needed much less: 2.3 times), more with hills (2 GB more for the Northeast; larger, emptier areas need more for their size). Published reports for the lower 48 states: 5 h 16 min with 20 GB of memory, 1 h 30 min with 40 GB.

## Request and answer format

Same address and `Authorization: Bearer <token>` as `/v1/read`. Exact paths only, no query string.

| Request | Body |
| --- | --- |
| `POST /v1/valhalla/route` | Valhalla's own `/route` JSON, unchanged |
| `POST /v1/valhalla/trace_attributes` | Valhalla's own `/trace_attributes` JSON, unchanged |
| `GET /v1/valhalla/status` | none |

A good answer is HTTP 200 with Valhalla's JSON. A route has one addition in front, `"gasket": {"truckBans": {state, date, message}}`, the same as in the status; everything else is byte for byte. Valhalla's own errors also pass unchanged, with a number in `error_code`. Our errors are `{"error": "a sentence to show", "code": "..."}`:

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 401 | `auth` | Wrong token |
| 400 / 413 | `bad_request` / `too_large` | Not a JSON object / over 2 MB |
| 502 | `answer_too_large` | Over 8 MB: use `filters` |
| 503 | `valhalla_not_installed` | The app isn't installed or isn't running |
| 503 | `valhalla_no_map` | No area picked yet |
| 503 | `valhalla_building` | First area still installing; adds `progress` `{step, percent, area}` |
| 503 | `valhalla_failed` / `valhalla_starting` | The install failed / Valhalla is starting |
| 422 | `valhalla_area` | Points off the installed map; adds `area` and `outside` (their indexes) |
| 429 / 504 | `valhalla_busy` / `valhalla_timeout` | Eight requests at once / over 60 seconds |

`/route` is checked against the map's outline before Valhalla runs. `/trace_attributes` is checked only after Valhalla fails.

Status is always 200 with a good token: `{state, message, warning, area: {id, name}, mapDate, elevation, valhalla, progress, truckBans}`. `warning` is a sentence to show (a map from 0.1.0 with wrong travel times, truck bans that could not be added, or higher limits for tractor-trailers that could not), or null. `truckBans.state` is `checked`, `adding` or `not_checked`, with a sentence in `message` when it isn't `checked`. **An app must treat anything but `checked` as not checked, including an answer without `gasket`** (Gasket Truck Routes 0.1.1, or the public server). `state` is `ready`, `building`, `no_map`, `failed`, `starting` or `not_installed`. While a second area installs, `state` stays `ready` and `progress` is set.

On the phone: `Companion.valhalla(settings, what, body, signal)` in `assets/web/companion.js`. It never rejects.

## Truck bans by time of day

OpenStreetMap writes these as `hgv:conditional`. Valhalla stores them in every map and uses them only when the request has a time. Without one, they are all ignored and the road counts as open.

Send `"date_time": {"type": 3, "value": "2026-12-29T23:30"}`, local time. **Not type 1 or 2:** on trips under 500 km they switch off the truck-only limits above (seen with type 1 on Tramway Boulevard; type 2 from the source). Type 3 uses one moment for the whole trip, so a long trip needs a time for each leg.

Tested on the public server (3.9.3 source read too) with an 80,000 lb truck, type 3, at noon and 1:00 or 23:30:

| Tag | Meaning | What Valhalla does | |
| --- | --- | --- | --- |
| `no @ (23:00-07:00)` | closed at those hours | the same | Right. Eastgate Parkway, Glen Cove Road |
| `destination @ (20:00-06:00)` | only trips that end there at those hours | the same | Right. West Jefferson Boulevard |
| `local @ (07:00-19:00)` | only local trips at those hours | closed to all trucks at those hours | Too strict. Dale Evans Parkway |
| `delivery @ (19:00-07:00)` | only deliveries at those hours, free otherwise | open only at those hours: backwards (Sherbrooke Est, Montreal) | **Fixed in 0.1.2:** the map stores it as `destination` |
| `delivery @ (axles>=5 AND 07:00-19:00)` | the same, for 5 axles or more | open only at those hours, for all trucks: backwards (Boulevard Monseigneur-Langlois) | Fixed in 0.1.2, but it counts for any number of axles |

From the source, not tested:

- `delivery @` in `motor_vehicle:conditional` or `access:conditional`, which are for all vehicles, is still read backwards.
- Days and dates with the hours (`Mo-Fr 05:00-09:00`) are obeyed. Public holidays, sunrise and sunset are not.
- A condition next to a time is dropped, so `no @ (weight>3.5 AND 20:00-06:00)` closes the road to every truck at those hours.
- A condition without a time does nothing: `no @ (width >= 102")`, `no @ (axles>2)`, `no @ (length>30')`, `destination @ (weight>12)`.
- `yes @ (19:00-06:00)` on a road with `hgv=no` stays closed at all hours. So does a truck-only limit that is lifted at night (`maxweight:hgv:conditional=yes @ (19:00-06:00)`).
- A limit that applies only at some hours (`maxweight:hgv:conditional=7.5 @ (22:00-06:00)`) is ignored.

## How it is put together

- **Image:** `ghcr.io/emphasize5599/gasket-valhalla`, the official `valhalla-scripted` 3.9.3 (amd64 and arm64) pinned by digest, plus Node and `server.js`. Nothing is compiled.
- **Install:** `server.js` downloads the area from Geofabrik (resumes, checks the MD5), runs Valhalla's own build scripts, and swaps to the new map only when the build succeeds.
- **Ports:** 3000 is the page, behind the Umbrel login. 8002 is the gateway, which accepts only the three requests above. It isn't published on the Umbrel's address. Valhalla itself listens only inside its container.
- **Between apps:** umbrelOS puts every app on one Docker network and names containers `<app>_<service>_1` (checked in its source, `docker-compose.common.yml` and `app.ts`), so the companion uses `gasket-valhalla_web_1:8002`. Other apps on the Umbrel could reach that gateway too; it can only answer routes.
- **Country and state borders:** Valhalla sets speeds and access rules by country and state. One area's download doesn't hold its whole country's border. Valhalla then drops the country, and every state with it, so all roads get slow default speeds. The image therefore carries a complete borders database for the US, Canada, Mexico and Greenland, and every install uses it instead of building one. It is made from `tools/valhalla-borders/borders.osm.pbf`, which `make.sh` beside it rebuilds from Geofabrik's North America file plus the borders around far US islands, fetched from OpenStreetMap. Building the image needs `--build-context borderfile=tools/valhalla-borders` and fails if a country or state is missing.
- **Border check:** before a new map is put into use, the app asks it for the country and state at one to four known places, on both sides of a border where the area has one. A wrong answer fails the install and keeps the old map.
- **Truck-only limits** (T1): OpenStreetMap marks many roads closed to trucks as a limit for trucks only, such as `maxweight:hgv=5 st`. Valhalla reads only limits for all vehicles. `truck-limits.lua`, added to Valhalla's own `graph.lua` when the image is built, also reads `maxweight:hgv`, `maxweightrating:hgv`, `maxweightrating` and `maxlength:hgv`, with `:forward` and `:backward`. The limit for all vehicles stays separate and both are checked, so the stricter one counts.
  - *Units:* "5 st" and "10000 lbs" are short tons; Valhalla turns those into tonnes on US roads. Outside the US, a limit written in pounds or short tons is read about 10% too high, and in the US one written in tonnes about 10% too low. Valhalla does the same with its own limits.
  - *Single trucks and combinations:* "26 st" with "40 st @ (trailer)" is read as 40, because the 26 is for trucks without a trailer. A heavy single truck isn't kept off that road.
  - *Cars:* Valhalla applies these limits to cars too, so none is set below 3 tons or 6 m.
  - *Pickup and delivery:* a trip that starts or ends on such a road is allowed to use it, except motorways. Valhalla then lets it stay on connected banned roads for as long as it likes, and nothing in the answer says so. In Albuquerque (127 deliveries), about 1 in 10 drove 3 miles or more on banned roads. Without this exception 42% of them found no route at all.
  - *No legal way:* if Valhalla finds no route, it tries again ignoring these limits (not on motorways). That was 4 of 191 trips passing through Albuquerque. Those 191 trips drove 130 miles on banned roads before the change and 6 after.
- **Stalled downloads:** a map download with no data for 60 seconds is dropped and resumed. Valhalla's own scripts have no such limit, so `net/` adds one of 30 seconds with retries.
- **Trace limits** are raised from Valhalla's defaults (200 km, 16,000 points) to 5,000 km and 200,000 points, so a whole trip fits in one request.
- **Also downloaded during an install:** time zone outlines (77 MB) and default speeds from GitHub, and hill data if chosen.

## Testing

`tests/valhalla-app.test.js` and `tests/valhalla-companion.test.js` use stand-ins. `tests/valhalla-bans.test.js` adds the bans to a real map made with 0.1.1 (`tests/fixtures/valhalla`) and compares every road with one built by today's rules. `tools/valhalla-smoke.sh` is the real check: it needs Docker, installs an area and routes a truck through the companion's server in a second container. It can also check the travel time and which states the route crosses: Harrison to Conway must take about 113 minutes, all in Arkansas. `tools/valhalla-truck-bans.sh` installs New Mexico and checks that an 80,000 lb truck stays off Albuquerque's Paseo del Norte and Tramway Boulevard, while a car and a light truck still use them. `tools/valhalla-truck-hours.sh` installs a small made-up map and drives it inside and outside the hours of a ban; with `UPGRADE_FROM` it installs the map with the published 0.1.1 first and then updates the app on the same folder. `tests/valhalla-truck-limits.lua` runs the tag rules through Valhalla's own `graph.lua` (needs LuaJIT). `tools/valhalla-stall-test.sh` checks that a stalled download gives up. The `valhalla-image` workflow runs it on every push that touches the app, and publishes from `main` only.
