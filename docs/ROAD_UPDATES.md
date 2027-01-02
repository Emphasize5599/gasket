# Road updates: closures, and keeping the lists current

Truck and bus routes come from a map that doesn't change by itself. This page is about the two things that keep them current:

1. **Road closures**, read live from the states (below).
2. **Routine updates of the bundled lists** and of the map (part 2, at the end).

Car routes don't use any of this: they come from Google, which goes around closures by itself.

Assumptions are numbered (A1, A2 …). Each says how to undo it.

## 1. Road closures

### What the driver gets

- **Gone around**: the route's own road is closed to all traffic, in the route's direction, for the whole time the rig could be there. Hazards says "Went around these closed roads".
- **A red warning, same route**: something about the closure isn't certain (which side, when, how much of the road), or there is no other way.
- **Not mentioned**: the closure is certainly on another road or a ramp, on the other side of a divided road, or over by then.
- **Sizes at road works** (width, height, length, weight) that the rig exceeds, and **chain controls** in California, are listed as warnings. They never move a route.
- **What was looked at**: which states' lists were read, which couldn't be read, which states have none, and the time of reading.

Checked when routes are found; when the links are made on Departure; and again when a trip is open and the answer is over 30 minutes old (opening it, changing steps, coming back to the app, opening a link). When the lists can't be read again, the old answer stays with its time and "couldn't be read again just now".

### Where it is

| File | Does |
| --- | --- |
| `assets/web/roadfeeds.js` | Each list's address and format; reading them into one shape; which states were read |
| `assets/web/roadclosures.js` | A closure against a route: road, direction, place, time; the words |
| `assets/web/roadclosuresui.js` | The app's one reader, reading again, the boxes on the pages |
| `truckroute.js` (`c.L`, `liveSaid`) | Goes around, with the same steps as closed bridges |
| `MainActivity.java` (`roadList`) | Fetches. Only hosts in `ROAD_HOSTS`, no redirects, 12 MB at most |

### Why the phone reads them

- It works without a newer companion, and only the lists of the route's states are asked for.
- Most lists are under 250 KB compressed and take under 50 ms to read. Los Angeles is the largest: 8.4 MB before compression, 6 to 7 s.
- Lists are asked for side by side, 6 at a time, for **9 seconds at most**. A slower one counts as not read; it goes on loading for the next question.
- An answer is used for 10 minutes and never after. Nothing is saved but what was found on the route.

### Keys

Keys live on the owner's Umbrel and, encrypted, on the phone; the companion's part of the app holds them. The page only asks `StateKeys.has(name)` and passes the name on. `MainActivity.stateKey(name)` puts the key into the address or header. Each key is tied to one server in `ROAD_KEYS`. Addresses and keys are never logged or returned in an error.

### Coverage

Measured on 2026-12-31. "Works" is road work; "all" also has crashes, floods or snow.

**Without a key: 21 states**

| States | What | Notes |
| --- | --- | --- |
| WI, KS, MN, MO, MS, ID, OK, SD, NH, VT, ME | works | Real closures seen. OK's address with its value is the one the federal list gives everybody |
| FL, IN, MD, ND, NJ | works | Read fine, no full closure in them that day |
| IA | works + 511 closures | |
| NE | 511 closures | Single points, so these warn and never move a route |
| IL | closures and incidents (IDOT) | |
| KY | closures (KYTC) | Empty that day |
| CA | all full closures + chain controls | Caltrans says when a crew has really begun (code 1097) |

KS, MN, MO, NE, ND, SD, WI, IL also get Iowa's winter road list, as an extra.

**With a key: 10 more states (TX, WY, OH, CO, NC, VA, NY, OR, MI, MA)**, and more for IL (IDOT works, Tollway), CA (Bay Area, all), PA (Turnpike only, so PA still counts as "no list") and national parks.

| Key | State | List | Format known from |
| --- | --- | --- | --- |
| `txdot` | TX | all DriveTexas conditions; works only, if the key opens just that | DriveTexas' own example file |
| `ohgo` | OH | works + incidents | Ohio's documentation |
| `ncdot` | NC | all | the same software in other states |
| `mtc511` | Bay Area | all | the public Open511 format |
| `cotrip` | CO | works; incidents as warnings only | national format; incidents only read about |
| `nps` | parks | works + incidents | national format |
| `wydot`, `vdot`, `idot`, `nysdot`, `odot-or`, `mdot`, `paturnpike`, `iltollway`, `massdot` | | works | national format |

