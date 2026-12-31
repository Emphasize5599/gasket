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