**None of the lists with a key has been read with a real key.** After adding one, plan a truck route in that state and look at Hazards: the state should be named as read. If not, the log has a line "Road closure list not read" with the reason.

AZ, GA, UT and NV have readers too (`adot`, `gdot`, `udot`, `nvdot`; free keys, the same software as North Carolina), if the owner wants them.

Oregon (TripCheck) and New York (511NY) have incident lists as well. Their format isn't public without a key, so they aren't read yet.

**Left out**

- Lists that only ever say "unknown": Georgia, Washington, Hawaii, Louisiana, Delaware, Maricopa County, Kentucky's work zones. Their silence would look like an open road.
- City lists (Austin, Omaha, St. Charles): local streets.
- Lists that work without a key but whose owners give no terms, or terms that may not fit: Alabama, Arkansas, New Mexico, Montana, South Carolina, Delaware, Maryland CHART, Georgia's map layer, Arizona's map layer (non-commercial), Utah's copy, Washington's alerts. Arkansas and Georgia are ready in `WAITING`: delete `off` to use one.
- Lists that ask for a token found in someone else's page: never used.

**Terms.** Public domain (CC0) is stated by WI, KS, MN, MO, MS, SD, OK, IN, MD, ND, NJ and KY. Iowa's map layers are CC BY 4.0 (credited in `THIRD_PARTY_NOTICES.md`). ID, FL, NH/VT/ME and Iowa's work zones are in the federal registry without stated terms. Illinois asks not to be held to accuracy.

### The rules, and how to undo each

| # | Assumption | Undo |
| --- | --- | --- |
| A1 | Only `all-lanes-closed` counts as closed. Lane closures are ignored. | `READ.wzdx`, `shut` |
| A2 | A closure's line must run within 35 m of the route's (50 m for end points). | `REACH` |
| A3 | Roads are compared by number or name. Another number is another road; no name to compare warns. | `road`, `named` |
| A4 | Under 250 m together, and under half of the closure, means the route crosses or turns off. | `place` |
| A5 | A single point never moves a route. | `place`, 'extent' |
| A6 | The other direction is ignored on one-way roads and warned about on two-way roads. | `place`, 'direction' |
| A7 | The rig is there between 10% faster (and 10 min) and 25% slower (and 45 min) than planned, plus 12 h for each 8 h of driving when sleep isn't counted yet. | `there` |
| A8 | Without a start time: any time in the next week, so a closure that ends within it warns. | `there` |
| A9 | Works often run over: a closure that ended up to 2 h before warns. | `time` |
| A10 | A planned closure that nobody confirmed as begun warns. One whose start has passed counts as begun. | `time`, 'planned' |
| A11 | "Nightly", "daily", "weekend" and the like: closed part of the time, warns. | `PART` |
| A12 | Words that sound like an open road ("narrow lanes", "one lane") beat the closed mark: warns. Kansas does this on US 54. | `OPEN`, `SHUT` |
| A13 | Ramps, rest areas, shoulders and exits aren't the road. | `SIDE` |
| A14 | Crash or weather without an end: warns after 6 h without news, dropped after 2 days, and crashes aren't told for a rig that comes over 12 h later. | `time`, 'old' |
| A15 | An interstate "closed" for over 10 days of works is one side or a ramp: a point is dropped, a line warns. | `check`, `long` |
| A16 | A list made over 24 h ago counts as not read. | `OLD_MS` |
| A17 | A list with over 20 entries that never says how traffic is affected counts as no list. | `silent` |
| A18 | A size nobody can have meant (335 ft wide) is dropped. | `limit` |
| A19 | Missing sizes of the rig are taken as full size, as for the route. | `rig().sizes` |
| A20 | Iowa and Nebraska give times without a zone: taken as Central standard time. | `iowa` |
| A21 | A list whose format nobody has seen only warns. | `guess` |

### Tried on real roads (2026-12-31)

Four closures that were on that day, with a truck route from 6 km before to 6 km after: US 75 (MN), KS 15, SD 11 and US 51 (WI). All four were gone around, with 4 questions to the router each and 4 to 5 s in all (1 s of each question is a pause this test makes). Sacramento to Reno named the chain control at the state line and that Nevada has no list. Omaha to Chicago, Wichita to Kansas City and Long Beach found nothing and named the states read. Little Rock to Nashville said that both states have no list.

### Would Valhalla's live traffic file be better?

Valhalla can take a file (`traffic.tar`) that sets the speed of each stretch of road; speed 0 closes it for every route at once, without leaving out spots. **Built instead: leaving out spots (`exclude_locations`).** Reasons:

- The file is tied to the exact map. Each closure must be matched to the map's own stretches on the Umbrel, and again after each new map.
- It has no time or direction rules of its own: a closure next Tuesday would have to be left out or would close the road today. The phone knows when the rig is there.
- A wrong match closes a road silently. A spot left out is told to the driver.
- It needs a new Umbrel app, a job that never stops, and the keys used there.

What leaving out spots can't do: over 50 spots in one question. Real routes needed 1 to 5. If that ever isn't enough, the file is the next step.

## 2. Routine updates of the lists

The bridge lists used to change only with a new app, and the truck bans only with a new Gasket Truck Routes. Now a job on GitHub makes them again from their sources and publishes what changed; the app and the Umbrel fetch it by themselves. **The job is off until the coordinator switches it on** (below). Until then the app finds nothing published and uses its own lists.

| List | Made again | From |
| --- | --- | --- |
| Weight limits | Monday to Saturday, and Sunday | the states' own lists, the federal file |
| Low bridges | Sundays | the federal file |
| Railroad bridges | the 3rd of the month, from the same map download as the truck bans (docs/RAIL_BRIDGES.md, "From a map file") | OpenStreetMap, the states with height lists, the federal file |
| Closed bridges | by hand, once a year | the federal files per state (docs/CLOSED_BRIDGES.md). A list in a newer app also goes out to older apps |
| Truck bans on the Umbrel's map | the 3rd of the month | OpenStreetMap, and `tools/valhalla-sourced-limits.json` |

The corrections kept by hand (`tools/bridge-updates.json`, `bridge-roads.json`, `bridge-weight-signs.json`, the heights in `gen-rail-bridges.js`) are applied each time. A new federal file still needs a person: the 2026 one is only in the per-state files (docs/BRIDGE_UPDATES.md).

### Where it is

| What | File |
| --- | --- |
| Making, comparing, holding, publishing format | `tools/road-data.js` |
| The job | `.github/workflows/road-data.yml` |
| The app | `assets/web/roaddata.js`; download and checksum in `MainActivity.java` (`getRoadData`) |
| Versions of the lists built into the app | `assets/web/roaddata-base.js` |
| The Umbrel | `umbrel-store/gasket-valhalla/server.js` (`banList`, `lookForBans`, `keepBans`) |
| Tests | `tests/road-data.test.js`, `tests/valhalla-bans.test.js` (end), `tests/road-closures-ui.test.js` (end) |

**After changing a bundled list, run `node tools/road-data.js base`.** A test fails until you do.

### What is published

The branch `road-data`: `manifest.json`, one file per list, and `report.md`. The manifest has each list's version (day and a number, so newer is bigger), format, size, sha256, number of rows and date, and the places that became stricter with each version. A branch rather than files on a release, because one commit replaces everything at once, older versions stay in its history, and the address doesn't redirect.

### Where the bridges are on the map

Weight limits, low framing and closed bridges carry each bridge's place on the map (docs/BRIDGE_MAP.md). The job takes them from `tools/bridge-map.json` and looks up at most 400 new bridges a run at overpass-api.de. Without an answer a new bridge goes out without a match and works as before. Matches are an extra part of a list, so the format stays 1 and older apps read it too. The low bridges a truck passes beneath have such a part as well, from `tools/under-map.json` (docs/UNDER_MAP.md); the job uses it but looks up nothing new for it.

### What keeps a bad list out

- **A source that is down, gives an empty list, or only part of it:** it counts as unchanged. For weight limits its last good rows take its place before the lists are joined, so nothing else changes around them, and that state gets no new rows from the federal file or from its second list until the source is back. A source that fails is asked five times over two minutes, and the same again after all the others.
- **A state with over 10% fewer rows than before** (and more than 3): its old rows stay.
- **Held for a person:** more than 15 weight limits, 60 railroad bridges, 5 low bridges or 400 truck bans raised, removed or turned into warnings at once; or more than 5% (weights), 3% (railroad) or 2% (low) of all rows changed. The last good list stays published.
- The run is marked failed when something is held or a source was down, so GitHub sends its usual mail. Its summary page lists each bridge with place, old and new limit, and the words to let it through.
- **On the phone and the Umbrel:** size, checksum, format and number of rows must be what the manifest says. Otherwise the list in use stays. The phone reads a list as data and never runs it.
- **A list in a newer format** is ignored by apps that don't know it; they keep the last one they could read. Give a changed format a new name in the manifest (`low2`) and leave the old one there, so older apps keep getting updates.

### What the driver gets

- The app looks at most once a day, when a truck or bus trip is open or being planned, and waits 8 seconds at most. After a failed try it waits an hour.
- "For your rig" shows the date of the newest change in the lists and when it last looked.
- **Saved trips:** a route keeps the versions it was checked with. If a limit within 80 m of it became stricter or is new, Hazards and Route show it in red with **Get routes again**. If that can't be told (a route from before this version, or changes too old to be recorded), a line says that it was checked with older lists.

### What the Umbrel does

It looks once a day and keeps a new list in its data folder. It puts it in when nobody has asked for a route for 10 minutes: the bans on the map are taken out with the existing undo file and the new ones added. On the whole US that took about 2 minutes, with routes off for some seconds; during it the app says that truck bans are being added. If the new list fails on this map, the map is put back and the list the app came with is used; that new list isn't tried again on this map. The page shows the date of the list, when it last looked, and why something was refused. `GASKET_LISTS=off` in the app's settings file stops it.

### Switching it on

1. Merge, then run **Road data** by hand on main with `publish` off. Read the report.
2. Set the repository variable `ROAD_DATA` to `on`.
3. Run it again with `publish` on, and with `accept` for what you looked at.

**To undo:** revert the last commit on the branch `road-data`. Apps go back to that version within a day. Deleting a list from the manifest sends them back to the one built in. Setting `ROAD_DATA` to anything else stops new ones.

### Assumptions, and how to undo each

| | Assumption | Where |
| --- | --- | --- |
| B1 | The limits above for holding. They are guesses until some weeks have been seen. | `looser`, `most` in `LISTS`; 400 in `bans` (tools/road-data.js) |
| B2 | Under 90% of a state's rows means its server failed, not that the state removed them. A real removal of that size must be made by hand. | `guard` |
| B3 | A bridge within 150 m with the same names (90 m with others) is the same bridge. | `diff` |
| B4 | A railroad bridge without a known height is the strictest, because it is gone around. Getting a height counts as raised. | `LISTS.rail` |
| B5 | A removed row counts as raised: the rig is no longer held back there. | `diff` |
| B6 | A truck ban whose road is gone from OpenStreetMap stays, because the installed map still has that road under its old number. | `mergeBans` |
| B7 | On a map older than the list, the whole list is added, also where the map was built with today's rules. It adds nothing that is there already. | `patcher` in server.js |
| B8 | A saved route is told only about limits that became stricter, not about ones raised. | `put`, `spots` |
| B9 | The Umbrel's bans are not used by the app to judge saved routes. A new ban shows when routes are found again. | not done |
| B10 | GitHub is trusted: whoever can write to the repository can change the lists. The checksum guards against damage, not against that. | `ROAD_DATA` address |
| B11 | An Arkansas bridge that the state has closed keeps its last posted tons, until the yearly list of closed bridges has it. Otherwise a closed bridge would hold back less than a posted one. The other states' lists leave closed bridges out. | `AR` in tools/gen-bridge-weights.js |
| B12 | While one of a state's two lists is down, a new bridge in the other one waits. It may be one that the missing list knows better. | `hadAny` in `build`, the same file |
| B13 | The railroad list may be a month old. Its heights change slowly, and the weekly run only brought 9 days of small changes. A month of them can go over the 60 that pass unseen: then it waits for a look. | `cron` in the workflow; `looser` in `LISTS.rail` |

### Tried on the real sources (2026-12-31)

Each list was made again from its sources and compared with the one in the app. Nothing was published.

| List | Result | Time |
| --- | --- | --- |
| Weight limits | would go out: 8 raised, removed or softened, 1 stricter, 7 new. All 30 lists of the states were read | 15 min, nearly all of it the federal file (then kept for a month) |
| Low bridges | the same, byte for byte in its rows | 4 min |
| Railroad bridges | **held**: 269 less strict, of which 248 are the fault below; the rest is 9 days of ordinary changes | 5 min |
| Truck bans | only with a made-up new list (10 bans removed, all named in the report). Making a new one needs Docker and 20 GB, so its first real run is the one on GitHub | not measured |

- **A fault in the railroad list, corrected here** (`refs` in `tools/gen-rail-bridges.js`): a road with two numbers, such as I-30 and US 67, came as two answers in any order and only the last was kept. So 248 bridges on interstates aren't marked as such in the app's list. The route's own road names usually make up for it. The list in the app wasn't changed: the first published one brings the correction, after `accept` = `rail:` and the number in the report.
- **Two servers refused a good question once each** (the federal one and Missouri's). All of them are asked up to five times now. A state that stays down keeps its last heights.
- **Pennsylvania's and Wisconsin's servers don't answer some of GitHub's machines** (2026-12-31). Of eight machines at once, each server left one without any answer and served the other seven immediately; the certificates are fine. It looks like a firewall that drops some addresses, which we can't see from outside. Nothing is done to get around it: that run keeps the state's last good limits, says so and is marked failed, and the next run usually has another address.
- **Trial on GitHub, weight limits:** 5 less strict, 4 new, none of them false; Wisconsin was down in it. Three limits are really gone at the source (MN 90408, ND Douglas Creek, IL Farrell Road). The two in Rhode Island only warn now, because a second bridge without a limit stands beside each.
- **Trial on GitHub, railroad bridges from the map file** (2027-01-01): **held**, 274 less strict, 3 stricter, 75 new. Nearly all of the 274 are the same as in the run through the query server. The first time it needs `accept` = `rail:` and the number in the report. The truck bans and the railroad bridges in one run have not been tried yet.
- **The OpenStreetMap query server refused GitHub** (2027-01-01: "403 Forbidden", from its web server, not from the query engine). Its pages say nothing about automated use. We take it as a no: the scheduled job never asks it again, and takes the railroad bridges out of a map file instead. The log doesn't show which of the three questions was refused.
- A height found by hand whose bridge is gone from OpenStreetMap no longer stops the list. The report names it.

## 3. The map itself: a monthly refresh (designed, not built)

New roads, and changes that aren't limits, need a new map. Today that is a press on **Install** on the Umbrel's page. The parts for doing it by itself exist: an install builds in a new folder next to the old map, the old one answers until the new one is checked, and a failed one changes nothing.

**What would be added**

- A switch on the page, **Refresh the map every month**, off by default.
- Once a day the app compares the date of the installed map with the download server's. Over 30 days older, it starts between 1 and 4 at night, Umbrel time, and only when no route was asked for in the last hour.
- The same area and hill choice as the installed map. The same checks for disk and memory as the page; when one says "stop", it doesn't start and the page says why.
- Afterwards the newest truck bans are added, as after any install. After two failures in a row it waits for the next month.

**What it costs for the whole US** (12.3 GB download)

| | Without hills | With hills | From |
| --- | --- | --- | --- |
| Free disk while building, next to the old map | about 87 GB | about 151 GB | the page's estimate: 7 times the download plus 1 GB; 5 times plus 2 GB more for hills. Canada needed only 2.3 times |
| Memory | 20 GB or more is comfortable; the Northeast took 2.8 GB | the same | measured, and published reports |
| Time | 5 h with 20 GB, 1.5 h with 40 GB, plus the download | longer, not measured | published reports for the lower 48 |

The owner's own whole-US install is the best figure: the page shows "Measured here" with its time, memory and disk.

**Can the hill data be kept?** Grades are stored in the map's own tiles, so a new map needs the heights again. The downloaded heights are deleted after an install now. Kept, they would save that download each month, but take disk all the time. Recommendation: keep them only while the switch is on, and only when over 200 GB stay free.

**Is it worth it?** Closures (part 1) and limits (part 2) no longer need it. What is left is new roads, new names and changed junctions. Every three months would do for most of that, at a third of the wear and download.

**For the owner to decide:** build it or not; monthly or every three months; keep the heights or not.
