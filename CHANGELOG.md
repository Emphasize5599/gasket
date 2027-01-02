# Changelog

## 0.0.705 — 2027-01-02

- Five railroad bridges that sent trucks far around now have the height on their signs: CA-89 near Greenville (14 ft 1 in) and at Blairsden (15 ft 3 in), CA-129 near Watsonville (14 ft 6 in), US-62 near Paducah (14 ft 7 in) and US-64 near Raton (16 ft 10 in).
- The old railroad bridge over NY-40 at Melrose is gone, so trucks aren't sent around it any more.
- The WV-39 bridge over Laurel Creek is open to long semis up to 40 tons, as its sign says. The state's list had 36 tons, which is for short ones.

## 0.0.704 — 2027-01-02

- Fixed: to get around a road your rig is too long for, 0.0.703 could send you over county roads that no state list covers. Those roads don't count as open to long trucks any more. If you planned a truck route in California, Oregon, Virginia or North Carolina with 0.0.703, refresh it.
- Truck routes that break a length limit aren't offered next to a legal one. Some trips get longer because of this.
- If Gasket finds no legal way to a place, it says so, keeps the sensible route with a red warning, and no longer makes a long detour that is over a limit too.
- The Route step tells you why a truck route is long: which limit, your rig's size, and the extra miles.
- "No through trucks" roads are open to you along their whole length when your trip starts or ends on them.
- You get a note when a route uses a California highway that is missing from the state's own list, such as CA-88.
- Truck routes now know about streets that run beneath elevated train lines, such as Broadway in Brooklyn, and about railroad bridges in Alaska and Hawaii.
- More bridges listed as closed on local roads give you a warning.

## 0.0.703 — 2027-01-02

- Truck routes now go around roads your rig is too long for by law, using the official limits of California, Oregon, Virginia and North Carolina. An example is CA-108 over Sonora Pass. Other states and local roads aren't covered yet.
- Where a state only advises against a road for your rig, the route goes around if that costs little. Otherwise you get a note.
- If there is no good way around, the route stays and Hazards warns you in red. The mile at each end stays open, so you can still reach your stop.
- New in Garage, under a trailer's sizes: the distance from kingpin to the center of the last axle, and the wheelbase. Both are optional. Without the kingpin distance, Gasket tells you which limits it couldn't compare.
- Truck routes you saved before this version say that length limits weren't checked. Refresh them on the Route step to check.

## 0.0.702 — 2027-01-02

- All 19,746 low bridges on the list were compared with the map, to find which road really runs beneath each one. For 12,748 of them that is now certain. For a 13 ft 6 in truck, 195 more roads under low bridges are gone around, and 74 more give a warning. No warning got weaker.
- Some long truck detours are gone: US 119 in Harlan County KY (sign: 15 ft 0 in), US 60/83 at Canadian TX (18 ft 3 in), WV 2/62 at Point Pleasant (14 ft 7 in), WA 261 at Lyons Ferry (49 ft 9 in), and US 41 over the White River in Indiana, where a low bridge from another road was listed by mistake.
- US 231 over the Ohio River (William H. Natcher Bridge) is open to semis up to 44 tons, as its sign says. The list had 28.
- Oklahoma: 345 weight limits that belonged to bridges since replaced are gone. 15 of the new bridges have a limit of their own, which is used instead.
- Very high railroad bridges no longer count as "height unknown".

## 0.0.701 — 2027-01-01

- Bridges with a weight limit, closed bridges and bridges with low framing are now at their real place on the map. 10,904 of the 12,734 listed bridges were matched with certainty. Before, a listed point could be up to 150 m off, so some bridges were crossed without a word.
- Where the match is certain, the route goes around a bridge your rig is too heavy or too tall for. Where it's doubtful, you get a warning instead.
- Railroad bridges where the road bends right at the tracks, or where the map has no name for the road, are no longer missed.
- Fixed: a trip was refused for a low bridge when the street under it runs in two halves side by side, though there was a way around. An example is Fillmore Street in Amarillo with a 14 ft truck.
- More road names are recognized when a state cuts them short, such as CRK for Creek or MTN for Mountain.
- Gasket Truck Routes 0.1.8 no longer shows an error while no newer list of truck bans has been published.

## 0.0.700 — 2026-12-31

- Truck and bus routes now go around roads that states report closed. The lists are read live from 21 states without a key. 10 more can be read once you save their keys on your companion's Keys page: Texas, Wyoming, Ohio, Colorado, North Carolina, Virginia, New York, Oregon, Michigan and Massachusetts.
- If it isn't certain that a closure affects you, or there is no other way, Hazards warns you in red and the route stays the same. Hazards also shows size limits at road works, California chain controls, which states were read, and when.
- Closures are read again when you open a trip or a link and the last look was over 30 minutes ago.
- Gasket can now get newer bridge lists by itself, without an app update. If a limit on a saved truck route has become stricter, Hazards and Route say so and offer to get the routes again. Until the first lists are published, it uses the ones built in.
- Gasket Truck Routes 0.1.7 can do the same for roads closed to trucks, without installing the map again.

## 0.0.699 — 2026-12-31

- API keys can now live on your Umbrel. Save them on the new Keys page of Gasket Companion 0.1.23, and Gasket fetches them over Tailscale once a day or when you tap Refresh keys in Settings, Connections. They're stored encrypted on the phone and work away from home. A key you type in Gasket is still used first.
- The app keys for EVgo, Chargeway, PlugShare and Weather Underground are no longer in the source code. They're added when the app is built, so these sources work as before, with or without a companion.
- Gasket Companion 0.1.23 closes a security hole: on some Umbrel versions, others on your network could reach the token and the sign-in browser without the Umbrel login. After updating it, press New token once and enter the new token in Gasket.
- Bridge limits and closed bridges: more bridges over water are recognized when the state and the map name the road differently.
- 0.0.698 has no app file. Its changes are in this version.

## 0.0.697 — 2026-12-31

- Fixed: low bridges and weight limits listed under names like US ROUTE 1, US HIGHWAY 101 or IR 71 are now matched to US 1, US 101 and I-71 on the map. Some were only mentioned or missed before, such as the 11 ft 9 in bridge over US 1 in Milford, CT.
- 0.0.696 has no app file, because its build stopped at a test. Its changes are in this version.

## 0.0.696 — 2026-12-31

- Bridge limits now count axles. Limits for trucks with four or more axles are used, and so are limits on a single axle or a tandem axle, most of them in Texas. A route goes around when your rig can't be under the limit however it's loaded. When it would be over with a usual load, you get a warning.
- Bridge limits: a bridge right on your route is no longer passed over in silence when the state and the map name the road differently. You get a warning. This was mostly on county roads in Oklahoma. The same goes for bridges listed as closed.
- SC 18 in Jonesville, SC: 8 tons for every truck, from its sign. 26 Texas bridges have corrected limits.
- The tip about a flickering screen under the status bar is gone, because the problem is fixed.

## 0.0.695 — 2026-12-29

- Truck and bus routes now look for bridges listed as closed. A route goes around when a second source also says closed, or when going around is short. Otherwise it warns you, with the month of the listing, because a bridge can have reopened.
- Bridge limits: the weight signs of 22 more bridges were read in Street View. Low bridges and weight limits now come from the federal files of each state, which adds bridges that were skipped before.
- US 41 in Terre Haute, IN: 14 ft 1 in instead of 13 ft 5 in, because the low sign is only for the shoulder. NJ 495 in Union City, NJ: 13 ft 5 in at five bridges.
- Demo vehicles: the day cab, the tanker tractor and the F-650 have a spare. More of what the app can do now shows in the demos, such as mileage logs, a heat pump and driving hours. Demos you changed stay as they are.

## 0.0.694 — 2026-12-29

- Garage, editing a car: now and then a tap did nothing, because something finished loading just after your finger lifted and moved the page. It now waits until the tap has gone through.

## 0.0.693 — 2026-12-29

- Garage, tires: the vehicle, its trailers and their tires are now drawn to one scale. A semi is longer than a Prius, and a 53 ft trailer is longer than the truck pulling it. Each kind of vehicle has its own shape. When a size isn't known, a typical one is used for the drawing only, never for routes.
- Tire numbers are always on a tag beside the tire.
- Demo vehicles: every trailer now has a spare (the horse trailer has two), and so do the semi with the dry van, the Isuzu box truck, the coach and both motorhomes. Demos you changed stay as they are.

## 0.0.692 — 2026-12-25

- Driving hours for US truckers: trips are planned within the 11-hour driving limit, the 14-hour shift and the 30-minute break. Type the hours you have left in Timing. The Driving hours card in Stops puts each 10-hour stop as late as is safe, 15 minutes before your time runs out unless you change it, with an earlier backup. It works with time windows too, where 10-hour stops replace nightly rests. The 60/70-hour limits aren't counted, and you still keep your own log.
- Fixed: Gasket could say you'd arrive days too early while the visual itinerary looked fine. The itinerary drew an empty leg for a stop that had no route of its own. Now the routes are fetched again first.
- A new trip no longer keeps the dates and time windows of the trip before it. Your rest settings stay.
- "Arriving early" now says when you'd arrive, how much rest is included and when the window opens.
- Truck routes: four low heights moved from a main road to the side road they belong to: US 169 in Missouri, US 90 near New Orleans, US 60 in West Virginia and US 281 in Texas.

## 0.0.691 — 2026-12-25

- Truck tolls from HERE: with your HERE key, truck routes with tolls are priced for your truck's axles, weight and height, without a toll pass. The price is used only when HERE's road is the same as yours.
- With lowest cost as the priority, routes whose tolls aren't known are no longer thrown out. They're used when no route with known tolls works, and Stops says the toll isn't in the cost.
- Fixed: with Other routes off, automatic planning for a gas or diesel vehicle always said no trip works.

## 0.0.690 — 2026-12-25

- Fixed: planning a long trip with time windows could seem stuck on Compare. Next did nothing for minutes, and the screen froze while Gasket checked the traffic it had saved. Now it goes straight to Stops, shows how far the check is, and Cancel works.
- That check takes about a third of the time.

## 0.0.689 — 2026-12-24

- Truck routes: main roads come first unless back roads save enough time. "Use back roads", below "Avoid tolls" on the Route step and in your trip template, sets how much: 10 minutes unless you change it. The automatic planner follows it too. Around Hopland Grade in California, a truck now gets 49 miles of highway first instead of 26 miles with 19 of them on back roads, which was 4 minutes quicker.
- Two low spots added: the Exit 19 ramp under I-95 at Wells, Maine (13 ft 4 in) and Valley Parkway under SR 237 near Cleveland (11 ft 8 in).

## 0.0.688 — 2026-12-24

- Truck routes open up on main roads where a bridge had no known height or a wrong one, after its signs were looked at in Street View: US 74 west of Charlotte, GA 400 and GA 13 in Atlanta, US 35 and US 23 in Chillicothe, US 97 in Bend, US 49 south of Jackson, US 231 in Alabama, US 460 in Virginia, US 87/287 north of Amarillo, the lower level of I-35 in Austin and others. Atlanta to Cumming is 11 miles shorter for a 13 ft 6 in truck.
- A railroad bridge where someone looked and saw no height sign now counts as 14 ft 6 in (15 ft in Oregon), because lower ones must have a sign. A measured height always wins.
- Two low spots no list had: the northbound I-395 tunnel in Washington DC (13 ft 0 in) and Schrader Rd in Chillicothe (10 ft 2 in).

## 0.0.687 — 2026-12-24

- Truck routes: a clearly quicker route now comes first. Las Vegas to Phoenix started with one that was 53 miles and 43 minutes longer.
- Fixed: a truck on I-89 in Vermont counted as driving under bridges it drives over. 209 bridges had both roads in one name, most of them in Vermont and Ohio.
- 36 low bridges listed under an interstate were checked one by one. Most of the heights belong to a smaller road beside or beneath it, so the interstate stays open there, for example the Massachusetts Turnpike at Weston and I-10 in Houston. The smaller road is still avoided.
- Iowa: 222 bridges with a posted weight limit instead of 60. On 10 of the old ones the limit for a semi was too high.

## 0.0.686 — 2026-12-24

- More bridge weight limits from the states' own lists, now 5,923 bridges (4,510 before): new or better lists for Louisiana, Nebraska, North Carolina, Virginia, West Virginia, Illinois, North Dakota, Montana, Delaware, Vermont and Alabama.
- Truck routes now go around 97 posted bridges in Missouri instead of only warning about them.
- 310 more railroad bridges in Texas have a known height, and 127 more low bridges are listed.
- I-25 in Denver uses the heights on its signs, so it stays open to 13 ft 6 in trucks.

## 0.0.685 — 2026-12-24

- Newer official bridge heights and weight limits for every state in the lists, from the 2026 federal file and newer state lists. Gasket now has 4,510 bridges with a weight limit (2,190 before) and 2,171 railroad bridges with an official height (1,444 before).
- Oklahoma, Texas and Washington weight limits.
- Fixed: truck routes between San Antonio and Austin were refused because the federal list says a bridge over I-35 has 1 ft of room. 13 impossible freeway heights like that are out of the list. On other roads, a height of 5 ft or less is now shown as unknown instead of closing the road.

## 0.0.684 — 2026-12-23

- Bridge weight limits for six more states: Georgia, Arkansas, New York, North Carolina, Oregon and Missouri. Gasket now knows the limits of 2,190 bridges in 12 states, up from 879 in six.
- Missouri's list is from 2018, so its 111 bridges only give a warning. They never cause a detour.

## 0.0.683 — 2026-12-23

- Planning keeps its speed while your screen is off or another app is open. Before, it slowed to a crawl.
- Fuel stops for big tanks are planned several times faster. In testing the plan cost at most 15 cents more on trips of about $1,200.
- A departure time that would meet a hazard you decline automatically is skipped, and Gasket tries the next one. Before, it stopped to ask and started the search again. It now asks only when every checked time is crossed out.
- Traffic for the way there and the way back is read at the same time, and a finished plan is reused for 45 minutes instead of 10.

## 0.0.682 — 2026-12-23

- Truck routes now check posted bridge weight limits: 879 bridges in Kentucky, Pennsylvania, Minnesota, Illinois, Wisconsin and Kansas. Gasket goes around a bridge your rig is certainly too heavy for, and warns when it isn't sure. Limits for single trucks don't stop a tractor-trailer.
- 456 weak main road bridges across the US, whose limits aren't known, get a note to watch for a sign. They never cause a detour.

## 0.0.681 — 2026-12-23

- Leaving from a stop on a saved trip now makes a new trip from there: only the places still ahead, the fuel you say you have, and new routes. Gasket asks whether to keep or delete the old trip. The old one is deleted only after the new one is saved.
- A round trip made this way still ends where you first started.
- Truck routes now check bridges you drive across, such as covered bridges and old steel ones, whose own framing is too low for your rig (2,476 in the US). Gasket goes around the certain ones and warns about the rest.

## 0.0.680 — 2026-12-23

- Includes 0.0.678 and 0.0.679 (the demo vehicles), which never shipped. No other change you'd notice.

## 0.0.679 — 2026-12-23

- Includes 0.0.678 (the demo vehicles), which never shipped.
- Fixed: on a narrow screen, the tread depth of a dual tire could be cut off in its box.

## 0.0.678 — 2026-12-23

- Demo vehicles have every tire filled in, trailers and spares included. The Tundra, the Isuzu box truck and the class C motorhome have broken A/C, and the articulated bus has none, so you can try the no-A/C part of Automatic hazard decline.
- Thirteen of the fifteen demos show a checked photo from Wikimedia Commons, credited under the picture. The two motorhomes keep a drawing: no matching photo was found.
- Trucks, buses and motorhomes can have up to three rear axles, each with two or four tires, and truck tire sizes such as 295/75R22.5 and 11R24.5. Duals that differ by more than 4/32 in get a warning.
- Trailer tires can be entered by measured tread depth.
- Fixed: when Wikimedia Commons was too busy to answer, Gasket took it for "no photo" and waited a day. It now asks again after 15 minutes.
- Demo vehicles nobody edited are updated. For an edited one, remove it and add its set again.

## 0.0.677 — 2026-12-23

- Truck routes no longer round your rig's height, width, length or weight up. A 13 ft 6 in, 8 ft 6 in wide, 80,000 lb rig was refused at signs with exactly those limits, which caused long ways around.
- The same for low bridges: one listed at exactly 13 ft 9 in no longer counts as too low for a 13 ft 6 in rig. The 3 inch safety margin stays.
- Heights for about 210 more railroad bridges, from Missouri, Indiana, Colorado and Kansas, plus US 87 in Dalhart (the road was lowered; now 15 ft 3 in). Four Montana bridges without a height sign count as 15 ft.
- Tractor-trailers get the higher weight limit many bridges have for them, such as the George Washington Bridge. This, the 39 ft limit on CA 175 and the 60,000 lb limit on Teton Pass need Gasket Truck Routes 0.1.3 on your Umbrel.
- Automatic hazard decline has a new part for vehicles without working A/C: cross out times when it feels hotter than your limit, and optionally wet weather or fog. It is off until you turn it on.
- Fixed: refreshing traffic could reject a plan that hadn't changed, saying it no longer reached a leg in time.

## 0.0.676 — 2026-12-23

- Hidden stations and bad CITGO stations are now at the top of Settings → Map & stations. Hidden stations are listed by name and address again, so you can tell which one to use again. Savings links to the bad CITGO list too.
- The same page now lists CITGOs where you chose to count Walmart+ on diesel, which no menu showed.
- Settings → Trip defaults has an Energy prices card: your home electricity rate (was under Savings), how recent EV prices should be, and whether to allow chargers without a price (both were inside a closed tile under Connections & usage).
- Demo vehicles are redone: fifteen in four sets (Everyday, Towing, Semis and box trucks, Buses and motorhomes), with sourced sizes, weights and mileage where they exist. Add or remove a set at a time in Settings → Help & troubleshooting. Demo vehicles nobody edited are updated.
- Fixed: adding or choosing a demo vehicle no longer changes your trip settings.
- Fixed: a lookup could wipe a mileage log entry or a charging curve number you hadn't added yet, and the climate page ignored the first tap after typing.

## 0.0.675 — 2026-12-23

- Includes 0.0.674 (the lost tank size fix), which never shipped.
- Fixed: your trip templates no longer change when you use them. Picking another vehicle in a trip, adding the demo vehicles or opening a trip changed the default template. Now it changes only when you save, reset, rename, delete or make it the default, or change one of its timing, energy, hazard, EV price or rest stop choices in Settings.
- A trip started from a template you saved now starts with that template's vehicle. If you never saved one, trips still start with the vehicle you picked last.
- Gasket can't restore what a template had before this fix. Check yours once in Settings → Trip defaults and save it.

## 0.0.674 — 2026-12-23

- Fixed: a tank size (or a name, mileage or other number) you were still typing for a car could disappear when a lookup finished, leaving Save greyed out. The text and cursor now stay, and it saves when you leave the box.

## 0.0.673 — 2026-12-23

- Commercial vehicles now come from NHTSA's full VIN database and recall records, stored in the app, so the menus also work offline.
- Motorhomes are listed by their own names, such as Thor Motor Coach, Winnebago, Entegra, Jayco and Coachmen. One that was never recalled still needs Custom.
- The fuel is filled in when NHTSA lists only one for a commercial model, and the recall check uses NHTSA's own name for it.
- Buses now get bus routes: they can use roads closed only to trucks, but stay off parkways and freeways closed to trucks and off bus-only roads. Saved buses switch by themselves; get routes again for a saved trip.
- A bus with no size entered is taken as 45 feet long and 54,000 pounds.

## 0.0.672 — 2026-12-23

- Starting Gasket should be faster: it no longer reads every station it has ever recorded before it shows the map. The first start after this update builds a list in the background, so some older stations may appear a little late.
- Route weather is faster: about half the requests on a long trip, with forecasts, air quality and warnings read at the same time.
- Weather warnings for seven Maryland zones that couldn't be read before now show where they apply.
- The log now shows what slowed the start, and how long each weather source took.

## 0.0.671 — 2026-12-23

- Add car now asks Consumer or Commercial first, then the vehicle type.
- Consumer: vehicles from the EPA's list, or Custom. Commercial: semi tractors, box trucks, buses, motorhomes and heavy-duty pickups from NHTSA's list, or Custom.
- Vehicle types only name the fuels that exist: Gas / Diesel for commercial; Gas / Diesel / E85 / CNG / Hydrogen for consumer (the EPA lists CNG vehicles, not LNG).
- Commercial vehicles need your own city and highway mileage, because the EPA doesn't rate them. The kind you pick also sets up truck routes and weigh stations.
- Switching between types while adding a vehicle no longer clears what you entered.
- The second "Vehicle type" menu is now called Speed curve, and "Commercial truck" is now "Weigh stations as rest stops".

## 0.0.670 — 2026-12-23

- Truck routes: much less data between your Umbrel and your phone, which made long trips take many minutes to route away from home. Update Gasket Companion on your Umbrel to 0.1.22 for this.
- Towing and big-rig trips now count the hills on your route and the wind forecast for the hours you're on each stretch, in fuel use, range and fuel stops.
- They replace the flat 5% extra fuel. Miles where either one can't be read keep the 5%.
- The towing card says how much fuel hills and wind add or save, and what couldn't be read. These are estimates.
- Truck routes use the hills already on your Umbrel's map. Car routes download heights, about 2 to 3 MB per 100 miles the first time.
- Trips without a trailer don't change.
- Date and time picker: a time chosen the instant it opens is no longer put back.

## 0.0.669 — 2026-12-22

- Truck trips with many stops no longer ask your Umbrel for everything at once, which could make it refuse some legs or skip their bridge checks.
- If the truck router is busy, or restarting for a few seconds, Gasket now waits and tries again.

## 0.0.668 — 2026-12-22

- Truck routes now stay off railroad bridges listed too low for your rig. They also go around railroad bridges with no known height, except over interstates.
- If no way around is found, the route is still shown, with a red warning that names each bridge. US only for now.
- Truck routes say whether roads closed to trucks were checked. Update Gasket Truck Routes on your Umbrel to 0.1.2 to have them checked. Your map doesn't need to be installed again.
- When something wasn't checked, Get routes again asks your Umbrel for new routes, including the roads beside rest stops.
- Trips saved before this say in red that these weren't checked, until you get their routes again.

## 0.0.667 — 2026-12-22

- Garage: on phones, the VIN box now has its own line, so a whole VIN fits. Look up and Scan are below it.
- Includes everything in 0.0.666, which had no APK.

## 0.0.666 — 2026-12-22

- Truck routes are now chosen on the Route step. For a rig that needs one, weather, fuel stops, range, rest stops and arrival times all follow the truck's own roads. Up to three routes for each stretch come from your Umbrel.
- Hazards has a new card for your rig: possible low bridges, low bridges the route was kept away from, and truck bans at the hour you leave. If the bridge check fails, it says so in red.
- On the Departure step, the Google Maps links follow the planned roads. If their miles differ in a way that matters, Gasket shows both numbers and offers to update the plan.
- If there is no truck route, Gasket says why. Car routes are your choice only, and are marked as not checked for your rig.
- Truck tolls show as not known instead of using the car price.
- Trips you saved before still open with their old plan, marked as planned on car roads.
- Garage: a car that becomes a different vehicle no longer keeps the old one's DEF entry, size or towing mileage. Trailers stay.
- Garage: a typed VIN no longer disappears when the page updates before you tap Look up.

## 0.0.665 — 2026-12-22

- Towing: gas and diesel trips now plan fuel stops for your trailer. Enter your own towing mpg on the trailer's page, or let Gasket estimate it from the trailer's shape, size and weight and your speed. Fuel stops are planned with extra to spare (15% with your own number, 30% with an estimate); trip cost uses the expected mileage.
- If something is needed first, such as the loaded weight, Gasket names it and takes you there instead of planning with your mileage without a trailer.
- Motorhomes, box trucks and semis can have their own size, so they can get a truck route without a trailer.
- Diesel exhaust fluid (DEF): enter your level and how much you use, and the Departure step shows gallons used and where to refill. Few stations list a DEF pump, so most say "Probably has DEF at the truck pumps; check first". No prices.
- Hills and wind aren't counted for each trip yet. Electric and hydrogen trips don't count the trailer.

## 0.0.664 — 2026-12-22

- Automatic hazard decline replaces automatic approval. Pick the hazards you don't want to drive in (Settings, Trip defaults). Departure times that meet one start crossed out on the Summary map, with the reason. Restore any you're okay with, and they stay restored. Nothing is picked at first, and your old approval choices are not carried over.
- The Summary map keeps up much better while you scroll through departure times with a lot of weather on the map.
- A gas search that fails or is cancelled without finding anything no longer clears the stations you already had.

## 0.0.663 — 2026-12-22

- Much faster traffic checks when comparing many departure times. Quiet roads are read a few times a day instead of every 15 minutes, and Gasket estimates the times in between; busy roads are read more often. The trips it recommends still get a traffic reading for their own departure time.
- Traffic is read at up to 12 sections a second (was 6).
- A route's traffic check could fail as "cancelled" when another route dropped a reading they shared. Fixed.
- Truck routes: drive times now include traffic at the hour you leave, so big cities no longer look too quick. Truck bans that depend on the hour are followed, using the time each leg starts.

## 0.0.662 — 2026-12-22

- Google traffic: Google now rounds the trip time it shows, and Gasket was throwing out some good traffic readings because of it. Those are used again.
- A trip section Google has no route for (for example, two stops at the same point) no longer fails the whole trip's traffic or says Google's format changed. That section uses normal drive time.
- When several routes are checked at once, the status bar now counts the sections read, and says so if nothing new has arrived for a minute or more.

## 0.0.661 — 2026-12-22

- Truck routes: with a trailer hooked up on a gas or diesel trip, the Departure step can plan a route for your rig's height, width, length and weight, and open it in Google Maps one fuel stop at a time. Needs the Gasket Truck Routes app (0.1.1) and Gasket Companion (0.1.21) on your Umbrel, with a map installed that covers the trip.
- Low bridges: routes are checked against 18,745 low US bridges in the federal list and go around them when they can. If a route probably still goes under one, a red warning names it and Gasket asks before opening that link. The list has no heights for railroad bridges and doesn't cover Canada. Posted signs come first.
- Trailer height: a new side view under the trailer drawing, with a handle to drag once you unlock it, or type feet and inches. A trailer has no height until you enter one, and truck routes need it. Total length, weight and hazardous load go in Rig size for truck routes.
- Towing? Buttons that open car directions now ask first and offer your truck route.
- Range still uses your vehicle's normal mileage. Towing uses more, so fill up at each stop and keep extra.
- Google Maps routes with a step of exactly "0.7 mile" are read correctly.

## 0.0.660 — 2026-12-22

- Same app as 0.0.659, which was never published because two automatic tests failed. The tests are fixed.

## 0.0.659 — 2026-12-22

- Towing? A new Stations step after Stops lets you look at each planned fuel stop from above and from the street, and rule out the ones your rig won't fit. Gasket plans around them, shows the change in cost and time, and remembers your answers for that rig.
- Love's, Pilot, Flying J, TA and Petro are assumed good for a rig; you can change that. Stations you haven't checked stay labeled "Layout not reviewed".
- Not towing? Turn the step on for a trip in Parameters → Fuel stops.
- Fuel use and range still don't include towing, and the step says so.

## 0.0.658 — 2026-12-21

- Taps are no longer lost when the status bar appears or goes away under your finger, on any screen.

## 0.0.657 — 2026-12-21

- Trim menu: the last trim no longer ends with a full stop, and is no longer missing when Brave Search adds a sentence after its list. Saved trim lists are looked up again once.

## 0.0.656 — 2026-12-21

- Garage: Edit car, Reorder cars and + Add car sit at the top right of the Your car tile, in the heading's row. On very narrow screens they go on one line under it.
- Add/edit car: lookups show in the status bar and the car's tile as soon as you pick a version. When fueleconomy.gov is slow or down, the saved EPA list answers after about a second. Brave Search is asked for the tank size before the spare tire.
- Gas vehicle menus no longer list plug-in hybrids, including in the version list and while menus load. Without the saved EPA list, a built-in list of plug-in hybrids is used.

## 0.0.655 — 2026-12-21

- Add/edit car: picking the engine now starts the EPA lookup and everything after it (tank size, spare, tires, recalls, photo) the first time, even while fueleconomy.gov is down. Before, the first pick could be lost if the editor redrew while the saved EPA list was being read.
- Garage: the photo button is now Search online / browse files. The Garage's New photo button is gone; the car editor has the same choices.

## 0.0.654 — 2026-12-21

- Republish of 0.0.653 (car photos, trim menu, tank answer, Reorder cars, plug-in hybrid savings explained).
- Garage: Edit car, Reorder cars and + Add car stay on one row on narrow screens with any font, shrinking the text slightly only when needed.

## 0.0.653 — 2026-12-21

- Garage: car pictures skip photos of parts (engines, hybrid systems, batteries), and PHEV, Prime and Plug-in Hybrid count as the same name, so a 2025 RAV4 PHEV gets a picture of the car.
- The trim menu shows as soon as year, make and model are picked, instead of waiting for the engine (a 2025 RAV4 PHEV showed no trims).
- Brave Search's tank answer and its buttons sit right under the tank box, above Commercial truck.
- Edit car order is now Reorder cars. The Garage buttons fit their text and line up on the right.
- Plug-in hybrid trips: when the battery costs more per mile than gas at your home electricity rate, the plan says so ("$0.60 more than gas only"), with the cost per mile both ways and the rate below which electricity pays. It also says the electricity cost includes the charge you leave with.

## 0.0.652 — 2026-12-21

- Republish of 0.0.651 (home companion sign-in prompt, EPA vehicle list offline, typing kept when a help button appears). A map test now waits for the bottom sheet to settle; no app change.

## 0.0.651 — 2026-12-21

- Republish of 0.0.649 (home companion sign-in prompt, EPA vehicle list offline).
- Typing into a box right as it appears is no longer lost when Gasket adds its (?) help button.

## 0.0.650 — 2026-12-21

- Republish of 0.0.649 (home companion sign-in prompt, EPA vehicle list offline). Two browser tests waited on the wrong thing; no app change. Gasket Companion 0.1.20 is out.

## 0.0.649 — 2026-12-21

- If your home companion is signed out of Google, Gasket asks you to sign in again before a scan uses it, like the bot check, with a notification that clears once it's fixed. Needs Gasket Companion 0.1.20.
- Garage: Edit car, Edit car order and Add car share one row.
- With the EPA vehicle list on your phone, the Plug-in hybrid menus list only plug-in hybrids, and the Gas menus leave out plug-ins and battery EVs. This works while fueleconomy.gov is down.
- Settings → Data downloads has the EPA vehicle list, with its date and size, and Download/Update and Delete. Gasket now asks before downloading it when fueleconomy.gov can't be reached. When the site is down and you have the list, it checks the Internet Archive once a day (not on mobile data) and offers a newer copy.

## 0.0.648 — 2026-12-21

- Republish of 0.0.647 (plug-in hybrids) with the build check fixed.

## 0.0.647 — 2026-12-20

- **Plug-in hybrids.** Add car has a Plug-in hybrid type, filled in from the EPA: electric range, kWh per 100 mi, blended or not, hybrid mpg and 240 V charge time. You can override electric range and usable battery for a worn battery, and a saved car the EPA lists as a plug-in hybrid gets a "Set up as plug-in hybrid" offer instead of being changed for you.
- Settings → Savings → Home charging: your home electricity rate ($/kWh).
- Trips for a plug-in hybrid: fuel stops are planned on the gas tank alone, and the battery only lowers the cost. Gasket follows the car's own battery-first behavior and never asks you to switch modes. Parameters asks how charged the battery is when you leave (Full by default) and has a "Can plug in here" switch for each destination and rest stop. Electric range is reduced for highway speed, weather and blended models. The plan splits the cost into gas and electricity, with "saved vs gas only".
- A Hold mode tip appears when saving the battery for city driving at the end of a leg would save money. It is only a tip, never part of the plan.

## 0.0.646 — 2026-12-20

- Timing now offers Daytime rests and Overnight + daytime rests. Gasket plans breaks inside your time windows (45 minutes after every 4 hours of driving by default), shows when you'd reach each one on Stops, and looks for rest stops only when you ask.
- Hours I won't leave is now under Advanced on the time windows page. "Plan around overnight rests" is now called Overnight rests.

## 0.0.645 — 2026-12-20

- Garage: Edit car order. Drag cars by their handle or use the arrows to set the order your cars are listed in everywhere. Edit is now Edit car.

## 0.0.644 — 2026-12-20

- Shared trip files now include when you leave, when you head back, each destination's times and rest-stop times, and opening the file restores them. If those times have passed, Gasket asks whether to keep them or choose new ones.
- Exact times now have the "Allow dates and times in the past" switch, for hypothetical trips.
- Fixed: an imported round trip no longer gets switched back to one-way on the Route step.

## 0.0.643 — 2026-12-20

- Republish of 0.0.642 (near-end fill within your top-up distance, Head back times honored, shared trips open as round trips), which never shipped because a check depended on the computer's time zone.

## 0.0.642 — 2026-12-20

- "Fill up near the end" now stops within your top-up distance of the destination, even when the automatic trip picks the fastest plan after traffic. Replans also keep your "Extra to drive around there" miles.
- Round trips wait until your Head back time before the way back, in the plan and the itinerary.
- Shared .gasket trips mark the way back and open as round trips.

## 0.0.641 — 2026-12-20

- Republish of 0.0.639–0.0.640 (the trip template), which never shipped.
- You can keep several trip templates (Settings → Trip defaults: new, edit, make default, rename, delete). With more than one, Basic and Advanced ask which template the trip starts from, and "Save these settings as my template" can save into any template or a new one.
- Fixed: on the Google map, a price bubble that was gliding into place when the map attached could stay drawn off its dot.

## 0.0.640 — 2026-12-20

- Republish of 0.0.639 (the trip template), which never shipped. Also fixed: the template can't be opened in the middle of setup (its Settings entry waits until setup is done), and "Save these settings as my template" is no longer covered by the scroll arrow.

## 0.0.639 — 2026-12-20

- Settings → Trip defaults is now a trip template. "Edit trip template" walks the trip planner's own steps without a route: vehicle, route options, reserve, fill mode, minimum fill and its override, restrooms and brands, cheap stations near the ends, arrival choices, planning priority, timing and energy. New trips start from it; saved trips keep their own settings.
- Also new: "Reset to Gasket's defaults" in the template, and "Save these settings as my template" in a trip's Parameters.

## 0.0.638 — 2026-12-20

- The Home companion address can be a Tailscale IP over http (http://100.x.y.z:8421), not only a ts.net name. Gasket sends it only while Tailscale is on, and otherwise asks you to turn Tailscale on.

## 0.0.637 — 2026-12-20

- Republish of 0.0.636, which never shipped (a check timed out). Includes route centering that leaves room for the API request counter, and stations showing their own brand's logo.

## 0.0.636 — 2026-12-19

- Centering a route, its stops or hazards now leaves room for the API request counter and everything else at the top of the map, and fits again when the counter grows.
- Stations show their own brand's logo: Murphy USA no longer shows a speedometer icon that looked like Speedway's, and nearby stations of other brands no longer borrow a tracked brand's logo. Exxon shows its letter badge.

## 0.0.635 — 2026-12-19

- Republish of 0.0.633–0.0.634, which never shipped (checks failed). Includes the green best-price label shown below the top bar with a line to its station, the list and best price skipping what the bottom sheet covers, and other fill rules overriding the minimum fill.

## 0.0.634 — 2026-12-19

- Republish of 0.0.633 (its checks failed), with fixes: Search this area and Rediscover read the whole screen again, including what's under the list. Only the list and the green best price skip what the list covers.
- "Only stop when it's worth filling" no longer blocks your other fill rules. "Fill up near the end", filling up at a destination along the way, and "Extra to drive around there" still get their stop, even below your minimum fill, and that stop says why. A new switch, "Let my other fill rules override this" (on by default, saved per trip and in Trip defaults), lets the minimum fill win instead, and Warnings names the rule that gave way.

## 0.0.633 — 2026-12-19

- The cheapest station no longer loses its green label when it sits behind the buttons and chips at the top of the map. Its label shows just below them, with a line to the station.
- Stations hidden under the bottom sheet no longer count as in view, for the green best price, the list and Search this area.

## 0.0.632 — 2026-12-19

- New "Only stop when it's worth filling" switch in trip settings and Trip defaults. Gasket only plans a stop once the gauge is low enough, or enough gallons or percent of the tank are empty, so no more 0.4 gal top-ups. Each stop also buys at least that much. A warning explains it can cost savings.
- The "Website check needed" notification now goes away once you finish the check, skip it, or the scan ends.

## 0.0.631 — 2026-12-18

- Republish of 0.0.630: its build couldn't reach GitHub and a tire test failed at start-up. No changes.

## 0.0.630 — 2026-12-18

- Republish of 0.0.627–0.0.629, which never shipped (checks failed). Includes per-trip settings, the 3-second status chevron and the vehicle-compare fix.
- Settings you change in a new trip before picking a route stay with that trip. Your defaults change only in Settings → Trip defaults. The car you last picked in the Garage stays your car.
- Fixed: closing a trip while its station search runs in the background no longer loses the plan it had.

## 0.0.629 — 2026-12-18

- Republish of 0.0.627/0.0.628, which never shipped (checks failed). Includes per-trip settings, the 3-second status chevron and the vehicle-compare fix.
- Per-trip settings, fixed further: leaving a trip (closing it, opening another or starting a new one) keeps that trip's settings and car even if it wasn't replanned; Continue reopens a trip with its own settings; a search that finishes after you close a trip saves that trip's settings; the car you last picked in the Garage stays your car.

## 0.0.628 — 2026-12-18

- Republish of 0.0.627, which never shipped (a check failed). Includes per-trip settings and the 3-second status chevron.
- Fixed: a trip comparing vehicles now reopens with the vehicle you last picked, so its saved plan can be reviewed without planning it again.

## 0.0.627 — 2026-12-18

- Each saved trip now keeps its own settings and vehicle. A trip you plan for someone else opens with their preferences, and editing it doesn't change your own. New trips start from Settings → Trip defaults, and shared trip files carry the trip's preferences too. Older saved trips open once with your defaults, then keep their own.
- Status bar: when the other tasks finish, the down chevron stays put for 3 seconds before the ✕ moves into its spot, so a tap meant for the chevron can't cancel a task. A new task still brings the chevron back right away.

## 0.0.626 — 2026-12-18

- Google build: the map looks exactly like Google's own again, light and dark, with nothing hidden. Gasket's price bubbles and pins stay on top of Google's place names.
- Trips: under "Prefer stations known for good restrooms" come Brands, then a new switch "Use the cheapest station near your start or destination", then its miles (default 20) when it's on. Nothing changes for existing trips.
- Sharing a trip now sends a small .gasket file (a few KB) instead of a long block of text. Opening that file from Files, Messages or email asks to open the trip in Gasket. Trips shared as text still import.
- The Umbrel store moved to https://gasket.sanzone.net/umbrel.git. Re-add it there in Umbrel to keep getting companion updates.

## 0.0.625 — 2026-12-18

- Google build: Google's state, country and neighborhood names and its business icons no longer sit on top of your route and price bubbles, on the main map or the small maps. Road and town names stay. Dark mode uses Gasket's own dark map colors, close to Google's.
- Trips: with "Prefer stations known for good restrooms" on, stops within 20 miles of where you start or of a destination now go to the cheapest station, since you just used a restroom there or soon will. You can change the distance, or set 0 to turn this off.
- The optional top-up near your destination now looks 20 miles out instead of 1, on older saved trips too.

## 0.0.624 — 2026-12-18

- Google build: the small maps now show Google's map too, not just the main map. That covers trip route options, stop proposals, hazard maps (trip, rest timing, time windows) and the vehicle comparison map. Lines, pins and labels are drawn on top as before and scroll with the page. The Libre build, and phones where Google's map can't load, keep OpenStreetMap.

## 0.0.623 — 2026-12-18

- Home companion settings: Test connection and Open in browser (was "Open externally") each take half the row and have icons, a radar for testing and the usual open-outside arrow. Less empty space under them at the bottom of the card.

## 0.0.622 — 2026-12-18

- Republish of 0.0.621, which never shipped (two checks failed). Includes 0.0.621's per-destination arrival choices and leaving part-way.
- Fixed: on an electric car, a trip planned without opening Parameters stopped with "Select at least one destination that has a charger". The new arrival options were quietly turning on destination charging.

## 0.0.621 — 2026-12-18

- Trip → When you get there: each destination along the way, and your final destination (back at the start on a round trip), now has its own choice: **Fill up near the end**, **Extra to drive around there** (you set how many miles), or **Keep what I have**. This replaces the two "arrive with the most gas" switches; saved trips keep what they had.
- Reopening a saved trip with stops along the way asks where you're leaving from. Pick a destination, say how much fuel you have, and Gasket plans the rest of the trip from there. "Plan the whole trip" goes back to the full plan.

## 0.0.620 — 2026-12-18

- Settings → Connections & usage → Home companion: a new Open externally button next to Test connection opens the companion's page in your phone's default browser. It only needs the companion address.

## 0.0.619 — 2026-12-18

- The cheapest current price on the map is green again when you pan around. An older, out-of-date price that happened to be cheaper used to stop any station from turning green (common in areas scanned a while ago). Old prices still show faded and never turn green.

## 0.0.618 — 2026-12-16

- Republish of 0.0.616 (0.0.617 didn't build either).

## 0.0.617 — 2026-12-16

- Republish of 0.0.616, which didn't build (a test checked a row that is hidden on that trip).

## 0.0.616 — 2026-12-16

- Trip → Parameters → When you get there: "Arrive with the most gas" is now two switches. One fills the tank at the last stop before each destination along the way. The other fills it at the last stop before your final destination (or before you get back to the start on a round trip). With both off, Gasket just keeps your buffer. A trip saved with the old choice turns on the final-destination switch.

## 0.0.615 — 2026-12-16

- Automatic exact-time planning now picks fuel stops with traffic (and traffic energy estimates) included, so a stop stays reachable when traffic lowers your mileage.
- Hazards map: A and B sit beside the route, like the time-window maps.
- The status bar shows when Gasket is getting the EPA's saved vehicle list.
- Home companion Google check: Open shows an external-link icon, then Done with a check mark; the companion reloads its page so the check is on screen (companion 0.1.19).

## 0.0.614 — 2026-12-16

- Republish of 0.0.612, which didn't build (0.0.613 didn't either).

## 0.0.613 — 2026-12-16

- Republish of 0.0.612, which didn't build.

## 0.0.612 — 2026-12-16

- fueleconomy.gov has been down for maintenance for days, which left the add-a-vehicle menus empty. Gasket now says so and fills the menus from the EPA's own vehicle list as saved by the Internet Archive (downloaded once, about 2 MB). If that can't load either, it offers NHTSA's vehicle list, and you enter the mileage yourself.

## 0.0.611 — 2026-12-16

- Midgrade, premium and diesel searches through your home companion now run many areas at once on one Google Maps page, like regular gas (companion 0.1.18).

## 0.0.610 — 2026-12-16

- Removed the separate Forget all button: Settings → Your data → Delete selected data → Station locations and prices now does the full clear, saved trips included.

## 0.0.609 — 2026-12-16

- Settings → Your data → Remembered stations → Forget all removes every station, price, searched area and saved trip, so the map starts empty and everything is searched again. Before, saved trips quietly brought their stations back at the next start.
- Google search result pages are always fetched fresh instead of possibly coming from the cache.
- When a station's list price and its own price record disagree, Gasket now uses the record's price (what the station's details show) instead of showing no price (companion 0.1.17).

## 0.0.608 — 2026-12-16

- Refreshing saved regular prices now searches those areas again the way discovery does, so it is as fast as a search and also finds new stations.
- A search that keeps getting no answer from Google's fast results page switches to the ordinary readers instead of retrying the same areas.
- Before a scan uses the home companion, Gasket checks that it is reachable and not waiting on a Google check; if it is waiting, Gasket asks you to clear the check first. If it can't be reached, regular prices are read on the phone.
- Google's "unusual traffic" page (/sorry/) is recognized as a check on the phone and the companion (companion 0.1.16).

## 0.0.607 — 2026-12-16

- Republish of 0.0.604 (companion for regular prices, limited-view notification, past-time trips) with the test failure fixed.

## 0.0.606 — 2026-12-16

- Republish of 0.0.604 while an automated test failure is investigated. No app change.

## 0.0.605 — 2026-12-16

- Republish of 0.0.604 (an automated test failed, so it published no app files). No app change.

## 0.0.604 — 2026-12-16

- Settings → Home companion: new **Use it for regular prices too** switch. With it on, regular prices are read by your signed-in companion as well, not by this phone.
- When Google Maps gives this phone its limited view (missing stations or prices), Gasket sends a notification saying prices will be incomplete, at most once a day.
- Trips with **Allow dates and times in the past** on no longer stop with "its departure hour had already passed".

## 0.0.603 — 2026-12-16

- Republish of 0.0.601 (another test check still expected no-hazard times to be locked). No app change.

## 0.0.602 — 2026-12-16

- Republish of 0.0.601 (a test still expected no-hazard times to be locked). No app change.

## 0.0.601 — 2026-12-16

- Price labels sway less when they appear or move: about one small swing (just over 1°) that settles in under half a second.
- Departure times: times on a route with no hazards stay grayed out but can now be checked, so you can mark them Don't leave. Select all includes them.

## 0.0.600 — 2026-12-16

- Republish of 0.0.599 (its automated checks failed on a timing-sensitive test, so it published no app files). No app change.

## 0.0.599 — 2026-12-16

- Google map: station dots and price labels now update while you pan and zoom, about five times a second, not only after the map stops. Dots get their new size when your finger lifts.
- Time windows: new switch **Allow dates and times in the past** for planning a hypothetical trip. It appears under the Time windows (or Nightly rest & windows) tile header in Timing when you choose time windows or overnight rests, and above the Window planner in Trip time windows. With it on, windows that have already passed are accepted, and the trip leaves at its own earliest departure. Traffic and weather forecasts don't exist for past times, so those checks may be incomplete.

## 0.0.598 — 2026-12-16

- The short-leg route fix now takes effect right away. 0.0.597 could keep reusing a broken route answer saved by the previous version for up to 2 hours. Gasket no longer saves or reuses a Google Maps answer that has no route line.

## 0.0.597 — 2026-12-16

- Trips with a very short leg (about a mile across town) work again from a Google Maps link. Before, that leg came back with no route line and the whole trip failed with "did not provide usable route geometry".

## 0.0.596 — 2026-12-16

- Republish of 0.0.595 (its build failed a test).

## 0.0.595 — 2026-12-16

- The loading screen now stays up until Gasket has found you, so the map opens on your location with your stations already drawn (at most about 7 seconds if no location comes).
- Faster start: the phone starts finding your location as soon as the app opens, while the rest of Gasket loads, instead of afterwards.
- Google build: price bubbles no longer vanish for a moment after you pan or zoom before gliding to their new spot. The old bubble now stays until the new one is drawn.
- The debug log's startup entry now lists the slowest-loading parts of the app.

## 0.0.594 — 2026-12-15

- Price bubbles on the map now move: they pop out of their station's dot when they appear, shrink back into it when they go, glide to their new side of the dot when they move, and sway a little around the dot afterwards. Both builds; off when Android's animations are turned off.
- Google build: station dots no longer blink when the map zooms (a resized dot is drawn before the old one is removed). Dots also pop in and shrink out.

## 0.0.593 — 2026-12-15

- Google build: dragging and pinching the map now moves Google's map directly, at its own speed, instead of moving the app's map and asking Google's to follow every frame. The app catches up when the map stops. Taps on stations, buttons and the map work as before.

## 0.0.592 — 2026-12-15

- Same as 0.0.590 (its download wasn't published): Google Maps routes work again, the home companion is used only for prices that need your Google account, and the smoother map from 0.0.589.

## 0.0.591 — 2026-12-15

- Same as 0.0.590 (its download wasn't published): Google Maps routes work again, the home companion is used only for prices that need your Google account, and the smoother map from 0.0.589.

## 0.0.590 — 2026-12-15

- Routes from Google Maps work again: Google changed how its directions page sends the road shape, so Gasket got the route list but no road to draw and said "The Maps website did not provide usable route geometry". Gasket now asks for the readable version.
- Includes 0.0.589's smoother map (0.0.589's own download wasn't published).
- The home companion is only used for prices that need your Google account (midgrade, premium and diesel). Regular prices, including big map scans, are read on your phone again, and if Google wants an "are you human?" check for them, it opens on your phone instead of sending you to the companion.

## 0.0.589 — 2026-12-15

- Smoother map: while you drag, pinch or fling the map, Gasket asks your phone for its fastest screen refresh (120 Hz on phones with Smooth display on) and lets it go a moment after the map stops. Pinching no longer redraws every station dot each frame: the labels update once when you let go.
- The debug log now records how many frames per second the map managed for the first few map gestures, and the screen's refresh rate (with a note if Smooth display or Battery Saver keeps it at 60 Hz).

## 0.0.588 — 2026-12-15

- Same as 0.0.587, whose APKs weren't published (a new test was too impatient on the build server). Google build: labels and lines stay glued to Google's map; drawing an area clears the screen.

## 0.0.587 — 2026-12-15

- Google build: station prices, dots, your location and drawn areas are now drawn by Google's map itself, so they stay glued to the map while you pan and zoom instead of trailing behind it. Tapping a station works as before.
- Draw an area: drawing now clears the screen. Map labels and the app's buttons hide, and a back arrow at the top left leaves drawing (the Cancel button is gone).

## 0.0.586 — 2026-12-15

- Home companion: when Google asks the companion to prove it's human, the scan now pauses instead of stopping, and the banner says the check is on your home companion. Open goes to the companion's page (tap Open the sign-in browser there to see Google's check), then the button turns into Done, which continues the unfinished areas. Before, Open showed Google on the phone, which can't clear the companion's check.

## 0.0.585 — 2026-12-15

- Same as 0.0.584, whose APKs never got published (a test run failed once, then passed on a rerun). Google build: Google's map now actually shows, and the debug log says which base map is in use and why.

## 0.0.584 — 2026-12-15

- Google build: Google's map now actually shows. In 0.0.582 and 0.0.583 the app looked for Google's map in a way that never found it, so it quietly kept OpenStreetMap.
- The debug log now says which base map is in use and why (Libre build, Google Play services missing, or Google's map ready and drawn).

## 0.0.583 — 2026-12-15

- Obtainium now really picks the Google build by default. In 0.0.582 GitHub listed the Libre file last, so a new Obtainium entry could pick Libre. The Libre files are now named `…-arm64-v8a-libre.apk` and `…-universal-libre.apk`. If you set a Libre filter for 0.0.582, update it from the README.

## 0.0.582 — 2026-12-15

- Google build: the main map is now Google's own map, like Amidst's Google build. Stations, routes and the area you draw sit on top of it as before. Needs Google Play services; without them it falls back to OpenStreetMap by itself.
- A Libre build stays available for OpenStreetMap only. Both install over each other and keep your data. Obtainium picks the Google build by default; the README has a filter for always getting the Libre one.

## 0.0.581 — 2026-12-15

- Draw an area to update: on the map's refresh menu, choose Draw an area · No API and draw around just the stretch you care about, such as a corridor along a highway. The line can't cross itself; bring it back near where it started and it closes by itself. Gasket then searches only the search areas your outline touches (each one whole), not everything on screen: fewer searches and fewer Google checks.

## 0.0.580 — 2026-12-15

- Midgrade, premium and diesel searches read Google's 100-station result pages like regular does, instead of scrolling the list, when those pages carry the other grades (signed in to Google, as on the home companion). Otherwise they scroll as before.
- Gasket Companion 0.1.15 keeps its warm tabs for those searches too.

## 0.0.579 — 2026-12-15

- The home companion can be reached over Tailscale without https: use its Tailscale name, http://<umbrel-name>.<tailnet>.ts.net:8421. Every other address still needs https.

## 0.0.578 — 2026-12-15

- Settings → Connections → Home companion has a Test connection button that says why the phone can't use the companion: no secure connection to the address, blocked before the companion answered, token refused, or connected.
- When a read can't reach the companion, the debug log now records the same reason.

## 0.0.577 — 2026-12-14

- A Google results page times out only after 10 seconds without any data arriving (on the home companion: for any tab), instead of 10 seconds in total, so a slow but working page isn't given up on.
- Gasket Companion 0.1.14 no longer runs fewer searches when pages are slow; it only reports them.

## 0.0.576 — 2026-12-14

- A Google results page that takes longer than 10 seconds is waited for once more (up to 25 seconds) before Gasket falls back to scrolling the list.
- Gasket Companion 0.1.13 watches its download speed and runs fewer searches at once when the connection is full, then adds them back.

## 0.0.575 — 2026-12-14

- Google's sponsored entries are skipped on every page of a signed-in search, so busy areas no longer fall back to scrolling partway through (Gasket Companion 0.1.11).

## 0.0.574 — 2026-12-14

- Signed-in searches in busy areas skip the extra non-station entry Google adds to a full page, so they use the fast reader (Gasket Companion 0.1.10).

## 0.0.573 — 2026-12-14

- Signed-in searches in busy areas use the fast reader instead of scrolling: Google sends one extra entry on a full page, which Gasket now accepts (Gasket Companion 0.1.9).

## 0.0.572 — 2026-12-14

- When Gasket can't use Google's fast search answer, its log now records what the answer looked like, so the cause can be fixed (Gasket Companion 0.1.8).

## 0.0.571 — 2026-12-14

- Signed-in Google Maps searches use the fast command reader again instead of scrolling each list (Gasket Companion 0.1.7).

## 0.0.570 — 2026-12-14

- Gasket Companion 0.1.6 reads as fast as the phone: the phone uses its usual number of readers and batched regular searches with the companion, and the companion keeps one warm Maps tab per reader instead of opening a new tab for every search.
- The companion sizes its tab count from the Umbrel's free memory (2–50; `GASKET_MAX_TABS` overrides it).

## 0.0.569 — 2026-12-14

- Ships 0.0.568's signed-in Maps fix (0.0.568 published no APK): only Google's binary search answer is retried or skipped; any other unreadable answer is still reported as a reader error. Gasket Companion 0.1.5.

## 0.0.568 — 2026-12-14

- Fix Google Maps price reads while signed in (Gasket Companion 0.1.4): Google answers the first search in a binary format; the reader now asks for the usual answer, which lists regular, midgrade, premium and diesel per station.
- A search answer the reader cannot use no longer fails the whole read.

## 0.0.567 — 2026-12-13

- Fix Gasket Companion first launch on Umbrel when its app data directory is created as root.

## 0.0.566 — 2026-12-13

- Fix the Umbrel Companion installer by publishing and pinning its public multi-architecture container image.
- Keep the Companion setup and signed-in Maps price reading flow unchanged.

## 0.0.565 — 2026-12-13

- Gasket Companion: read Google Maps fuel prices, including diesel, on your Umbrel after signing in to the Gmail you choose.
- Add the community app store at https://amidst.sanzone.net/umbrel.git, then connect it in Settings → Connections.

## 0.0.564 — 2026-12-14

- Faster saved-price refresh for regular gas: it reads 12 areas at a time on one page, like discovery
- Settings → Map & stations: Google searches per second (1–7.4, default 7.4)
- Bug fixes

## 0.0.563 — 2026-12-14

- Faster station discovery over areas with no gas stations (no second read of each empty area)
- Bug fixes

## 0.0.562 — 2026-12-14

- Rediscover stations scans everything on screen instead of a small circle around you
- Bug fixes

## 0.0.561 — 2026-12-14

- Rediscover stations is grayed out when the map is zoomed out too far to scan, with a note to zoom in
- Bug fixes

## 0.0.560 — 2026-12-13

- Search this area works on much wider map views (a whole state and its neighbors)
- Bug fixes

## 0.0.559 — 2026-12-13

- Rest stops are searched only when you plan around overnight rests; otherwise Find rest stops starts the search when you tap it, and nothing is queued in the background
- Bug fixes

## 0.0.558 — 2026-12-13

- Keep saved-rest coverage focused on the existing-rest manager, without relying on background discovery
- Bug fixes

## 0.0.557 — 2026-12-13

- Update saved-rest itinerary checks to recognize rest entries in the new per-leg numbered list
- Bug fixes

## 0.0.556 — 2026-12-13

- Align the itinerary regression check with the new per-leg numbered layout
- Bug fixes

## 0.0.555 — 2026-12-13

- Place A/B map badges outside route lines using route direction and nearby route geometry
- Keep window-based rest discovery and follow-up tasks out of the pending queue until requested
- Show each trip leg as a numbered itinerary with map links and Street View links only where available
- Bug fixes

## 0.0.554 — 2026-12-13

- Keep the isolated empty-rest fixture in fixed-time mode so it exercises the intended automatic discovery path
- Bug fixes

## 0.0.553 — 2026-12-13

- Stabilized remaining rest-tolerance UI test redraw timing and explicitly restart discovery after rest edits in window mode
- Bug fixes

## 0.0.552 — 2026-12-13

- Set the window-based rest UI test's traffic-tolerance fixture to match the app's global default
- Bug fixes

## 0.0.551 — 2026-12-13

- Window-based trips now wait for the user to start rest-site discovery
- Added optional daytime rest planning to the open work list
- Bug fixes

## 0.0.550 — 2026-12-13

- Wait for the rest-tolerance editor redraw before exercising a second edit in the release UI test
- Bug fixes

## 0.0.549 — 2026-12-13

- Comprehensive hazard maps now refresh as departure times scroll and show only the selected route
- Added spaced hazard details and offset A/B endpoint markers so route ends remain visible
- Bug fixes

## 0.0.547 — 2026-12-13

- Stabilized the planned-trip UI test event sequence

## 0.0.548 — 2026-12-13

- Stabilized rest-tolerance UI tests by emitting one change event per edit, avoiding overlapping asynchronous redraws
- Opened the warnings tile in the saved-prices test before checking its retry action
- Bug fixes

## 0.0.546 — 2026-12-13

- The comprehensive map shows that route's departure times with Don't leave and Restore, like the Summary map
- Bug fixes

## 0.0.545 — 2026-12-13

- Same as 0.0.544 (its build stopped on a test timing issue before publishing the app)
- Bug fixes

## 0.0.544 — 2026-12-13

- The comprehensive map is laid out like the Summary map: the map, its key and a tile for each route (open another route's tile to see its map), with Save at the bottom to go back
- Route names wrap only between roads, never in the middle of one, and keep every comma ("I-25 S, US-87 S, and US-287 S")
- Bug fixes

## 0.0.543 — 2026-12-13

- Same as 0.0.542 (its build stopped on a test timing issue before publishing the app)
- Bug fixes

## 0.0.542 — 2026-12-13

- Faster releases: the release tests now run on four machines at once while the APK builds, instead of one after the other
- Removed old build steps and tools for the abandoned GPU runtime experiment
- Bug fixes

## 0.0.541 — 2026-12-13

- Route hazards are now the Summary map: hazard lines are solid, the most serious drawn on top, and Edit time windows sits at the top right
- Where hazards overlap on a route, a yellow label on the map and a ! on the route's tile open a comprehensive map for that route: the longest hazards stay on the road and overlapping ones stack beside it, longest first
- Checked times must be marked Don't leave, restored or unchecked before moving on, and checked or excluded times no longer show rest or sunset markers
- Bug fixes

## 0.0.540 — 2026-12-13

- Prefer stations known for good restrooms (Trip defaults or a trip's Fuel stops): Buc-ee's, QuikTrip, Wawa, Sheetz, Kwik Trip / Kwik Star, Maverik, and the truck-stop chains Love's, Pilot / Flying J and TA / Petro. A trip stops at one of them when it's within your max extra time, otherwise at the cheapest station. Untick any brand you don't want.
- Bug fixes

## 0.0.539 — 2026-12-12

- Includes the 0.0.538 changes (that build stopped at a test and published no APK)
- Bug fixes

## 0.0.538 — 2026-12-12

- Regular-gas station searches now use one Google Maps page that runs 12 area searches at a time, instead of one page per area. In live tests that was as fast as separate pages with less than half the memory, and it slows down automatically if Google pushes back.
- Fixed a bug that made each reused search page cover an area about four times too large, which dropped stations (up to a fifth of a busy area's stations in live tests).
- The Website workers setting now applies to midgrade, premium and diesel searches, saved-price updates and the Scroll results method.

## 0.0.537 — 2026-12-11

- Includes the full-leg rest timing map and return to Stops from 0.0.536.
- Show the provider cooldown in the status bar when opening a rest list that is still waiting on checks.

## 0.0.536 — 2026-12-11

- Show the entire selected leg and its rest stops on the rest timing hazard map. Highlight the stop being edited, and return to Stops after saving its departure.

## 0.0.535 — 2026-12-11

- Retry missing Google traffic after short connection interruptions. Update completed fallback plans when traffic becomes available again.

## 0.0.534 — 2026-12-11

- Preview route hazards in Rest timing as you adjust your departure, using the selected rest stop and its traffic forecast.

## 0.0.533 — 2026-12-11

- Brighten overnight rest marker lines in dark mode.
- Scroll through departure times while drag-selecting, and select times as their forecasts appear in the green preview column.

## 0.0.532 — 2026-12-11

- Station discovery no longer gets stuck at 4 website readers after one page comes back from the cache.
- Bug fixes

## 0.0.531 — 2026-12-11

- Station discovery keeps more website readers working: Google Maps changed how its last results page looks, which made every area fall back to slow scrolling, and slow scrolling was mistaken for a busy connection.
- A website reader that never starts reading is freed after 60 seconds instead of 3.5 minutes.
- Bug fixes

## 0.0.530 — 2026-12-10

- Update the station refresh regression to cover the new discovery prompt.

## 0.0.529 — 2026-12-10

- Update the hazard map during departure scrolling, keep rest and sunset labels clear of route lines, and simplify A and B pins.
- Run fresh station discovery when the planner’s refresh prompt is accepted. Speed up saved price matching and cancellation, and retry a transient empty price read once.

## 0.0.528 — 2026-12-10

- Scroll the departure tiles to preview hazards, edit time windows from the review, and see estimated light conditions at the start and destination. Keep legend icons with their labels as the legend wraps.

## 0.0.527 — 2026-12-09

- Label each route’s Select all tile, point rest callouts to the route, and show where sunset falls along the estimated drive and overnight stays.

## 0.0.526 — 2026-12-09

- Keep estimated rest markers clear of the start and destination labels on the hazard map.

## 0.0.525 — 2026-12-09

- Select all eligible times for a route, see the start and destination on the hazard map, and preview weather after estimated overnight rests.

## 0.0.524 — 2026-12-09

- Compact the route hazard review for shorter phones, pin route names beside the time rows, and dim clear departures while keeping them available for preview.

## 0.0.523 — 2026-12-09

- Compare all routes for one leg on the hazard map. The shared departure slider updates every route, and visible checkboxes make it easier to exclude or restore times for each one.

## 0.0.522 — 2026-12-08

- Keep distinct departure times in the shortlist so a tight arrival window can still find the lowest compatible traffic allowance.

## 0.0.521 — 2026-12-08

- Choose Basic or Advanced before planning. Basic uses vehicle defaults and keeps route choice and optional rest stops.
- Preview route hazards for different departure times. Select and exclude 15-minute intervals for each route, or restore them before planning.

## 0.0.520 — 2026-11-22

- New app icon: a dotted route ending at a map pin with a house, on sky blue (replaces the gas pump). Themed icons on Android 13+ use it too.

## 0.0.519 — 2026-11-20

- Rest weather charts redrawn in the style of Apple's Weather app: smooth temperature curve colored by temperature with an Actual / Feels like switch, chance-of-rain bars under it, rounded rain bars with the expected total, wind with gusts and direction arrows, UV on its risk bands, air quality and pollen by period. Slide a finger sideways across a chart to read any hour on a floating card; up-and-down still scrolls the page. Each chart has an arrival / low / high / average row.
- Fix the AccuWeather backup forecast and pollen, which never loaded: AccuWeather's website answers in a different format than the app expected.

## 0.0.518 — 2026-11-20

- Weather during rest now uses Weather Underground: 15-day hourly forecasts everywhere, pollen worldwide (tree, grass and ragweed, by 12-hour period), weather alerts outside the U.S., and a current air-quality reading when the forecast has none. AccuWeather is the backup.
- New forecast charts on the rest weather page: temperature with feels-like, precipitation, wind with gusts, humidity, UV, air quality and pollen. Pick one from the Chart menu and drag across it to see each hour.

## 0.0.517 — 2026-11-20

- Choose a Maps page... opens the stop's coordinates in Google Maps, taps Nearby and searches for it, the way you'd do it by hand.
- Rest stop rows: the satellite credit and "Tap to pan and zoom" sit above the picture, beside the + button; Edit moves onto the icon row once the stop has its Maps page.
- Rest stops look up their Google Maps pages again.
- Bug fixes

## 0.0.516 — 2026-11-20

- U.S. DOT rest areas find their Google Maps place automatically by searching "rest area" near their coordinates (like Maps' Nearby button), so a closure such as "temporarily closed" shows without searching yourself.
- "Choose a Maps page..." sits beside Edit, and moves into the Edit page once a stop has its Maps page.
- Bug fixes

## 0.0.515 — 2026-11-20

- Rest stops find their Google Maps page when Maps names them differently (e.g. U.S. DOT's "I-71 North Oldham County Rest Area" is "I 71 Oldham Rest Area"), so closures like "temporarily closed" are caught without searching yourself.
- Choosing a Maps page by hand no longer ends on "Webpage not available".
- Bug fixes

## 0.0.514 — 2026-11-19

- Move the demo vehicles to the last setup screen, group reader controls, and shorten setup copy.
- Double the regular RAM-based reader defaults while retaining low-memory backoff.
- Show station savings for the selected vehicle’s tank and simplify the download controls.
- Select garage, station, traffic, and rest-stop data types individually for transfer or deletion.

## 0.0.513 — 2026-11-19

- Keep the Import label visible above Browse in Your data on narrow screens.
- Includes backlog items 63–70 from 0.0.509–0.0.512.

## 0.0.512 — 2026-11-19

- Update release checks for the new Connections layout and published-price estimates.
- Includes all Settings, data transfer, Garage, and towing guidance changes from 0.0.509–0.0.511.

## 0.0.511 — 2026-11-19

- Set axle fit for the primary car and trailer spares, as well as the additional spares.
- Includes the Settings, data transfer, and Garage updates in 0.0.509 and 0.0.510.

## 0.0.510 — 2026-11-19

- Apply imported rest-stop marks immediately and improve spare placement for short trailers.
- Includes the Settings and Garage updates in 0.0.509.

## 0.0.509 — 2026-11-19

- Group data downloads, trip defaults, and connection keys in Settings.
- Estimate fast-charging and hydrogen prices from available rates.
- Choose which garage, station, traffic, and rest-stop data to export, import, or delete.
- Configure trailer spares and additional spares. Ask Brave about multiple vehicle features at once.
- See payment rules for covered tows in Texas, Washington, California, and Palm Beach County.

## 0.0.508 — 2026-11-18

- The DEMO_KEY hint is back on the DOE charger key (where a blank key really uses the shared demo key), not the car pictures key.
- Bug fixes

## 0.0.507 — 2026-11-18

- Station details: Don't use this station is a caution (yellow) button.
- A (?) that would wrap onto its own line now takes the word before it along; switches are back to their normal spacing.
- Car editor: no summary line under Year / make / model / trim or on the open Details tile, no "From the EPA's record…" line; Features' note is a (?) beside its header.
- Advisory: Emergency cash has a Find out why entrance; the red Tires tile header stays solid in dark mode.
- Tire Rack retry and open buttons sit side by side.
- UI tour: footers stay at the bottom of short screens; the viewer keeps your scroll position between screens.
- Bug fixes

## 0.0.506 — 2026-11-17

- Updated saved-price regression coverage to expand Stops' Warnings tile before inspecting its notices and retry actions.

## 0.0.505 — 2026-11-17

- Removed access-check headers, resolved/verified/excluded counters and the redundant unavailable-count warning from Stops. Access progress remains in the top task bar; detailed failure/closure explanations remain expandable.
- Stops now has one expandable Warnings tile for the yellow-marker trip warnings and missing-Google-API/traffic estimate notices. Planning errors remain visible.
- Removed the saved-plan Edit trip settings button.


## 0.0.504 — 2026-11-17

- Reopening saved rest-timing reviews now recolors stored forecasts against the current per-leg allowance. This preserves measured delays, departure times and coverage and performs no new traffic lookups.


## 0.0.503 — 2026-11-17

- Kept empty-list explanations inside unavailable-stop diagnostics, without repeating them below leg entrances. Missing-access explanations remain behind the header's (?).
- Corrected the closure regression test for preserved disclosure state and deferred UI updates.


## 0.0.502 — 2026-11-17

- Corrected narrow-phone action-group wrapping and satellite-caption alignment after visual review. Kept the remaining-leg traffic comparison and made even small per-leg allowances show yellow/red correctly.
- Empty-list relaxed filtering reuses the already loaded inventory and preserves vehicle/closure/access exclusions. Source-reported closures now remain available in diagnostics even when excluded from the selectable list.
- Updated regression coverage for the requested menu changes and added expired-rate confirmation, owner-selected Maps closures, coordinate-clock fallback and small-tolerance tests.


## 0.0.501 — 2026-11-17

- Rest browsing: concise leg entrances; per-leg traffic tolerance above them; explanations behind (?) controls; expandable warnings and unavailable/closed-source details.
- Rest rows: top-right Add, separate condition/visibility controls, a manual Google Maps listing picker, satellite captions and an outlier-resistant off-route gradient. Earlier alternatives follow the departure point; relaxed-filter results are offered only when no matching stops remain.
- Saved-trip numbered itineraries keep their vertical layout and recover rest identity from older saved records. Coordinate time zones fall back to the bundled offline boundary map, including campgrounds, while saved/provider zones retain precedence.
- Saved user rates expire on the configured rest-data refresh interval. Stops remain listed and Add requires confirming the rate table or reviewing it. Editing amenities does not renew rate freshness.
- Traffic colors respect the per-leg minute allowance even on long drives. Added temperature-duration filtering to open work.


## 0.0.500 — 2026-11-17

- Timing: one tile with your planning mode ("How should Gasket plan your departure and arrival times?"), forecast traffic, the traffic planning cache and "Leave earlier if traffic adds less than"; fewer explanation lines (now behind (?) buttons); Set time windows is a menu entrance.
- Trip time windows: Trip preferences moved to Timing; Hours I won't leave, Nightly rest, Window planner and Visual itinerary explain themselves behind a (?); the tip has its light bulb; Remove buttons match the rest of the app.
- Visual itinerary: times follow the time zone you're in, and departure and arrival windows always overlap their leg's driving by at least 15 minutes.
- When every checked plan arrives early, Gasket offers to rest longer, allow arriving earlier, or allow leaving later by the time it needs (rounded up to 15 minutes).
- Hazards: the review starts by confirming which hazards are approved automatically; the "Reading hourly conditions" line is gone.
- Compare: the (?) sits beside Order by, the tick hint beside Vehicles to compare, and unticked vehicles no longer say "Not compared".
- Bug fixes

## 0.0.499 — 2026-11-17

- Route: tapping Avoid tolls first explains why a toll road is often the cheaper, more comfortable trip, offers to add a HERE key (so Gasket can price the tolls), and asks Consider tolls or Avoid tolls.
- The "Compare with and without tolls" switch is gone: comparing other routes now always compares toll and toll-free roads (unless you avoid tolls).
- The numbered place lists (Route, rest stops, window planner) draw one unbroken line between numbered places; added rests only get a line between them when a leg has several, labeled R1, R2…
- More room left of each switch, so a label and its (?) wrap together; Parameters' "Is a stop or detour worth it?" is a header.
- Bug fixes

## 0.0.498 — 2026-11-17

- Removed the dashed placeholder boxes reserved for illustrations (Advisory, trip planning, time windows, setup).
- Garage: the fuel economy (?) buttons sit beside the numbers, with no dashed borders; About this car loses its source sentence, and its Edit button sits beside the arrow when the tile is open; its detail tiles are centered; Best cruising speed is a normal tile instead of a tile inside a tile.
- Advisory: no open recalls says when Gasket checks again ("Gasket will check in 6 days 3 hours"); the red Tires tile's header takes the tile's color; open Details menus keep even space below their text.
- Bug fixes

## 0.0.497 — 2026-11-17

- Rest stop rows: a Reported price tile (the price on its own line, the unit below it), all tile text centered, and the times labeled Since last rest and Since leg start.
- The rest departure slider now says how long the rest becomes at each departure time.
- Rest departure forecasts that Google matched only partly are read again instead of staying gray; Fetch missing forecasts now really reads them again.
- Fixed a vehicle asking to Review setup again in Compare right after its review (when the planner moved an added rest's departure).
- The traffic-allowance question's second button now uses the forecasts already on your phone ("Use local incomplete data") instead of skipping the allowance.
- Bug fixes

## 0.0.496 — 2026-11-17

- Rest stop rows: the satellite picture is full width again; your rating sits right of Edit, with the icon buttons on the line below (Not pleasing is now a crossed-out tree).
- Under the buttons each place shows only two tiles, distance off route and rest length (tinted light yellow to green against the other places in the list), a price tile when one is known, and its hours when the source lists them (U.S. DOT rest areas are treated as open around the clock).
- Each row and stop now labels four times: since your last rest, driving on this leg, arrival and estimated departure.
- Bug fixes

## 0.0.495 — 2026-11-17

- Stops → Rest stops is one entrance per leg, styled like the app's other menu entrances; a leg that needs an overnight rest is outlined. Sources and filters and the overnight-stop shortcut moved inside each leg's list.
- Each rest place has one row of buttons under its satellite picture: a small Edit (rates and amenities) on the left, and Weather, Hide, Not pleasing (landscape icon), the map links and + as icon buttons on the right; they wrap on narrow screens. The satellite picture is smaller, and the green suggestion outline no longer runs off the screen.
- Bug fixes

## 0.0.494 — 2026-11-17

- Publish 0.0.493, which produced no APK: two UI checks raced the status bar and the Timing redraw on a fast build machine.
- A redraw that keeps your place on Route or Timing reapplies it a frame later if the page wasn't fully laid out yet.
- Bug fixes

## 0.0.493 — 2026-11-16

- Fix a traffic-cache defect that made rest suggestions needlessly slow: sections cached for incompatible arrival hours/days could split one fresh road forecast into many small requests. Use cached interior boundaries only when their times plausibly match arrival there; continue verifying road geometry and actual forecast clocks before reuse.
- Preserve the full remaining-leg forecast in quick mode. Keep extensive screening, complete final departure grids, stored-data reuse and existing request limits unchanged.
- Add regressions for future-day and wrong-arrival partial records. The reproduced case falls from 25 requests to one with complete road coverage, rather than shortening the traffic horizon.

## 0.0.492 — 2026-11-16

- Publish the optional extensive rest forecasting and uncapped final timing from 0.0.491. The earlier version produced no APK because its window-planning fixture included unrequested rest-area spurs and retained a timeout for the old coarse grid.
- Correct that fixture, require full forecast coverage, and budget its wait from the actual five-minute grid and six-request-per-second limiter. Runtime forecasting retains every valid departure in both modes.

## 0.0.491 — 2026-11-16

- Add Extensive rest forecasts directly below Forecast traffic in Timing. Off by default: keep quick suggestions for up to eight candidates at three departures each. On: automatically check every eligible rest stop and charging station at every valid five-minute departure for the current night, respecting filters, stay limits and deadlines.
- Final rest departure timing always checks every valid five-minute departure in either mode; remove the separate 25-sample cap. Reuse stored traffic data, keep unknown/failed forecasts explicit, and retain bounded request concurrency and cooperative UI yields.
- Save forecast depth with each trip, keep quick/extensive recommendation caches separate, and change depth without discarding the route/fuel plan.

## 0.0.490 — 2026-11-16

- Keep useful rest discovery and suggestions running when leaving the trip screen. Closing a menu is not a cancellation; completed reader views still retire automatically when idle.

## 0.0.489 — 2026-11-16

- Publish the UI/discovery/reader improvements from 0.0.488 with corrected native regression extraction. 0.0.488 did not produce an APK.
- Scope rest-tile redraws to their owning controller so delayed work cannot overwrite a different rest directory.

## 0.0.488 — 2026-11-16

- Keep rest-stop rows, images and focused controls in place during background updates. Load more directory rows as you scroll, and defer background redraws during touch and scrolling.
- Break shared station and rest-source coverage setup into cancellable chunks, remove repeated coverage calculations and use spatial indexes for rest-site duplicates.
- Show future rest inventory, detail, access, suggestion and eligible charging-station stages in the expanded status list before reaching their menus. Long task lists scroll without resetting on progress updates.
- Create reader WebViews only when requested, release idle readers safely, and retire idle planning workers. Protect active requests, queued commands and visible verification pages.
- Accept nearby partial Google Maps listing names, including I71 / I-71, while rejecting conflicting highway numbers, opposite directions and ambiguous matches.
- Add repeatable interaction, coverage-parity, cancellation and reader-lifecycle regression checks.

## 0.0.487 — 2026-11-16

- Speed up automatic rest suggestions with separate access and forecast lanes. A slow departure forecast no longer prevents other sites from passing access screening; ready sites receive initial samples before refinements.
- Use three coarse departure samples (beginning, middle and end) for up to eight automatic candidates: at most 24 onward forecasts per leg instead of 48. Choosing a stop still checks its full five-minute departure slider; suggestions describe only the sampled departures.
- Limit suggestion forecasting to two active routes per leg instead of multiplying site and departure concurrency. Keep complete-coverage requirements, cached data reuse and independent leg progress.
- Reuse failed campground metadata checks during access screening instead of fetching the same missing record again. Keep missing-record failures for five minutes instead of automatically retrying the same 404 after 30 seconds; explicit Retry checks still retries immediately. Report the actual forecast phase before the first answer and log waiting/failure diagnostics.

## 0.0.486 — 2026-11-16

- MINI trims (Cooper, Cooper S, John Cooper Works) from NHTSA's VIN decoder, which lists them as the series.

## 0.0.485 — 2026-11-16

- Mazda and Audi trims from their parts catalogs, as a fallback when NHTSA's decoder gives no clean trim (e.g. some Mazda3s). Mazda's catalog answers "Base" for trims it doesn't know, so that answer is ignored.

## 0.0.484 — 2026-11-16

- Subaru and Kia trims from the makers' own parts catalogs: when NHTSA's decoder gives no clean trim (Kia "FE, LXS", Subaru option codes like "Premium +BSD"), Gasket asks parts.subaru.com / parts.kia.com once per VIN from the store's own page and locks the trim it names. Answers that disagree leave the trim editable; a security check is shown to you, never got around.
- Bug fixes.

## 0.0.483 — 2026-11-13

- Publish the saved overnight-trip date-shift, station-reuse and interrupted-access repairs from 0.0.482 with the corrected cold-storage regression harness. The version tag now identifies the exact commit being tested and signed; 0.0.482 did not publish an APK.
- Verify cold reopening without browser session storage, preserving native preferences, vehicle profiles, provider choices and the exact three-day clock shift.
- Include replay fixtures and regressions in signed-build workflow triggers, and publish a continuation handoff plus the 14-scenario audit results.

## 0.0.482 — 2026-11-13

- Keep selected overnight stops when all original windows move by the same whole days. Move their dependent clocks and date-specific skipped nights, departure restrictions and nightly overrides together; recompute local overnight bounds and require review when a moved departure no longer fits.
- Preserve saved station pools through window-only planning and comparison snapshots instead of reporting missing coverage or rediscovering remembered stations.
- Ask before checking traffic for moved trip dates. Choosing normal times continues planning without new traffic requests; old forecast samples and source observation dates are never relabeled as fresh.
- Retry cancelled rest-site access checks when opening a leg instead of leaving the sites permanently unverified.
- Add a fresh multi-night round-trip UI regression that advances the app clock exactly three days, edits every original window, cold-reopens the trip and reaches Depart while checking durable-data reuse. Cover additional priorities, traffic/cache choices, skipped nights and departure restrictions, plus solar/time-zone/DST date translations.

## 0.0.481 — 2026-11-13

- Repair the full saved-trip hazard review when old copied rest departure windows remove all samples for onward sections. Rest records supply the clocks; obsolete times reopen departure selection while keeping sites, original destination windows and unaffected rests.
- Recompute overnight bounds for a rest that needs new timing, include minimum/maximum dwell in onward hourly coverage, and report missing sections explicitly instead of looping through approvals.
- Add saved-trip regressions for stale clocks on one or both legs, mismatched copies, and a multi-day overnight trip that successfully saves its replacement rest departure.

## 0.0.480 — 2026-11-13

- Keep weather coverage and source disclosures readable in light theme, with their expand arrows inside the cards.

## 0.0.479 — 2026-11-13

- Fix reopened saved trips getting stuck after approving an added rest-access segment: changed-condition reviews finish independently of the full hourly review. Keep fixed rest-access roads out of new route-interest questions.
- Add Weather during rest for candidate and added rest stops, with stay-only hourly cards, temperature, humidity, wind, air quality and available pollen/alerts. Reuse forecasts for 45 minutes and show unavailable coverage explicitly. WU integration remains in the backlog until its captured key is accessible.

## 0.0.478 - 2026-11-13

- Comma-separated VIN trim choices no longer lock the vehicle to an ambiguous trim or suppress the existing manufacturer lookup. Original hints are retained; clean single trims stay unchanged.
- Added browser coverage for a Toyota parts-catalog fallback after an ambiguous vPIC trim, plus Hyundai, VW and Subaru parser regressions.
- Recorded signed-out VIN lookup findings and remaining verification limits in `docs/VIN_TRIM_RESEARCH.md`. No unverified manufacturer integration was added.

## 0.0.477 - 2026-11-13

- Toyota and Lexus trims NHTSA can't name (Prius Two, Sienna LE, Tacoma TRD Pro, RX F Sport) come from Toyota's / Lexus's own parts catalog for your VIN, and are locked like other VIN trims.
- Bug fixes

## 0.0.476 - 2026-11-13

- A trim read from your VIN is shown as "from your VIN" and can't be changed by mistake.
- Bug fixes

## 0.0.475 - 2026-11-12

- Completed comparison clicks apply pending redraws immediately, keeping scope selectors and vehicle checkboxes in sync. Controls remain protected between release and delayed click delivery.
- Automatic full first-night departure-forecast sweeps remain removed; quick suggestions and forecasts for selected rests remain available.

## 0.0.474 - 2026-11-12

- Comparison redraws now wait for the click after pointer release, including browsers that deliver it in a later event task. Cancelled gestures and releases without a click still apply pending menu updates.
- Retains the removal of automatic first-night forecast sweeps. Departure sliders are prepared for selected rests, while quick suggestions continue independently per leg.
- Strengthened the comparison regression with delayed click delivery; it fails with the prior release and passes with this fix.

## 0.0.473 - 2026-11-12

- Fixed comparison buttons losing taps when a background completion redraws their menu between press and release. Redraws wait until the tap is delivered, and cancelled gestures still apply pending updates.
- Includes the removal of automatic first-night departure-forecast sweeps from 0.0.472; quick suggestions and departure forecasting for selected stops remain.
- Added a browser regression that forces a comparison redraw during the add-planning-mode tap.

## 0.0.472 - 2026-11-12

- Removed automatic full departure-forecast preparation for every eligible first-night rest stop and charger rest, along with its timing setting. Previously saved trips cannot restart this sweep.
- Quick green suggestion screening remains independent for each leg. Full departure sliders are calculated when you choose a stop, reusing stored traffic data.
- Overnight planning opens the first rest-stop list after Compare, without a bulk forecast preparation stage.

## 0.0.471 - 2026-11-12

- Restored trips prepare traffic forecasting before suggestion screening, and retry screening if access checks enable traffic later. This fixes a path that could finish access checks without ever starting suggestions.
- Each leg starts suggestion screening independently, with its own progress and cancel control. Normal and charger-rest first-night suggestions no longer wait for earlier legs to finish.
- Verified green suggestions appear progressively as usable departure samples arrive. Cached access checks are used first; slower sites and the rest of the sampled departures continue in the background.
- Background suggestion reads pause while you choose a rest departure, retaining published suggestions. Full slider preparation remains separate from the initial green suggestions.
- Added per-leg screening start/progress and first-result diagnostics.


## 0.0.470 - 2026-11-12

- Includes the rest discovery, forecast, partial-preview and anchored return-leg cache fixes from 0.0.467–0.0.469.
- Adding a rest defers new suggestions for its original leg until that rest has a departure time. Independently anchored later legs keep their completed work.


## 0.0.469 - 2026-11-12

- Includes the inventory, recommendation and partial-preview reuse fixes from 0.0.467–0.0.468.
- Access checks for a later leg are keyed to its actual departure, preserving them when an earlier rest changes arrival at the preceding destination but the later departure is fixed.
- Later-night traffic previews use leg-relative distances and retain partial results until their forecast context changes, avoiding another pass on unaffected legs.


## 0.0.468 - 2026-11-12

- Includes the rest-inventory and unchanged-leg forecast reuse fixes from 0.0.467.
- Incomplete first-night departure previews also survive unrelated waypoint edits, retaining their partial/unavailable status. Explicit rechecks retry those samples without discarding other legs’ prepared previews.


## 0.0.467 - 2026-11-12

- Adding a rest stop reuses searched inventory areas and only discovers new areas needed for its detour. Search again still explicitly continues or refreshes discovery.
- Unchanged legs retain completed rest suggestions and prepared departure samples across earlier rest insertions and provider-age expiry. Explicit traffic refreshes and changed timing/settings still invalidate affected forecasts.
- Recommendations wait until rest-site positions match the updated route, preventing empty passes from replacing completed work.
- Campground verification defers hidden sites and nights that are not currently eligible. Skipped-night choices and original later departures remain anchored when adding a rest.


## 0.0.466 - 2026-11-12

- Window feasibility, final weather checks and comparison now share a rest-aware timeline. Kept and skipped nights use the same preferred-rest rules as the visual itinerary, including overrides and solar bounds.
- Adjusting a later leg to its arrival window now uses that leg’s departure window and keeps earlier departures anchored. Final optimized plans are checked against the windows again.
- Keeping the first rest while skipping a later night no longer disables automatic first-night forecasts.
- Green itinerary estimates use the planner’s speed-dependent energy model, charging losses, temperature limits, charging cap and saved traffic. Failed charging estimates show a reason and block Save.
- Added complete browser-flow checks for keeping, skipping and restoring different nights and independently adjusting the return departure.


## 0.0.465 - 2026-11-12

- Flexible-time planning picks which trips to check with your nightly rests counted, so it stops trying departures that only fit if you drive without sleeping.
- Bug fixes

## 0.0.464 - 2026-11-12

- Same app as 0.0.463 (its build failed a test timing check before publishing).
- Bug fixes

## 0.0.463 - 2026-11-12

- Flexible-time planning checks overnight rests the same way the visual itinerary draws them, including drive-through nights, nightly overrides and sunrise/sunset bounds.
- Bug fixes.

## 0.0.462 - 2026-11-11

- Flexible-time planning counts a night's rest only when the drive runs past your latest rest arrival, so long legs that fit with one rest are no longer set aside as late.
- Bug fixes.

## 0.0.461 - 2026-11-11

- Flexible-time planning no longer overshoots into "arrives too late" when leaving later adds a night's rest.
- Bug fixes.

## 0.0.460 - 2026-11-11

- Includes 0.0.457–0.0.459, which published no APK: nightly rests in window checks, Review setup opens Parameters, the map finds you before drawing stations, and EV chargers thin out when zoomed out.
- Bug fixes.

## 0.0.459 - 2026-11-11

- Includes 0.0.457 and 0.0.458, which published no APK: nightly rests in window checks, Review setup opens Parameters, the map finds you before drawing stations, and EV chargers thin out when zoomed out.
- Bug fixes.

## 0.0.458 - 2026-11-11

- The map finds you and zooms in before drawing stations.
- EV chargers show only the top ones when zoomed out, like gas stations.
- Bug fixes.

## 0.0.457 - 2026-11-11

- Nightly-rest planning counts the rests a leg will need when checking arrival windows, instead of rejecting every trip as arriving early.
- Review setup on Compare opens Parameters.
- Bug fixes.

## 0.0.456 - 2026-11-10

- Includes 0.0.455, which published no APK: Timing after Parameters, and the itinerary's driving time follows your default speed.
- Bug fixes.

## 0.0.455 - 2026-11-10

- Timing now comes after Parameters, since your fuel, charger and speed settings change how long the trip takes.
- The visual itinerary's driving time follows your default speed (over the limit or cruising speed) once the speed limits are in, so its green bars are closer to what planning will find.
- Bug fixes.

## 0.0.454 - 2026-11-10

- New Timing step between Route and Parameters. It holds the trip planning priority, the timing mode and traffic forecasts, Leaving / Head back, and time windows. Route keeps the places, avoid options, round trip, charger types and other routes.
- Review setup / Adjust trip on a Compare card opens Timing, so you can change a vehicle's windows without touching the trip's places.
- The visual itinerary shows when dawn begins, sunrise ends, sunset begins and dusk ends, timed roughly where the trip is then.
- Bug fixes.

## 0.0.453 - 2026-11-10

- Includes 0.0.452, which published no APK.
- Holding a handle near the screen edge stops scrolling once the furthest day it can reach is on screen, so it no longer drifts away from your thumb.

## 0.0.452 - 2026-11-10

- Dragging a leg no longer makes overnight rests disappear. A rest that would miss your latest arrival is shortened first; if even the minimum rest won't fit, or the leg leaves during your rest hours, that night turns red.
- A Rest problem box pinned under the itinerary says why and has a Drive through button for that night.
- Bug fixes.

## 0.0.451 - 2026-11-10

- Itinerary handles stay under your thumb when dragged up or down across days, and the chart scrolls when you hold near the screen edge.
- A fuel or charging stop that runs into a planned overnight rest now pushes the rest later instead of dropping it. If too little time is left before your latest rest departure, that stretch turns red with the problem above Save, and you can drive through that night.
- Bug fixes.

## 0.0.450 - 2026-11-10

- Itinerary window handles stop at their opposite handle. Dragging below the chart stays on the last allowed row without repeated redraws.
- Compact rows show days between itinerary events as drag targets. Gray departure waits can be skipped or restored for a specific leg and date.
- Return-leg rest checks use the planned departure when a saved trip has no matching wait record.

## 0.0.449 - 2026-11-10

- Visual itinerary handles snap to 15-minute intervals. The Window planner tip points to the time fields for finer adjustments.
- Includes anchored departures when skipping or restoring overnight rests.

## 0.0.448 - 2026-11-10

- Skipping or restoring a rest in the Visual itinerary keeps the leg’s departure and earlier rests in place.

## 0.0.447 - 2026-11-10

- Skip an estimated overnight rest in the Visual itinerary with its minus button. Use the chevron to restore that night. Saved drive-through choices also appear in Stops.

## 0.0.446 - 2026-11-10

- The Visual itinerary shows hourly ticks. Blue window handles sit directly below the bar and use a second row only when they would overlap.

## 0.0.445 - 2026-11-10

- Recall lists and open recall details stay expanded during background redraws.
- Includes free itinerary dragging and the new handle placement from 0.0.444.

## 0.0.444 - 2026-11-10

- Green leg handles sit above the itinerary bar. Blue departure and arrival handles sit below it.
- Includes free dragging, live Save windows validation, and removal of the estimated deadline shortcut from 0.0.443.

## 0.0.443 - 2026-11-10

- Drag windows and legs freely in the Visual itinerary. Conflicts appear above Save windows and prevent saving until resolved.
- Removed the estimated arrival deadline shortcut.

## 0.0.442 - 2026-11-10

- Set rough departure and arrival windows first, then fine-tune them in the Visual itinerary. The itinerary follows changes to the window fields and identifies which leg needs an adjustment.

## 0.0.441 - 2026-11-10

- Includes the visual trip windows, overlapping translucent bars, optional first-night departure previews and circular Compare buttons from 0.0.440.
- Keeps the route lookup button stable through timing updates and verifies both automatic and manual overnight flows.

## 0.0.440 - 2026-11-10

- Visual trip windows with movable legs, five-minute handles, and estimated driving, overnight rest, charging and refueling. Gray hatching shows waiting during hours you won’t leave.
- Optional first-night planning prepares departure forecasts for suggested rest stops and compatible charger rests first, then works through the other eligible stops in the background.
- Compare uses the same circular remove buttons as the rest of the app.

## 0.0.439 - 2026-11-09

- Faster Compare queues: automatic planning checks settings on a sampled set of stations and re-plans only the winner on every station; the first plan before the search is quick; saved price history is looked up directly instead of searched per station.
- A batch uses one "Now" departure (renewed every 30 minutes), so vehicles reuse each other's traffic forecasts and hazard timing.
- The batch runs gas vehicles first, then hydrogen, then EVs, the same model together and each vehicle's plans back to back.
- Bug fixes.

## 0.0.438 - 2026-11-09

- Compare: a reviewed vehicle no longer needs another review after an hour, so long queues don't turn finished plans into "needs input". A plan asks for review again only when an extreme hazard (tornado, flooding, tropical storm, severe warning) appears that wasn't there before; one that goes away never asks.
- Bug fixes.

## 0.0.437 - 2026-11-09

- Keep speed limits available when a traffic forecast refreshes a leg during EV and time-window planning.
- Report speed-limit failures in Compare with the actual reason planning stopped.

## 0.0.436 - 2026-11-09

- Adjust trip in Compare opens Route for that plan and guides you back through trip setup to Compare.
- Comparison plans for the same car reuse compatible hazard reviews. Different roads or departure windows can still require a review.

## 0.0.435 - 2026-11-09

- Keep vehicle names readable in Compare and put full planning errors under expandable details.
- Add an opt-in Trip defaults setting that raises the traffic allowance for a plan by the smallest increase that works among the trips checked.
- Apply “Hours I won’t leave” at the trip start and original destinations with a departure window. Added rests use their own timing settings.

## 0.0.434 - 2026-11-09

- Opening or folding the cruising-speed panel no longer throws away your approved hazard review, which could make a queued comparison vehicle fail with "No workable route found".
- Time-window plans: when the forecast changes for an hour you already approved, Gasket asks again only for something extreme (tornado, flooding, tropical storm, severe warning); other changes are accepted.
- "Leave earlier when traffic allows" and its minutes are now in Settings → Trip defaults and apply to every vehicle.
- Large comparisons save again (other vehicles' saved plans are trimmed to fit).
- Bug fixes.

## 0.0.433 - 2026-11-08

- Compare remembers each plan's review: comparing one vehicle with both priorities no longer asks you to review it again.
- Compare: one checkbox per vehicle; a vehicle's tiles show only while it's ticked, and each tile has an ✕ to take it out. "Plan another way" is now "Also compare with … as the priority".
- Ticking a vehicle no longer freezes the app while the total time is estimated.
- Bug fixes.

## 0.0.432 - 2026-11-08

- With time windows on, Trip planning (Route and Compare) says buffer and detour are always adjusted automatically, instead of showing an unexplained grayed-out box.

## 0.0.431 - 2026-11-08

- Trip time windows: "Hours I won't leave" ranges (every night or one night only), e.g. leave by 22:00 or wait until 08:00 rather than setting out late at night.
- Bug fixes.

## 0.0.430 - 2026-11-08

- Compare: a vehicle's estimated travel time no longer includes the time you stay at a destination before heading on (rest-stop waits still count, listed separately).
- Bug fixes.

## 0.0.429 - 2026-11-08

- Add Car → EV with an established charging curve lists only the versions that have one (a 2020 Model 3 Long Range no longer shows up because the Standard Range Plus has a curve).
- Bug fixes.

## 0.0.428 - 2026-11-08

- EV speed curves for the Tesla Model S and X (2022–26), Model 3 Premium AWD, Model Y Standard AWD and Genesis GV60 use the right EPA test car instead of the Plaid / Performance ones.
- Bug fixes.

## 0.0.427 - 2026-11-08

- Removed the "My time is worth" setting from Best cruising speed (gas and EV); the pick is always the balanced speed.
- Bug fixes.

## 0.0.426 - 2026-11-08

- Tire mileage estimates follow NHTSA's measured tire tests: winter and touring tires count about the same, all-terrain about 3% more fuel on the highway, mud-terrain more.
- Bug fixes.

## 0.0.425 - 2026-11-08

- Tires change planned mileage: all-terrain, mud-terrain, winter and performance tires cost fuel; fuel-saving and worn tires save some. Tire details shows the estimate.
- EVs with an EPA road-load test get the Best cruising speed curve (mi/kWh, kWh/100 mi).
- Bug fixes.

## 0.0.424 - 2026-11-08

- Compare: plan the same vehicle more than one way (for example lowest cost and shortest time). Each card has its own Trip planning box: priority, automatic buffer and detour, and toll settings.
- Route: the Tolls card starts folded, and changing a setting no longer scrolls the page.
- Bug fixes.

## 0.0.423 - 2026-11-08

- Add Car: the Year list no longer empties itself and reloads when the screen refreshes before you pick a year.
- Bug fixes.

## 0.0.422 - 2026-11-08

- Bug fixes.

## 0.0.421 - 2026-11-08

- Tesla photos: when NHTSA has no photo for a model year, the Garage uses NHTSA's photo from a year with the same look (a 2025 Model S shows the 2021 photo), and the credit names that year.
- Bug fixes.

## 0.0.420 - 2026-11-08

- The EV range explanation no longer says trips always charge to 80%: plans charge each stop only as much as the trip needs.

## 0.0.419 - 2026-11-08

- Add Car: the Gas / Diesel / E85 / Hydrogen / LNG type no longer lists electric vehicles, or makes that only sell them (such as Tesla). Pick an EV type for those.

## 0.0.418 - 2026-11-07

- The Garage shows one range figure, the same one trips plan with. For an EV with a known battery pack it matches the EPA's rated range. The EPA's kWh-per-100-mile figures moved into the tiles' (?) help, and the (?) buttons no longer crowd the numbers.
- Trim lists no longer end with "GASKET DONE", and Tesla's "Long Range" trim is listed again.
- Bug fixes.

## 0.0.417 - 2026-11-07

- EV energy and charging estimates now lean cautious. The EPA highway rating is taken at 61 mph, where only about one in five tested cars use more energy at highway speed than planned. EVs without an EPA road-load test use a speed-sensitive curve, and estimated charging curves charge 15% slower.

## 0.0.416 - 2026-11-07

- EV trip energy is more accurate. The EPA highway rating is now treated as a 65 mph figure, so faster interstates use more energy (about 10% at 70 mph and 20% at 75 mph for a typical EV). Each EV model with an EPA road-load test uses its own energy-versus-speed curve.
- Add Car has three EV types: charging and efficiency curves, efficiency curve only, and no curves. Each lists only its own models. The last two use an estimated charging curve unless you enter one.
- Bug fixes.

## 0.0.415 - 2026-11-07

- Add Car → Custom now lists every EPA year, make and model in its menus (including EVs without an established charging curve). An EV picked there uses its EPA efficiency, and you enter its charging curve. Typing a vehicle in yourself is still one tap away.

## 0.0.414 - 2026-11-07

- Bug fixes.

## 0.0.413 - 2026-11-07

- Fix the EV speed model: energy per mile now changes with speed the way measured cars do. It previously doubled the cost of driving faster and greatly understated energy in slow traffic.

## 0.0.412 - 2026-11-07

- With an established pack's usable capacity, EPA efficiency is converted from wall to battery energy so range isn't understated.

## 0.0.411 - 2026-11-07

- Add Car's EV menus show only years, makes and models with an established charging curve, including when reopening a saved car.
- An established battery pack now sets its own published usable capacity (Tesla packs). Packs without a published usable figure ask you to enter it instead of using the EPA-range estimate.

## 0.0.410 - 2026-11-06

- Includes the Add Car and editable charging profiles from 0.0.409.
- Resume EV route recovery when returning from vehicle comparison, reusing discovered chargers and prices.

## 0.0.409 - 2026-11-06

- Choose a fuel vehicle, established-profile EV, or custom vehicle at the top of Add Car. Custom includes the NHTSA vehicle catalog and requires a manual curve for EVs.
- Edit or restore an established EV charging curve. Remove the AI battery pack and curve lookup.
- Add measured charging references for the 2022 Bolt EV and first-generation 2022 Rivian Large Pack.

## 0.0.408 - 2026-11-06

- Make researched battery packs selectable, distinguish usable and gross capacity, and require a sourced charging curve or manual measurements.

## 0.0.407 - 2026-11-06

- Read completed Ask Brave answer containers and use a 120-second fallback for unfamiliar layouts.

## 0.0.406 - 2026-11-06

- Update Garage browser tests to verify the Brave completion marker on tank lookup prompts.

## 0.0.405 - 2026-11-06

- Set EV starting battery temperature in Parameters and use departure weather after long parked rests.
- Give every Ask Brave lookup at least two minutes, show Watch in the task bar, and display structured battery-pack results.

## 0.0.404 - 2026-11-06

- Update the native reader test fixture for the Brave watch overlay and verify that it closes when the lookup finishes.

## 0.0.403 - 2026-11-06

- Make explicit amenity absence clear and preserve marks across rest-stop editors.
- Retry Recreation.gov downloads when the CDN returns inconsistent archive ranges.
- Keep Brave lookups on Ask Brave, add a watch button, and shorten the battery-pack question.

## 0.0.402 - 2026-11-06

- Give Brave battery-pack research more time to finish and ask for documented variants in a consistent format.

## 0.0.401 - 2026-11-06

- Stabilize the battery-pack editor browser test for the signed build.

## 0.0.400 - 2026-11-06

- Show battery pack research through the standard Brave lookup flow and simplify the EV energy editor.

## 0.0.399 - 2026-11-06

- Use one least-traffic ranking in rest timing, show incomplete forecasts in gray, and align the slider colors with departure choices.

## 0.0.398 - 2026-11-06

- Require an installed battery pack and DC curve for EV trip planning. Add six Tesla profiles, a named manual curve, and Brave pack research.

## 0.0.397 - 2026-11-06
- Fix long freezes after planning EV trips: the saved plan copied the route's energy data twice and the whole 16-day weather forecast, reaching about 270 million characters and taking ~15 s to save each time. Oversized plans are now skipped instead of saved.

## 0.0.396 - 2026-11-05
- Show earlier stops above the overnight results and later stops below, even when some stops fit. Applies to ordinary and charging-station rests.

## 0.0.395 - 2026-11-05
- Preserve existing station coverage and website price-refresh records when checkpointing a plan from Recent trips. Includes the overnight alternatives and Stops checkpoints from 0.0.394.

## 0.0.394 - 2026-11-05
- Offer earlier, later and shorter options when nightly windows leave no matching ordinary rest stops or charger rests.
- Save the completed plan at Stops and restore pending rest timing from Recent trips. Reuse the checkpoint after unchanged hazard approvals.

## 0.0.393 - 2026-11-05
- Estimate successive overnight rests and fill traffic coverage for the later projected driving hours. Leave out rests that would miss the arrival deadline.
- Check saved traffic sections before offering Fill traffic gaps. Fill small gaps automatically.

## 0.0.392 - 2026-11-05
- Prefill the editable electricity price for charging-station rests when a published per-kWh rate is available.

## 0.0.391 - 2026-11-05
- Plan overnight rests one night at a time on each original leg. Choose a rest departure or drive through the night to advance. Destination arrival estimates wait for the leg's overnight decisions.
- Charging-station rests default charging time to the minimum rest and require an electricity price. Enter zero for a confirmed free charger.

## 0.0.390 - 2026-11-05
- Reuse completed charger-rest forecasts when opening the directory after the clock advances.
- Bug fixes

## 0.0.389 - 2026-11-05
- Show charger rest discovery, access checks and forecasts in the status bar. Start the automatic charger pass after ordinary rest work.
- Bug fixes

## 0.0.388 - 2026-11-05
- Apply nightly arrival windows and traffic recommendations to charging-station rests.
- Make potentially complimentary chargers opt-in in both rest charging sections.
- Bug fixes

## 0.0.387 - 2026-11-05
- Browse compatible charging stations as separate rest options. Confirm parking permission and plan charging during the stay.
- Bug fixes

## 0.0.386 - 2026-11-05
- Put driving and rest charger types together on Route. Select nearby charger levels with checkboxes and set the distance with a slider.
- Bug fixes

## 0.0.385 - 2026-11-05
- Filter EV rest stops by nearby compatible charger type and open driving directions between the two locations.
- Clarify that flexible-time planning can fill traffic gaps using forecasts already on the phone.
- Bug fixes

## 0.0.384 - 2026-11-05
- Fix a crash after flexible-time planning: saving the finished plan copied every leg's whole road and weather data, which ran Android out of memory. Oversized saves are now refused instead of crashing.

## 0.0.383 - 2026-11-04
- Remember hazard understanding once per warning type and vehicle for the current app session.
- Batch guest charger prices and read independent networks concurrently while reusing stored tariffs.
- Track guest-tariff work in progress estimates.
- Bug fixes

## 0.0.382 - 2026-11-04
- Includes 0.0.381's vehicle comparison fix (381 published no APK). Test reliability fix (no app change).

## 0.0.381 - 2026-11-04
- Vehicle comparison: tapping Compare another vehicle, Add vehicle or Edit vehicle while the trip is still finishing background work now opens it once the work ends, instead of doing nothing.
- Bug fixes

## 0.0.380 - 2026-11-04
- Test reliability fix for the car editor (no app change).

## 0.0.379 - 2026-11-04
- Keep the rate-rule heading full width in the phone layout.
- Bug fixes

## 0.0.378 - 2026-11-04
- Clarify menu hierarchy, control semantics, help disclosures and phone layouts.
- Choose timing mode before entering exact times or windows, preserving each draft.
- Make campsite rate rules responsive and place the expandable itinerary below trip summaries.
- Reserve blank illustration panels for the later animation pass.
- Bug fixes

## 0.0.377 - 2026-11-04
- Open individual-stop directions in route selection instead of immediately starting navigation.
- Bug fixes

## 0.0.376 - 2026-11-04
- Expand directions by leg to navigate to individual planned stops from your current location.
- Bug fixes

## 0.0.375 - 2026-11-04
- Add per-vehicle commercial-truck rest filtering while retaining combined rest areas.
- Show estimated arrival at the end of each rest-stop directory.
- Bug fixes

## 0.0.374 - 2026-11-04
- Keep completed saved trips as planned, including chosen stops, dates, prices, traffic and speed settings.
- Reuse stored station positions when only prices, timing or speed settings change.
- Load geometry-based speed limits for routes without turn instructions, including added-rest routes.
- Bug fixes

## 0.0.373 - 2026-11-03
- Keep unfinished saved rest timing editable before vehicle comparison, with clear recovery for conflicting trip windows.
- Clarify that solar rest times use each stop’s local date, time zone and daylight-saving rules.
- Bug fixes

## 0.0.372 - 2026-11-03
- Rest forecast progress uses original leg numbers and identifies sections created by added rests.
- Check matched Google Maps pages for temporary and permanent closures, with cached status and a recheck option.
- Explain unavailable rest-site checks by reason.
- Bug fixes

## 0.0.371 - 2026-11-03
- Includes the saved-rest identity and original-leg grouping changes from 0.0.370.
- Vehicle comparisons keep their original destinations and combine rest sections in per-leg totals.
- Bug fixes

## 0.0.370 - 2026-11-03
- Preserve added rests and their settings when reopening recent trips or refreshing routes.
- Group rests beneath original destinations in route menus, rest directories, time windows, departure summaries and navigation links.
- Bug fixes

## 0.0.369 - 2026-11-03
- Automatic planning refreshes prices from a collapsible tile above Rest stops and re-optimizes buffer and detour.
- Optional automatic cheaper-route switching after refresh, enabled by default, compares original routes without added rests and requires new stop selection when the route changes.
- Bug fixes

## 0.0.368 - 2026-11-03
- Suggested rests appear with a green outline in the normal rest-stop list.
- Preserve completed suggestions when adding an earlier rest renumbers an unchanged later leg.
- Bug fixes

## 0.0.367 - 2026-11-03
- Includes 0.0.366’s saved rest-site reuse, configurable refresh interval, clearer times, hidden stations and incremental traffic analyses (366 published no APK).
- Bug fixes

## 0.0.366 - 2026-11-03
- Reuse saved rest-site road access across trips and departure times without repeating the full access scan.
- Configure how often changing rest-site data refreshes, with a seven-day default.
- Keep forecasts for unchanged later legs when adding an earlier rest; clearly label onward departures and rest arrivals.
- Hide gas stations marked “Don't use” from maps, station lists, details and trip choices.
- Reuse completed traffic analyses across trips; analyze only newly needed road/time combinations when windows or hazard choices change.
- Bug fixes

## 0.0.365 - 2026-11-03
- Includes the Campendium radius and rest departure-window fixes from 0.0.364 (no APK published).
- Editing a charging-curve point preserves other recently edited points across editor redraws.
- Bug fixes

## 0.0.364 - 2026-11-03
- Campendium search radius is adjustable mile by mile, with a customizable slider maximum.
- Rest editing preserves original destination departure windows when a leg is split.
- Bug fixes

## 0.0.363 - 2026-11-03
- Includes 0.0.360's car editor fix and 0.0.362's scroll arrow fix (360–362 published no APK).
- Vehicle comparison batches: a vehicle's plan no longer fails because the previous vehicle's traffic lookup was cancelled.
- Bug fixes

## 0.0.362 - 2026-11-03
- Includes 0.0.360's car editor fix (360 and 361 published no APK).
- Tapping a button that the floating scroll arrow sits on (such as the car editor's Remove) now presses that button instead of scrolling.
- Bug fixes

## 0.0.361 - 2026-11-03
- Includes 0.0.360's car editor fix (it published no APK).
- Bug fixes

## 0.0.360 - 2026-11-03
- Car editor: fixed the tank-size lookup, Remove and Discard not working for cars whose Fuel API picture lookup failed (a discarded new car was being kept).
- Bug fixes

## 0.0.359 - 2026-11-03
- Includes 0.0.357's car editor tap fixes and 0.0.358's Remove from the comparison (neither published an APK).
- Bug fixes

## 0.0.358 - 2026-11-03
- Remove is available when editing a vehicle from the vehicle comparison; the comparison continues with the other vehicles.
- Bug fixes

## 0.0.357 - 2026-11-03
- Car editor: taps no longer get lost when the editor refreshes under your finger, so "This car has no trim", Remove and the vehicle pickers respond, and the Year / make / model / trim tile stays open after you open it.
- Bug fixes

## 0.0.356 - 2026-11-03
- A "This car has no trim" checkbox above the trim menu, for models that come in only one version; the tank size is then looked up without a trim.

## 0.0.355 - 2026-11-02
- With overnight planning, leaving Compare opens leg 1's rest stops and waits there until their details are ready; the screening countdown is gone.
- Provider cooldowns show in the status bar with a pause icon instead of a tile in the rest list.
- Each rest stop has Hide, 😀/😐/🙁 experience, Not pleasing and Edit rates / mark amenities buttons; you can hide places you marked not pleasing.
- Every rest source can filter by any amenity; places with unknown values still show until you mark them.
- The satellite preview is wider, and tapping it lets you pan and zoom in place.
- Bug fixes

## 0.0.354 - 2026-11-02
- Show civil-dusk estimates below departure-window limits using existing route and traffic timing.
- Screen rest candidates before broad forecasts, with temporary hide/restore controls.
- Start forecasts after two minutes without interaction, with a visible countdown and Keep screening control.
- Bug fixes

## 0.0.353 - 2026-11-02
- Resolve local timezones offline so rest forecasts do not depend on the weather-service allowance.
- Plan fuel stops after rest timing is finished, reusing saved stations and discovering missing coverage when needed.
- Give rest timing forecasts priority over background access checks and keep draft editing responsive.
- Bug fixes

## 0.0.352 - 2026-11-02
- Preview rest-stop surroundings with satellite imagery and a location marker.
- Separate Street View and satellite actions, shown only after availability checks; right-align the action buttons.
- Bug fixes

## 0.0.351 - 2026-11-01
- Keep original later-leg departures when adding rests, with earlier first starts constrained to the allowed window.
- Reliable release checks for rest-tolerance redraws.
- Bug fixes

## 0.0.350 - 2026-11-01
- Keep original later-leg departures when adding rests, using an earlier first start within the allowed window.
- Verified publication of the rest-window and recommendation-recovery fixes.
- Bug fixes

## 0.0.349 - 2026-11-01
- Keep original later-leg departures when adding rests, using an earlier first-leg start only within the allowed window.
- Reject rests that cannot fit before changing the trip, and restore the original first start when the last rest is removed.
- Bug fixes

## 0.0.348 - 2026-11-02
- Set the rest-stop traffic tolerance for the whole trip or separately for each leg (Stops → Rest stops → Traffic tolerance).
- Bug fixes

## 0.0.347 - 2026-11-02
- Rest-stop traffic is compared over the rest of that leg, not the whole trip.
- "Over free flow" now measures against the road's normal no-traffic driving time.
- Bug fixes

## 0.0.346 - 2026-11-02
- Campsites whose price can't be checked are hidden whenever a price limit is on, even when few priced places fit.
- Each rest source's price limit shows a chart of the nightly rates Gasket has seen, so you can tell how many places a limit leaves.
- Bug fixes

## 0.0.345 - 2026-11-01
- Save personal rate tables by site type, dates, weekdays and calendar-day stay length; mark places as not free.
- Show reported RV Parky nightly ranges and recognize rate text in older saved records.
- Separate Google Maps place, Street View and source-record buttons; missing destinations are omitted.
- Read Campendium's current nightly-rate field and exclude reported prices above the budget from sparse-result fallbacks.
- Bug fixes

## 0.0.344 - 2026-11-01
- Retain durable campsite details and amenities, with 48-hour rate refreshes for matching places.
- Skip campground refreshes ruled out by saved equipment and amenity filters; retain saved places without treating expired prices as verified.
- Bug fixes

## 0.0.343 - 2026-11-01
- Consistent trip-wide rest-check totals, with separately labeled recommendation samples.
- Faster nightly filtering and fewer repeated list redraws so access requests can keep running.
- Bug fixes

## 0.0.342 - 2026-11-01
- Reuse saved access routes and timezones, batch missing timezone requests, and check useful places across every leg first.
- Fixed provider request pacing, shared weather/timezone allowances, and explicit incomplete-access counts with targeted retry.
- Bug fixes

## 0.0.341 - 2026-11-01
- Four nightly rest arrival/departure bounds, including local sunrise, sunset and civil twilight.
- Per-source overnight budgets, more honest campground prices, and corrected booking-night availability checks.
- Faster rest-time forecasts, automatic rest suggestions, and missing-station recovery after adding rests. OSM rest searches are temporarily unavailable.
- Bug fixes

## 0.0.340 - 2026-11-01
- Road access to every rest stop is checked in the background right after the rest search, so the lists fill in without scrolling. Rows you scroll to and stops you tap go first.
- Bug fixes

## 0.0.339 - 2026-11-01
- Recommended rest stops are only suggested once their road access is checked, so their + opens right away. Tapping + on any stop whose access isn't checked yet now checks it and opens when done.
- Bug fixes

## 0.0.338 - 2026-11-01
- Settings → Rest stops → RV Parky has a "Free only" switch: it keeps places listed as free plus rest areas, truck stops and stores that list no rate. Campendium has "Public land only" (usually free; Campendium's map doesn't give reliable prices).
- Bug fixes

## 0.0.337
- Faster campground verification with independent, RAM-based rest-stop readers adjustable up to 50.
- Reuse campground timezones and defer road checks until places are viewed; show verification progress and estimates.
- Stop prolonged failed OpenStreetMap retries and remember smaller areas for the next search.
- Read Campendium's local campground tiles and pet policies instead of global recommendations.

Gasket (formerly **Fuel+ Map**). Version names follow `0.0.<versionCode>` (see `VERSIONING.md`).
The old name each build shipped under is in brackets, e.g. `0.0.46 [3.25]`.
Dates are when each build's source was archived (America/Chicago).

## 0.0.336 - 2026-11-01
- RV Parky is now a rest-stop source: rest areas, truck stops, RV parks, campgrounds and stores that allow overnight parking along your route show up in each leg's list (Settings → Rest stops → RV Parky).
- Campendium is read from its map a few areas per search (each area kept 30 days). This is a first version: if Gasket can't read its places yet, the log says what the page looked like.
- Bug fixes

## 0.0.335 - 2026-10-31
- Rest timing checks traffic only on the stretch the rest affects (up to your next rest or fixed departure, at most about 300 miles), so a long trip no longer turns every departure red. The page also has a Least traffic button.
- Each leg's rest stop list has a green "Recommended: lighter traffic after leaving" section that finds places and departure times with lighter traffic afterwards.
- Rest stop lists are ordered by local arrival time.
- Rest stops with a Google Maps page show a location button. Those without one open Street View at the stop.
- Gasket looks up U.S. DOT/BTS rest areas on Maps with NB / SB / EB / WB added (e.g. Ohio Turnpike Plaza).
- Recreation.gov campground details load again, and OpenStreetMap rest areas and campsites are searched again after a slow area.
- Bug fixes

## 0.0.334 - 2026-10-31
- When an added rest stop makes you reach or leave a destination after its time window, the plan now says so instead of quietly timing the rest of the trip from the late arrival.

## 0.0.333 - 2026-10-31
- The price and traffic questions now offer Refresh or Use on-device data (same choices in Settings → Trip defaults).

## 0.0.332 - 2026-10-31
- A trip that reuses stored stations with old prices now asks first: update them, or plan with saved prices. Settings → Trip defaults → Old saved prices on a trip (Ask me / Update them / Use saved prices).
- Before comparing traffic for many departure hours (the earlier-departure allowance), Gasket asks whether to read it or skip it this time.
- Don't use this station: in a station's details or a trip stop, tell Gasket to skip a station (for example a price you know is wrong). Settings → Savings → Station lists brings it back.

## 0.0.331 - 2026-10-31
- Roads to and from rest stops you add no longer bring Google's other routes into the hazard review: those legs keep the road you were on. A new switch in Route → Other routes (Compare roads to and from added rest stops) turns the extra routes back on.

## 0.0.330 - 2026-10-30
- Rest timing explains when an overnight stay can no longer fit, for example when the trip's planned departure has passed and the trip is now timed from leaving now, instead of showing a loading bar and a confusing 24-hour message.

## 0.0.329 - 2026-10-30
- A trip with rest stops that still need departure times no longer gets stuck on Compare after the hazard review: it goes to Stops, where Calculate rest timing finishes them.

## 0.0.328 - 2026-10-30
- Opening a saved trip with rest stops no longer gets stuck in the hazard review: if the trip's roads change while the review is open, it starts over instead of ignoring Yes and No.
- Roads to and from added rest stops no longer get extra toll-free alternatives to review.

## 0.0.327 - 2026-10-30
- Rest stops added after a destination you leave later (a flexible-time departure window or waiting time) are now timed from that departure, so an overnight rest on the way back no longer breaks the plan.
- Adding or removing a rest keeps the departure times your flexible-time plan chose for your destinations.

## 0.0.326 - 2026-10-30
- Avoid loading unrelated future-hour traffic records while searching stored forecasts.
- Make traffic verification pauses explicit and estimate browser fallback using its actual reader count.
- Add periodic traffic progress diagnostics for stalled or slow forecasts.

## 0.0.325 - 2026-10-30
- Skip provisional whole-trip traffic scans when window planning is only collecting stations.
- Explain traffic updates for fuel-stop timing and keep cache diagnostics readable in long-trip logs.

## 0.0.324 - 2026-10-30
- Reassemble stored traffic forecasts across changed leg and stop boundaries; fetch only missing or expired sections at the correct arrival time.
- Show reused forecast sections in progress and improve traffic-cache diagnostics.
- Avoid duplicate traffic requests at almost-identical return/wait boundaries.

## 0.0.323 - 2026-10-30
- Adding a rest stop no longer locks the steps after Hazards: road choices you already reviewed stay with their leg when legs are renumbered.
- Every leg has a rest-stop list, including one with nothing found yet, and the overnight-rest notice opens the leg that needs it.
- Rest stops can be added with traffic forecasts turned off.
- Adding a rest stop and opening rest-stop lists stay responsive: the screen updates first, and road access is checked only for the places you look at.
- Fuel-planning sweeps reuse station data with much smaller result messages to reduce screen stalls.
- Bug fixes.

## 0.0.322 - 2026-10-30
- Reuse weather forecasts across changing location batches and route hours.
- Pace weather requests and respect provider-wide rate-limit cooldowns.
- Improve weather-request diagnostics and skip unavailable forecast horizons.

## 0.0.321 - 2026-10-30
- Hourly forecasts for flexible trip timing no longer stall: a weather request that keeps failing is remembered for a few minutes instead of being retried for every departure hour.
- Traffic forecasts work for the repeated hour when daylight saving ends.
- Station discount eligibility is kept in app storage, and the status says when it's matching stations to your routes.
- Bug fixes.

## 0.0.320 - 2026-10-30
- Forecast traffic reads about twice as fast for a single route and for rest timing: later stretches of the route are read ahead in idle readers, nearby departures reuse stored readings and connections stay open between reads.
- Bug fixes.

## 0.0.319 - 2026-10-30
- Hazard review shows the leg's other routes at the same hours, in lighter blue on the map and in a short list, so you can tell whether a route is better or worse than the alternatives.
- Weather warnings are rated by the on-phone AI before you can approve them; each unique warning is rated once and the verdict applies everywhere it appears.
- Hours whose forecasts don't cover the whole route no longer need a manual approval; the trip says which legs couldn't be fully checked.
- Time windows need your routes first and refuse windows the fastest route can't make.
- Adding rest stops re-checks the hazards on the legs after them at their new times.
- Bug fixes.

## 0.0.318 - 2026-10-30
- Overnight rests are chosen in Stops → Rest stops instead of before leaving Route. Your nightly hours show which places you reach in time for your minimum rest, where a night's rest is needed, and prefill the rest when you add it.
- Bug fixes.

## 0.0.317 - 2026-10-29
- Support arrival-deadline-only planning with departure defaulting to now.
- Use stop-local time zones and preserve saved times across device-zone changes.
- Handle daylight-saving gaps and repeated times explicitly.

## 0.0.315 - 2026-10-29
- Arrange time windows in a numbered journey, with optional tiles at each stop.
- Move trip and nightly-rest preferences above the journey.

## 0.0.314 - 2026-10-29
- Add overnight-rest planning with nightly hours, rest durations and individual-night overrides.
- Suggest stops and departure times for approval before normal trip planning.

## 0.0.313 - 2026-10-29
- Reuse traffic forecasts by trip type: 2 hours, 7 days or 28 days.
- Add per-trip cache overrides and a traffic refresh button in Depart.

## 0.0.312 - 2026-10-29
- Retain future traffic forecasts longer across trips and app restarts.
- Enlarge forecast storage and add adjustable future-forecast reuse days.

## 0.0.311 - 2026-10-29
- Add separate opt-in hazard approval near leg starts and destinations.
- Set a driving-mile radius independently of approval anywhere along the route.

## 0.0.310 - 2026-10-29
- Reuse loaded Maps readers between station search areas.
- Reduce station parsing work and correct scan throttling measurements.

## 0.0.307 - 2026-10-29
- Make automatic hazard approval opt-in for each hazard.
- Add calendar and scrolling time pickers with a 24-hour preference.
- Keep paired time windows in order while editing.

## 0.0.306 - 2026-10-29
- Recreation.gov filters, closure checks and website/Maps links.
- Improve scan scheduling; add command/scroll choices and cautious access-hour checks.

## 0.0.305 - 2026-10-29
- Recreation.gov filters, closure checks and website/Maps links.
- Check campground hours after access-road driving; improve scan scheduling and search choices.

## 0.0.304 - 2026-10-29
- Recreation.gov filters, closure checks and source/Maps links.
- Improve scan scheduling and add command/scroll choices.

## 0.0.303 - 2026-10-29
- Recreation.gov campsite filters, dated closure checks and direct website/Maps links.
- Improve multi-page scan scheduling and add command/scroll search choices.

## 0.0.302 - 2026-10-29
- Accelerate traffic-aware finalist planning and station arrival pricing.
- Reuse speed calculations across parameter trials and skip impossible starting reserves.

## 0.0.301 - 2026-10-28
- Faster long-trip recommendations with compact parallel previews and full verification of finalists.
- Reuse completed planning after hazard review and accelerate speed-based fuel calculations.

## 0.0.300 - 2026-10-28
- Repair rest-stop additions, cached fuel planning and departure-time review.
- Keep completed speed graphs from restarting queued calculations.

## 0.0.299 - 2026-10-28
- Keep adding rest stops without restarting route planning or repeating all hazard approvals.
- Correct rest timing after fuel stops and improve added-stop management.
- Bug fixes.

## 0.0.298 - 2026-10-28
- Map-first hourly hazard review with standard hazard cards, route colors and expandable details.
- Bug fixes.

## 0.0.297 - 2026-10-28
- Keep added rest stops manageable when no new sites qualify.
- Bug fixes.

## 0.0.296 - 2026-10-28
- Expanded setup: traffic readers, rest stops, trip defaults, hazard approval and data downloads. Traffic energy defaults on.
- Shared discovery queue for approved routes and clearer planning failure explanations.
- More patient spare lookup and improved NHTSA/HERE recovery.
- Bug fixes.

## 0.0.295 - 2026-10-28
- Faster screening of promising trips.
- Independent rest-stop detour limit and clearer explanations when no stops qualify.
- Show/hide buttons for API keys in Settings and onboarding.
- Bug fixes.

## 0.0.294 - 2026-10-28
- Add rest stops casually: minimum rest and parking permission only, a rough added time, no trip restart; fuel stops update in the background. Remove a rest the same way.
- Calculate rest timing: choose each departure on a traffic-colored slider (green free flow, yellow within your tolerance, red beyond it but still choosable, gray unknown), then review all rests together. Only new or changed road conditions are asked about afterwards.
- Rest-stop sources get their own radius sliders (up to 50 miles by default, adjustable maximum).
- Stations found by the faster result-page reader are now remembered, so later trips don't re-read those areas. Traffic forecasts are kept longer and the status shows which route is being read and the time left.
- Bug fixes.

## 0.0.293 - 2026-10-28
- Faster regular-fuel discovery using result-page commands, with scrolling fallback.
- Adjustable Google traffic readers: RAM-based default, up to 50.
- Includes the rest-stop fixes from292 and updates the Settings regression check.

## 0.0.292 - 2026-10-28
- Separate indented rest-stop lists, clearer expandable tiles, and quieter stop details.
- Configure each rest source and its supported filters in Settings.
- Fix Ardsley Maps matching; check rest-stop road detours and log incomplete searches.

## 0.0.291 - 2026-10-27
- Per-leg rest-stop lists with source labels, external Maps links and green add buttons.
- Editable details for places without a matched Maps page; rest time is confirmed before adding.
- Resolves release checks that prevented289 and290 APKs from being published.

## 0.0.290 - 2026-10-27
- Includes the per-leg rest-stop menus, source labels and green add buttons from289.
- Fixes the Android Maps reader integration;289’s build stopped before publishing an APK.

## 0.0.289 - 2026-10-27
- Rest stops are listed in a separate submenu for each leg, with the source beneath each name.
- Open matched Google Maps places externally, or tap the green + to choose rest time before adding.
- Places without a matched Maps page have editable details and a mapped-data lookup.
- Bug fixes.

## 0.0.288 - 2026-10-27
- Choose an earlier departure within your whole-trip traffic-delay allowance instead of always waiting for the quietest hour.
- Rest stops open a place view with illustrated surroundings, available photos, amenities and local arrival times.
- Visitor-center and store opening hours no longer stand in for parking hours.
- Bug fixes.

## 0.0.287 - 2026-10-27
- Rest stops show local arrival dates and times beside “Since stop,” including the timezone.
- Reported opening hours flag closed sites and exclude stays that cross a closure. Missing or complex hours remain unverified.
- Bug fixes.

## 0.0.286 - 2026-10-27
- Flexible-time planning leaves later when a trip would reach a destination before its arrival window, instead of rejecting it, and says exactly which window a trip missed.
- After flexible-time planning finds nothing, the app no longer starts ordinary planning (and its traffic lookups) on its own.
- Bug fixes.

## 0.0.285 - 2026-10-27
- Rest stops are now the first card in Stops: every rest area, campground and store along the whole route, numbered in green in route order, with driving time since the last stop and in total. Searched area by area like gas stations, so other trips reuse it.
- Google traffic forecasts keep the stretches they match instead of failing the whole trip, and no longer re-ask stretches Google routes differently.
- Flexible-time planning can start inside the current hour and says why checked trips were set aside.
- Bug fixes.

## 0.0.284 - 2026-10-27
- Traffic forecasts without a key: future traffic comes from Google Maps' own typical-traffic answer, matched road by road. HERE traffic is now opt-in (tolls unchanged).
- Rest stops: find rest areas, campgrounds and other places to stop along a trip, check parking rules and timing, and add one as a stop.
- Download Recreation.gov's federal campgrounds once in Settings → Trip defaults, so rest planning has them on hand.
- Bug fixes.

## 0.0.283 - 2026-10-27
- Add an optional experimental traffic-energy model in Settings → Trip defaults: stop/go fuel use, EV cabin loads and cold-start estimates.
- Bug fixes: correct HVAC warm-up accounting, carry cabin state through charging, and keep closed trips closed when changing traffic settings.

## 0.0.282 - 2026-10-27
- Restore ExxonMobil discount checks after its website moved; large batches continue without losing completed areas.
- Keep usable HERE traffic spans when individual speeds are missing. Disable HERE traffic independently of tolls in Settings → Connections.

## 0.0.281 - 2026-10-27
- Traffic forecasts now apply on long trips: HERE's forecast is used wherever it follows your route, and only the stretches where it takes other roads (often the first block from your start) use normal route times. Route says how much of the trip the forecast covers, or why it wasn't used.

## 0.0.280 - 2026-10-26
- One shared Cost/Time priority per vehicle across windows, Routes and comparison; automatic adjustment is a separate toggle.
- Time-first planning can allow paid tolls with an optional per-leg or whole-trip budget. Unknown prices cannot satisfy a cap.

## 0.0.279 - 2026-10-26
- Time-window planning screens hourly options and fully plans promising trips instead of exhaustively optimizing every combination.
- Hazard-focused review, required enabled time windows, derived return times, and missing air-quality notices in Stops.

## 0.0.278 - 2026-10-26
- Consistent automatic hazard approval when revisiting candidates or recovering forecast data through a fallback.
- Shows why manual review is needed and separates candidates with different forecast coverage.

## 0.0.277 - 2026-10-26
- Keeps hourly weather reading responsive, reuses route geography and cached forecasts, and shows progress within each hour.
- Adds hourly-reading diagnostics and makes cancellation stop queued work.

## 0.0.276 - 2026-10-26
- Hourly planning reuses leg forecasts and rejects impossible timing combinations before costly stop optimization.
- Clarified route/hour candidate counts and arrival-window search bounds.

## 0.0.275 - 2026-10-26
- Faster failure recovery for Exxon/Mobil discount checks, preserving completed results.
- Simplified traffic settings and fixed bottom buttons for road/time screening.
- Optional automatic approval of hourly candidates based on your chosen hazard exclusions.

## 0.0.274 - 2026-10-26
- Flexible trip timing: give a window to leave in (or to arrive in), and choose lowest cost or shortest time. The app first asks which roads you'd take in clear weather, then shows each road's forecast hour by hour (hours that look the same share a screen) for a yes or no. It checks every approved road and hour, with your stops and any waits at your destinations, and Departure tells you when to leave and which route to take on each leg.
- Bug fixes.

## 0.0.273 - 2026-10-26
- Unavailable traffic forecasts no longer block hazard checks, comparison or trip planning. Normal route estimates remain available and are labeled.
- Departure exploration keeps arrival deadlines optional and reports the actual forecast failure. Rejected lookups are briefly remembered to avoid repeated HERE calls; explicit exploration retries can try again.

## 0.0.272 - 2026-10-26
- Optional HERE traffic forecasts now inform route timing and energy estimates, with shared usage limits and reusable forecasts.
- Explore departure windows on traffic-colored sliders with added driving minutes at major points. Choose outbound and return times separately, or compare the whole immediate round trip.

## 0.0.271 - 2026-10-25
- The Walmart+ check for Exxon and Mobil stations works again: ExxonMobil's station finder refused the app's requests, so it's now asked from a hidden exxon.com page, a few areas at a time. If ExxonMobil asks for a check, the usual banner opens it, and finishing it retries the areas that failed.
- Bug fixes.

## 0.0.270 - 2026-10-25
- Searched areas are always reused: every later trip, car and fuel grade uses the stations found in an area searched before (no more re-searching after a week, or for a car on another grade). Only areas never searched are read; Rediscover still searches everything again.
- Stations found just across an area's edge come back when the area is reused, instead of dropping out of later trips.
- Reusing hundreds of searched areas takes seconds instead of over a minute.
- Bug fixes.

## 0.0.269 - 2026-10-25
- Same as 0.0.268 (whose APK build stopped on a test timing problem; no app change).

## 0.0.268 - 2026-10-25
- Comparisons have an "Update prices first" switch. Turn it off and every queued vehicle plans with the stations and prices already saved with the trip, with no price websites read.
- Tapping ✕ while a comparison is updating prices now skips the rest of the update and still finishes that vehicle's trip (and the rest of the batch) with the saved prices. Before, it stopped the trip with "Station discovery did not finish".
- Gas price checks are remembered between runs on the phone again: a refresh no longer re-reads every older price minutes after the last one checked them.
- Bug fixes.

## 0.0.267 - 2026-10-25
- EVgo prices come from EVgo again: its station-detail lookup was refused only because Gasket's request didn't identify itself the way EVgo's app does. Gasket now sends the same app identification, so EVgo stations get EVgo's own per-charger prices. The one-day "EVgo needs a signed-in account" skip from 0.0.266 is removed; Chargeway / PlugShare remain the fallback.

## 0.0.266 - 2026-10-25
- EVgo diagnosis: EVgo doesn't let guest accounts read station details (the token refresh can't fix that), so the app now says so, logs EVgo's refusal reason, and goes straight to Chargeway / PlugShare for EVgo prices for a day instead of retrying every plan.

## 0.0.265 - 2026-10-25
- Searched areas are now actually remembered and shared: a gas station search done for one car, trip or the map is reused by the next instead of scanning the whole route again (searched areas are re-checked weekly; prices still refresh as usual).
- In a multi-car comparison, each gas car reuses the trip's saved gas stations even when an EV planned last.
- Charger tariff lookups remember when a station has no published guest-app price, so later plans don't ask again for 6 hours.

## 0.0.264 - 2026-10-25
- EV charging stops follow the car's charging curve: Fastest plans charge low in the battery and stop more often when that's quicker, charging higher only to cross long gaps, instead of assuming every kWh charges at one average speed.
- Bundled charging curves for 346 EVs from Open EV Data, matched to your car; otherwise a typical curve scaled to its peak. The car editor shows the curve as a graph and lets you type your own kW at each charge level.
- A more realistic (steeper) generic charging curve.

## 0.0.263 - 2026-10-25
- Show Tesla Model 3 / Model Y "Long Range" as "Premium" for 2026 and later (the EPA's names and IDs are kept underneath); Fuel API photos match either name and Tesla photos try Fuel API before Commons.
- Fill in an EV's fastest DC charging rate from Brave Search's answer when it's blank, with That's right / See Brave's answer; a typed number is never replaced and a new trim asks again.

## 0.0.262 - 2026-10-24
- Search Tesla photos by base model, including Model Y Long Range RWD → Model Y.
- Use Fuel API's newest available image year when the requested year is missing; retain rotation and label the source year without changing the car's configuration.
- Broaden Commons model searches and Tesla photo choices across model years.
- Keep saved vehicle identity fields editable and update open dropdowns when choices finish loading.

## 0.0.261 - 2026-10-24
- Share remembered stations and completed scan areas across trips and the map in persistent app storage; separate price updates from rediscovery.
- Reuse overlapping charger discovery and cached vehicle-specific prices; avoid redundant DOE searches with downloaded inventory.
- Give Brave's AI answers 25 seconds and distinguish exterior rear-mounted spare tires.
- Add left/right Fuel API vehicle views in the car editor.

## 0.0.260 - 2026-10-24
- Reuse completed station-price checks across comparison vehicles; avoid repeating unchanged or failed lookups.
- Add “Routes that would work” to failed EV comparison cards and retain checked alternatives when switching cars.
- Choose each vehicle’s planning priority in Route or below its comparison buttons.

## 0.0.259 - 2026-10-24
- Allow charging above the preferred 80% when needed in Cheapest overall mode; show the required charge level and include charging time.
- Refresh expired guest-source authentication once, then pause denied sources and try existing EVgo price fallbacks.

## 0.0.258 - 2026-10-24
- Guest-source confirmation, onboarding key guides and targeted ChargePoint retries from 257, with cancellation-safe stop rebuilding.

## 0.0.257 - 2026-10-24
- Confirm before enabling guest-app EV prices, in Settings and onboarding.
- Add all five optional API keys to onboarding, with expandable setup instructions and provider links.
- Retry failed ChargePoint pages without rescanning stations or discarding successful cached prices.

## 0.0.256 - 2026-10-23
- Optional native guest prices for EA, EVgo and ChargePoint, plus Chargeway/PlugShare coverage for Walmart EV, Mercedes HPC and bp pulse.
- Separate straightforward and experimental tariffs; networks without reliable price readers cannot be selected.
- Preserve connector/charging-level matches, reuse cached tariffs, recheck arrival-time prices and include known session fees. Unresolved prices remain labeled estimates or excluded.

## 0.0.255 - 2026-10-23
- Charger prices from two more networks' public websites: Electric Era and Francis Energy. Both are now listed with the readable networks and on by default.

## 0.0.254 - 2026-10-23
- Comparison batch: a vehicle's "Needs review" note clears once its setup and hazards are reviewed.
- Status bar: opening or closing the other statuses keeps an expanded status message open.

## 0.0.253 - 2026-10-23
- Move batch planning/cancellation to the footer and highlight every vehicle needing review before launch.
- Show an overall batch-time estimate and expand background task lists to the full width.
- Reuse shared station caches and refresh expired batch prices using configured age limits.

## 0.0.252 - 2026-10-23
- Queue vehicles before Adjustments, with background planning and completion/website-check notifications.
- Add adaptive, cache-aware stage estimates and targeted website retries.
- Preserve comparison approvals when switching cars and combine repeated price-age warnings.

## 0.0.251 - 2026-10-23
- Improve ChargePoint price parsing, cached-price reuse and retry backoff.
- Add automatic lowest-cost or shortest-total-time planning, including buffer and detour adjustments while keeping speed settings.

## 0.0.250 - 2026-10-23
- Improve ChargePoint tariff parsing and reuse cached prices; avoid immediately retrying failed pages on overlapping routes.
- Add optional automatic lowest-cost or shortest-total-time planning after hazard approval. Adjust buffer and detour without changing speed settings, then go directly to Stops.

## 0.0.249 - 2026-10-23
- Reduce saved-trip duplication to fix failures when accepting workable EV routes; preserve cached prices across alternatives and vehicles.
- Offer a DOE charger-location download on the first EV trip.

## 0.0.248 - 2026-10-23
- Apply the CPU/GPU setting to both models and show the small model's actual backend.
- Try additional supported WebGPU adapters, including compatibility mode; verify GPU warm-up before use, with CPU fallback.

## 0.0.247 - 2026-10-23
- Make recall rating resilient on CPU: smaller batches, preserved progress and bounded retries.
- Show completed recall counts and explicit retry controls instead of endless rating indicators; expand inference diagnostics.

## 0.0.246 - 2026-10-23
- Search the full 30-minute detour window once; accept 1.0–30.0-minute limits in tenths. Tesla and Mirai demos default to 30 minutes.
- Protect saved trips with atomic writes, checked save results, smaller inventories and storage diagnostics.
- Confirm failed speed previews with the full planner and explain when no green balance band exists.

## 0.0.245 - 2026-10-23
- No APK: the release gate caught an outdated slider-index test. Corrected in 0.0.246 without changing the selected-minute behavior.

## 0.0.244 - 2026-10-22
- Reuse saved EV/H2 route prices after reopening, retaining searched alternatives and original price timestamps.
- Show a gas-style energy-use curve with diagonal lines and separate lowest-energy/lowest-cost tested choices.

## 0.0.243 - 2026-10-22
- Startup loading screen, readiness stages and timing diagnostics; preserve Android edge-to-edge layout.
- Clarify the speed graph’s zero baseline, steps and whole-trip scale; log exact sample values.
- No APK was published for 0.0.242.

## 0.0.242 - 2026-10-22
- Show startup readiness before browser initialization, with loading stages, retry on failure and timing diagnostics.
- Clarify the speed graph’s whole-trip scale, zero baseline and connected steps; avoid crowded ticks and log the underlying samples.

## 0.0.241 - 2026-10-22
- Driving-time savings versus charging/refueling time, with per-road speed controls and trip cost changes.
- Stabilize the existing AI-notice regression check. No APK was published for 0.0.240.

## 0.0.240 - 2026-10-22
- Compare driving minutes saved against extra charging/refueling minutes per speed increase, with trip energy-cost changes.
- Adjust individual roads or all roads; retain route-specific choices and reuse cached graphs without station lookups.
- Account for stop overhead and scheduled waits when highlighting faster trips; retain hourly energy inputs during forecast refreshes.

## 0.0.239 - 2026-10-22
- Check EV alternatives with the same hourly weather and speed limits used after acceptance; retain the validated plan during hazard review.
- Avoid repeated web-price passes during cached route projection and keep large station-processing loops responsive.
- Support EV/hydrogen speed lookups without turn instructions; show a failed recalculation instead of outdated successful stops.

## 0.0.238 - 2026-10-22
- Graph EV/hydrogen speed against energy cost and driving/stop time; honor default speed rules and caps.
- Let ChargePoint recover from automatic checks/loading before requesting verification; improve station-page opening and scheduled-rate parsing.
- Fix completed speed-limit loading bars and retain current vehicle review when switching to an approved alternative.

## 0.0.237 - 2026-10-22
- Weather-aware EV energy and charging estimates, with separate stored/billed electricity and optional measured Model 3 LFP profile.
- Compare slower speed caps using saved stations; hydrogen speed estimates remain explicitly unvalidated.
- Show the selected menu’s full title at every screen width, with compact numbered navigation.
- Corrected charging power budgets, forecast timing and reference regeneration accounting; added numerical and UI regressions.

## 0.0.236 - 2026-10-22
- Compare vehicles for the same trip: independent setup/routes, whole-trip or per-leg costs and estimated time.
- Edit vehicles and return to Compare; select completed plans without rescanning.
- Corrected the release checks for the new Compare step. No APK was published for 0.0.235.

## 0.0.235 - 2026-10-22
- Compare vehicles for the same trip, with independent setup, routes and whole-trip/per-leg summaries.
- Compare energy used, known tolls and estimated travel/refueling time; select a completed plan without rescanning.
- Edit or add vehicles from Compare; compatible edits recalculate from cached prices and require setup/hazard review.

## 0.0.234 - 2026-10-21
- Smooth hydrogen coverage boundaries.
- Fixed gas price labels appearing in EV and hydrogen modes.
- Use precise NWS warning zones instead of spreading mountain warnings across whole counties.

## 0.0.233 - 2026-10-21
- Smooth zoom sizing for station dots, routes and selected-road highlights.
- Fixed main-map hydrogen/EV stations and hydrogen coverage leaking into trips.

## 0.0.232 - 2026-10-21
- Estimated refueling time for gas, diesel and hydrogen stops, with trip and per-leg totals.
- Include refueling time in route comparisons and arrival estimates.

## 0.0.231 - 2026-10-21
- Faster fuel-stop planning and slider calculations; prioritize interactive adjustments.
- Reuse overlapping speed-limit requests and begin alternative-route lookups earlier.
- Fixed alternative-route fuel models retaining the previous vehicle's economy.

## 0.0.229 - 2026-10-21
- Removed the remaining Google-key warning from EV cruising-speed settings.
- Bug fixes.

## 0.0.228 - 2026-10-21
- Reuse completed EV price scans after accepting a feasible route.
- Whole-trip and per-leg summaries on Depart.
- Bug fixes.

## 0.0.227 - 2026-10-21
- Fixed feasible EV routes being missed when charger prices were already cached or learned on another route.
- Bug fixes.

## 0.0.226 - 2026-10-21
- Reuse completed charger searches when switching routes, and offer routes that meet your charging settings.
- Split long Google Maps navigation into balanced, clearly labeled links.
- Bug fixes.

## 0.0.225 - 2026-10-20
Debug diagnostics build.

- Removed experimental AI rendering; added a brief, dismissible flicker-workaround tip when larger GPU AI work starts.
- Visual glitch marker is now an optional debug setting, off by default.
- System traces recorded on the phone (Developer options → System Tracing) now show when the larger AI loads and generates.
- Bug fixes.

## 0.0.224 - 2026-10-20
Debug diagnostics build.

- Experimental AI graphics compatibility mode, enabled by default with an off switch in Local AI settings.
- Bug fixes.

## 0.0.223 - 2026-10-20
Debug diagnostics build.

- Queued local AI explanations reuse one engine briefly, with fresh conversations and bounded memory retention.
- Bug fixes.

## 0.0.222 - 2026-10-20
Debug diagnostics build.

- Queued local AI explanations reuse one engine briefly, with fresh conversations and bounded memory retention.
- Bug fixes.

## 0.0.221 - 2026-10-20
Debug diagnostics build.

- Expanded visual and local AI diagnostics, with a “Mark visual glitch” button and richer shared logs.
- Bug fixes.

## 0.0.220 - 2026-10-20
- EV planning prefers recently checked prices, with a global freshness setting. Unknown prices and unsupported networks are opt-in; hotel/dealership chargers have their own group.
- Public FLO tariff and connector lookups.
- Bug fixes.

## 0.0.219 - 2026-10-20
- Local AI runs on the GPU again; the CPU is only an emergency fallback when the GPU won't start, and the app says when that happened.
- Recall ratings try the GPU too (WebGPU, when the phone's WebView offers it) and no longer fight the larger model for the processor.
- Bug fixes.

## 0.0.218 - 2026-10-20
- Gasket no longer needs a Google key: everything from the keyless test app (website station and price discovery, approximate routes without a key, EV and hydrogen trips with network prices, hazards along the route, tolls, the garage's tires and climate, local AI tire explanations) is now Gasket itself, on main.
- Coming from Gasket Keyless Test: save a full backup there (Settings → Data & privacy) and restore it here. Download the offline charger data and the optional AI model again; they aren't in backups.
- Bug fixes.

## 0.0.217 - 2026-10-20 (keyless test branch only)
- AI stability recovery: stock runtime, temporary CPU-only mode, non-blocking cancellation and protection against repeated startup failures.
- Better crash and memory diagnostics.
- Bug fixes.

## 0.0.216 - 2026-10-20 (keyless test branch only)
- Lower-priority GPU AI execution to reduce interference with the phone's display; CPU-only mode remains available.
- Bug fixes.

## 0.0.215 - 2026-10-20 (keyless test branch only)
- Optional CPU-only AI mode and rendering diagnostics to investigate screen flicker during local AI work.
- Bug fixes.

## 0.0.214 - 2026-10-20 (keyless test branch only)
- ChargePoint prices use the correct station IDs, include service-fee information, and pause for detected website checks.
- Bug fixes, including screen jumps between queued AI explanations and invalid prices being treated as free.

## 0.0.213 - 2026-10-19 (keyless test branch only)
- The offline charger download's progress only moves forward, and its status row goes away when the download finishes.
- Offline charger data now works on long trips (it said "Charger area too large").
- ChargePoint prices: stops trying after a few station pages that don't load, instead of spending minutes on them.

## 0.0.212 - 2026-10-19 (keyless test branch only)
- EV trips: choose the charging networks you use (Parameters → Charging stops). Networks Gasket reads prices from come first; the others, including car dealerships and Tesla Destination chargers at hotels (often listed as free but usually for customers or guests), are dimmed but can still be chosen.
- Getting charger prices from the networks shows the time left and moves steadily, and Tesla prices load about twice as fast.
- Departure's summary tiles keep their text centered.

## 0.0.211 - 2026-10-19 (keyless test branch only)
- EV trips also read ChargePoint stations' prices from their public station pages (each host's rate, fees, or free), up to 20 stations a trip, fast chargers first.

## 0.0.210 - 2026-10-19 (keyless test branch only)
- EV trips read charging networks' own published prices: Tesla Superchargers (the Tesla-owner or non-Tesla rate, peak time of day), IONNA, and Blink (each charger's host-set rate and session fee). Other chargers use the government's price notes or the route's typical rate as before. Settings → Connections can switch it off.

## 0.0.209 - 2026-10-19 (keyless test branch only)
- EV charging prices: more of the chargers' published prices are read (time-of-day and membership prices, ranges, hourly rates), and chargers with no published price use the typical rate of the chargers on your route instead of one fixed guess.
- The charge already in your battery is valued at that same typical rate, unless you type your own. A gas price you entered is no longer used for a battery or hydrogen tank.
- When you get there: its choices sit side by side with wrapping text, "At least one of my destinations will have a charger" is chosen by default for EVs, and its (?) explains all three.
- Departure's trip summary tiles stay on one row. The demo Tesla starts at 80%.

## 0.0.208 - 2026-10-19 (keyless test branch only)
- EV trips: when your route has no workable charging plan, Stops offers the other routes that do; with none, Next says Adjust parameters and takes you back there.
- EV trips: "At least one of my destinations will have a charger" under When you get there. Per destination: full charge, a percentage, miles of range, or time plugged in on Level 1 / Level 2 (with an estimated ending charge), an optional charge limit (like 80%) and the electricity price.
- A Tesla Superchargers only option, and (?) explanations for charger types, J1772 / NACS / CCS and charging speeds.
- A failed plan's Adjustments screen shows just the errors and the station search.

## 0.0.207 - 2026-10-19 (keyless test branch only)
- Merge DOE and Open Charge Map usage into the existing Google/HERE counter pill.
- Keep quota periods distinct and move full-screen menus below taller combined counters.

## 0.0.206 - 2026-10-19 (keyless test branch only)
- Download an offline U.S./Canada charger inventory; keep saved data if an update fails or is cancelled.
- Add optional Open Charge Map coverage, personal-key setup guides and persistent charger-request tracking.
- Use unambiguous published charging rates where available; keep unknown or complex prices labeled as estimates.

## 0.0.205 - 2026-10-19 (keyless test branch only)
- Choose DC fast, Level 2 and Level 1 chargers under Charging stops; use realistic slow-charging estimates.
- Reduce route-discovery requests, retain cached chargers after provider limits, and check connector/charging-level compatibility together.
- Explain detour-limit failures and keep slower nearby chargers available to the planner.

## 0.0.204 - 2026-10-18 (keyless test branch only)
- The spare tire lookup waits for Ask Brave's real answer instead of reading our own question back (it lists every kind of spare); a wrong answer saved that way is asked again.
- Tank size from Brave shows just the figure and the buttons.

## 0.0.203 - 2026-10-18 (keyless test branch only)
- Tank size, spare tire and trim lookups ask Ask Brave (Brave's AI chat, which always answers) first, and only read the Brave search page when the chat gives no answer.

## 0.0.202 - 2026-10-18 (keyless test branch only)
- VIN scanner focuses like GrapheneOS Camera's QR mode: focus, exposure and white balance metered on the scan square every 2 seconds, a larger square, and light-on-dark codes read too. The log now says what the phone's camera lets the app do (focus, zoom, light).

## 0.0.201 - 2026-10-18 (keyless test branch only)
- VIN scanner, for small QR codes: a center square it reads at higher detail, zoom (slider or pinch) when the camera allows it, focus refreshed on the square every 2 seconds, and tap to focus. Modeled on GrapheneOS Camera's QR mode.

## 0.0.200 - 2026-10-18 (keyless test branch only)
- The VIN scanner reads QR codes that hold more than the VIN: a link with the VIN in it, "VIN" written against it, or several fields.

## 0.0.199 - 2026-10-18 (keyless test branch only)
- The tank size from Brave Search is shown like the spare tire's: what Brave said, with That's right and See Brave's answer.
- Tank sizes are read better: the figure next to "tank capacity" wins over a reserve or warning-light amount (a 2020 Sienna read as 4 gallons), and a figure too small for the car is shown but not filled in. An earlier too-small answer is cleared and asked again.

## 0.0.198 - 2026-10-18 (keyless test branch only)
- Bug fixes

## 0.0.197 - 2026-10-18 (keyless test branch only)
- The VIN scan button sits beside Look up and matches it: a barcode in a viewfinder like the Route button.
- The scanner stays plain black until the camera picture is there.
- Year / make / model / trim is one rounded tile that includes the trim, for EPA and custom cars alike, with a little more room above the EPA / custom choice.

## 0.0.196 - 2026-10-18 (keyless test branch only)
- Scan your VIN: the barcode button in the car editor's VIN box opens the camera and reads the VIN label on the driver's door jamb or windshield (Code 39, Data Matrix or QR), then looks it up. It works without Google Play services; the camera picture stays on the phone. The app asks for camera permission the first time.

## 0.0.195 - 2026-10-18 (keyless test branch only)
- Whole-trip comparison works on long trips: the other routes' speed limits are read one at a time and retried by themselves (they were all read at once and given up on after 15 seconds, so every trip was skipped). Try again only shows if they fail three times.
- Routes a saved trip never searched aren't compared on guesses anymore: the comparison names them and offers to search just those routes. A saved trip missing some approved routes also searches only those, not the whole trip again.
- Full backups are compressed (.json.gz, several times smaller); older .json backups still restore.
- Cruising speed for this trip is only in Adjustments, not Stops.
- Bug fixes

## 0.0.194 - 2026-10-18 (keyless test branch only)
- Switching to a cheaper whole-trip recommendation keeps Hazards done: the routes it replaces stay approved alternatives, so Hazards no longer asks about them again, the later steps stay open, and the next station search uses the saved stations instead of searching again.

## 0.0.193 - 2026-10-18 (keyless test branch only)
- Saved trips get toll prices too: a trip saved before toll comparison existed (or with it off) now fetches its toll-free routes when you open it with "Compare with and without tolls" on, and HERE prices its routes (before, HERE was never asked for saved trips' routes).
- The log says why HERE wasn't asked (the comparison switch is off, or you're avoiding tolls).
- Bug fixes

## 0.0.192 - 2026-10-18 (keyless test branch only)
- The lookup counter in the top corner also counts HERE toll lookups: with both keys, Google's and HERE's counts share the pill (G over H); with just one, that count sits where Google's always has.
- The HERE, station finder and car picture keys are where they belong, in Settings → Connections & usage → Other optional keys (they had stayed in Trip defaults → EV & hydrogen).

## 0.0.191 - 2026-10-18 (keyless test branch only)
- Toll prices from HERE: add your free HERE key in Settings → Connections and, when Route compares toll and toll-free roads, each toll road gets its price automatically (with your trailer's axles when you tow). Only roads with tolls of an unknown amount are asked, once each, and each answer is kept 30 days; a monthly limit (2,000 by default, under HERE's free 2,500) stops it before any charge.
- Bug fixes.

## 0.0.190 - 2026-10-18 (keyless test branch only)
- Compare with and without tolls (Route → Other routes): each leg's toll-free routes are fetched too and join the alternatives, and the route comparisons count each route's tolls, so a toll road with cheap stations can still win. With the API key Google estimates the toll amounts; without it the Google Maps website only says a route has tolls, so Route's new Tolls card takes the amount (also for a toll pass or a trailer). A trip whose tolls aren't known isn't recommended.
- Hazards shows each route option's tolls.

## 0.0.189 - 2026-10-18 (keyless test branch only)
- Trip planning runs on several background workers at once. The buffer and detour sliders, the other routes and the whole-trip comparison no longer plan one after another, and moving a slider no longer freezes the app while the trip is planned again (the top bar shows it working).
- Bug fixes.

## 0.0.188 - 2026-10-18 (keyless test branch only)
- Zoomed out, the map shows only the cheapest stations: the cheapest 1% a few states across, more as you zoom in, and every station once the map is a couple of towns across. The list says how many it's showing. Zooming out on a long trip no longer lags.
- A gas station that Google Maps lists several times (the fuel brand, the store's name, an old brand) is now one station, and alternative routes no longer list the stations they share with your main route twice.
- An area whose page loaded its stations and then timed out on a second try keeps them and is no longer reported as failed.

## 0.0.187 - 2026-10-18 (keyless test branch only)
- Station scans find the right number of website readers sooner: they start at 8 and add readers while pages load quickly, and take some away as soon as pages slow down, before they start timing out. In a simulation of slow and fast connections this was within about 15% of the best fixed reader count at every speed.

## 0.0.186 - 2026-10-18 (keyless test branch only)
- Station scans adjust how many website readers run to what your connection can carry: pages timing out cut the readers back, pages loading add them again. Too many readers at once was slowing scans down.
- Bug fixes.

## 0.0.185 - 2026-10-17 (keyless test branch only)
- Station scans no longer lose areas whose page failed to load: they're read again after the pass (fewer readers, up to three tries), so a route isn't left with a stretch of no stations and no workable plan.
- After you finish a website check, the scan restarts gently instead of reloading every reader at once.
- Bug fixes.

## 0.0.184 - 2026-10-17 (keyless test branch only)
- Pause website scans immediately for Google, Walmart or Murphy checks; retry unfinished areas after the visible check closes.
- Show check prompts over the trip and preserve the actual Google challenge URL.

## 0.0.183 - 2026-10-17 (keyless test branch only)
- Automatically retry failed AI explanations with fresh corrective feedback and affected-answer cache cleanup.
- Hide duplicate checked tire warnings after validated AI advice appears; keep pressure checks and fallback warnings.

## 0.0.182 - 2026-10-17 (keyless test branch only)
- Add optional aggressive website-worker mode with emergency memory backoff.
- Avoid unnecessary reloads of short station lists; improve scan timing and cancellation logs.
- Defer queued large-AI explanations during low-memory scans and release idle model RAM.

## 0.0.181 - 2026-10-17 (keyless test branch only)
- Reduce background Maps graphics downloads and memory overhead while preserving station data.
- Retry unreadable or stalled discovery once with normal resources, retaining partial results.
- Reduce price-parser allocations; don't cache a quiet list as proven complete.

## 0.0.180 - 2026-10-17 (keyless test branch only)
- Remember validated AI explanations and prepare all saved vehicles in the background, one at a time.
- Keep completed explanations when switching cars; clear them with the lookup cache.
- Faster station-reader pagination and direct labeled-price refreshes, with fewer visual resources.
- Website-worker ceiling raised to 50; memory safeguards remain.

## 0.0.179 - 2026-10-17 (keyless test branch only)
- Failed Brave lookups offer a bot-check screen and read the answer automatically afterward.
- Improved trim parsing for ordinary summaries and pages echoing the search question.
- Fixed a late-save race after erasing data; detailed logging stays enabled on the fresh setup.

## 0.0.178 - 2026-10-17 (keyless test branch only)
- Better NHTSA photo matching, with selected-model and broader photo searches.
- Fixed EPA mode labels and erased trim caches interfering with vehicle lookups; added trim retry.
- Corrected the older onboarding AI-off default; downloads still require consent.
- Detailed, bounded troubleshooting logs enabled by default on fresh setup.

## 0.0.177 - 2026-10-17 (keyless test branch only)
- Fixed Settings submenu headers to use the standard Back button.
- Onboarding now includes price-display choices, a rounding preview and website-worker controls, without an early setup exit.
- Larger AI defaults on for new setup; downloads still require confirmation. Three AI controls share a row and wrap text.
- Higher RAM-based worker defaults, with warnings for excessive overrides.

## 0.0.176 - 2026-10-17 (keyless test branch only)
- Shorter Advice with expandable explanations; important warnings and acknowledgments remain visible.
- Fuel economy and expandable car details now live in Your car.
- Settings reorganized into seven focused submenus.
- New five-step onboarding, with optional keys, savings setup and explicit local-AI download consent.

## 0.0.175 - 2026-10-16 (keyless test branch only)
- Route review has a square Back arrow beside No/Yes; remembering off asks again when returning to Hazards and never writes temporary answers into settings.
- Demo vehicles prefill fuel/charge and trip-planning values.
- Fixed the empty speed-controls tile in Stops.

## 0.0.174 - 2026-10-16 (keyless test branch only)
- Vehicle-aware hazard ranking, with brief reasons and an optional vehicle-profile override.
- Per-car broken-A/C switch updates climate recommendations and hazard advice.
- Remembering cheaper-route answers is off by default, saved-trip/vehicle-specific, and warns before reuse. New trips always ask again.

## 0.0.173 - 2026-10-16 (keyless test branch only)
- Added Back navigation while reviewing cheaper-route alternatives.
- Expanded statuses show other active work, then pending planning stages, without duplicating the primary scan.
- Automated warning checks now cover every hazard type at two phone widths.

## 0.0.172 - 2026-10-16 (keyless test branch only)
- Wet-weather routes now require acknowledgment when car or hooked-up trailer tires have low tread, naming the hazards and affected tires.
- Applies to default routes, alternate selections and cheaper-route consideration; reuses background weather checks.

## 0.0.171 - 2026-10-16 (keyless test branch only)
- Fixed overlapping tire manufacture-date fields; the spare date now lives in Tire details, not the main Tires tile.
- Larger trailer number tags, plus a numbered spare tag after the last road tire.

## 0.0.170 - 2026-10-16 (keyless test branch only)
- Local AI tire explanations rebuilt: the checked findings now cover each tire's tread, miles left, warranty, rotation, age and the spare, and the AI summarizes the most urgent first (tuned on the real model; see docs/AI_TIRE_EVAL.md).
- Tire age: when your tires were made (the DOT date code) is required; the spare, if undated, is assumed as old as the car's model year allows.
- The tire picture shows the spare lying flat, behind the car or beside it while towing; small trailer wheels get number tags.
- Demo cars each have a different set of tire problems to try.
- Bug fixes.

## 0.0.169 - 2026-10-16 (keyless test branch only)
- The spare-tire lookup names your car's powertrain and reads only what an answer says about your version (a gas Blazer's answer that also covered the Blazer EV opened with the EV's "No spare").
- Bug fixes.

## 0.0.168 - 2026-10-16 (keyless test branch only)
- About this car is read-only; change details in Edit → Details. Switching EPA versions replaces the old version's details.
- Tire type narrows the brand and model lists; picking a model fills its mileage warranty.
- Better spare-tire reading when a spare is optional rather than standard.
- The only car can be removed; popups stay clear of the status bar; "Pick a photo...".
- Local AI explanations are checked more sensibly, and rejections say why in the log.
- Bug fixes.

## 0.0.167 - 2026-10-16 (keyless test branch only)
- The trim box shows while it's asking Brave; the tank size waits for a trim.
- The AI model download shows the time left.
- Bug fixes.

## 0.0.166 - 2026-10-16 (keyless test branch only)
- Pick your trim from a list (Brave Search's answer, plus Fuel API's trims with its key), or type another.

## 0.0.165 - 2026-10-16 (keyless test branch only)
- Trim is required; changing it clears the tank size and asks Brave again.
- First-time setup offers the optional larger AI download.
- The lookup counter shows only with a Google key; full-screen menus only move down when there's a status to show.
- Bug fixes.

## 0.0.164 - 2026-10-16 (keyless test branch only)
- Buffer and max-detour sliders snap to their marks again.

## 0.0.163 - 2026-10-16 (keyless test branch only)
- "Never below" on the buffer slider: a lowest buffer (default 10 mi) that trip adjustments can't go under.
- Replacing a trip with a cheaper one returns to Adjustments, then checks for cheaper trips once more.
- Bug fixes.

## 0.0.162 - 2026-10-15 (keyless test branch only)
- Require vehicle capacity before saving; Route now precedes Parameters.
- Keep equal-width red No / green Yes route-review buttons visible during background work.
- Avoid false extreme-cold statements; improve AI download retries, resume controls and logging.
- Larger AI defaults enabled; model download still requires confirmation.
- Consolidated progress in a wrapping top bar, with tap-to-expand full-screen messages.

## 0.0.161 - 2026-10-15 (keyless test branch only)
- Trip-wide adjustments and optional cheaper-trip maps with hazards, added time and savings.
- Parameters before Route; removed the dollars-per-hour setting.
- Top task dock clears menus and the API meter; fixed stalled hazard AI requests.

## 0.0.160 - 2026-10-15 (keyless test branch only)
- Separate smaller ARM64 and universal APK downloads with Obtainium-friendly names.

## 0.0.159 - 2026-10-15 (keyless test branch only)
- Optional Gemma 4 E4B tire explanations with a verified, resumable model download.
- Expandable top progress bar for simultaneous background tasks.
- Tire advice identifies affected tires; safety notices remain independent of AI.

## 0.0.158 - 2026-10-15 (keyless test branch only)
- Estimated tire wear graphics and required tire details.
- Shared route searches, faster background planning and per-leg sliders/maps.
- Bug fixes.

## 0.0.157 - 2026-10-15 (keyless test branch only)
- Per-leg route choices, adjustments and comparisons.
- Better vehicle validation and website-reader recovery.
- Bug fixes.

## 0.0.156 - 2026-10-14 (keyless test branch only)
- Search the full visible map area; reconcile saved station duplicates after cancelled searches.
- Bug fixes.

## 0.0.155 - 2026-10-14 (keyless test branch only)
- Clearer VIN lookup progress and unresolved selections, with less setup clutter.
- Emergency towing cash guidance in Advisory.
- Bug fixes.

## 0.0.154 - 2026-10-14 (keyless test branch only)
- Up to 20 website readers, more generous RAM defaults and better scan diagnostics.
- Plan CITGO monthly specials once per month across the trip, with confirmed actual fill-up tracking.
- Bug fixes.

## 0.0.153 - 2026-10-14 (keyless test branch only)
- Spare tire: "No spare" with a repair kit (or run-flat tires) mentioned anywhere in Brave's answer now reads as the kit, even when the answer also says a spare can be added; saved answers are read again once.

## 0.0.152 - 2026-10-14 (keyless test branch only)
- The spare-tire question fits Brave Search's 50-word limit again (it was turned away as too long).

## 0.0.151 - 2026-10-14 (keyless test branch only)
- Pages opened for you (Brave Search, NHTSA, a site's check) leave room above and below, so their buttons aren't under Gasket's.
- Tire Rack lookups try again twice after a hiccup; without a size, picking your version comes before the size box.
- Tire details unlock once the tire size is in; tires are no longer needed to go on to the next step (Advice still warns).
- Spare tire: an answer saying a spare was optional shows that as a tip; hybrids are asked about by their full name (Corolla Hybrid, not Corolla), for the tank size too.
- Bug fixes.

## 0.0.150 - 2026-10-14 (keyless test branch only)
- Tire details: the tire size is required; "My car has more than 1 tire size" adds a rear size (each tire then gets its own answer), and a tire's lookup uses its axle's size instead of its own size box.
- "My tires are different", with a tip under the choice about tires put on 5,000+ miles apart; By mileage comes first.
- The demo cargo trailer's tires have their type, so its fuel rating shows.
- Bug fixes.

## 0.0.149 - 2026-10-14 (keyless test branch only)
- Recalls on record load for every car again: NHTSA's "no recalls under that name" answer counts as none, and shorter model names are tried (an EPA name like "Model 3 Long Range AWD" finds "Model 3").
- Bug fixes.

## 0.0.148 - 2026-10-14 (keyless test branch only)
- Tires: a Fuel rating section with a tile for the car and each hooked-up trailer, summing up every tire (mixed tire types count for their share); the overall rating shows under Tires.
- Tread-difference warnings by drivetrain (AWD, on-demand AWD, full- and part-time 4WD, front- and rear-wheel drive), suggesting the axle that just rolls along where there is one.
- "Why tread matters" sits under the tread answer; the car tire details page ends with the tires themselves.
- "+ Add car" is a blue button beside Edit; car photos keep their own shape instead of being cut off.
- Bug fixes.

## 0.0.147 - 2026-10-14 (keyless test branch only)
- Tire details: choose "My tires are all the same" or "My tires aren't all the same" under the size, each with an explanation; the tread question follows it, and different tires go straight to each tire.
- Edit your car in its own page with Discard changes and Save at the bottom; the name comes first, then the VIN through the picture style, then the picture.
- A "New photo" button beside Edit picks another public photo; a new car shows a tip instead of a stand-in drawing.
- Bug fixes.

## 0.0.146 - 2026-10-14 (keyless test branch only)
- Organize car and trailer tire details into their own menus, with mirrored dually selectors.
- Keep a clean hooked-up overview; remove its trailer label.
- Improve keyless photo matching and add a photo picker alongside device images.
- Tire buttons show each tire's miles, warranty and tread; the Tire details and trailer rows say when tires still need details.
- Bug fixes.

## 0.0.145 - 2026-10-14 (keyless test branch only)
- Show previously known stations as you pan the main map, without new API calls.
- Use the correct hourly forecast at each route ETA.
- Refine demo vehicle and spare-tire details; add diesel powertrain and correct passenger dual-tire order.

## 0.0.144 - 2026-10-14 (keyless test branch only)
- Round vehicle photos to match the garage tiles.

## 0.0.143 - 2026-10-14 (keyless test branch only)
- Demo vehicles default to photos; fixed Wikimedia thumbnails and Mirai photo lookup.
- Demo warnings identify only non-EPA sample values.

## 0.0.142 - 2026-10-14 (keyless test branch only)
- Empty fresh-install garage and opt-in four-vehicle demo, without station data.
- Anchored setup menus and EPA, NHTSA and custom vehicle entry.
- Bug fixes.

## 0.0.141 - 2026-10-14 (keyless test branch only)
- Empty fresh-install garage and opt-in four-vehicle demo, without station data.
- Anchored setup menus and clearer EPA, NHTSA and custom vehicle entry.
- Bug fixes.

## 0.0.140 - 2026-10-13 (keyless test branch only)
- NHTSA selection for vehicles beyond EPA coverage, plus a labeled Ram dually demo.
- Improved truck tire-size reading and manual Tire Rack model matching.
- Bug fixes.

## 0.0.139 - 2026-10-13 (keyless test branch only)
- Clearer custom vehicle entry alongside the full EPA catalog.
- Matching rounded image buttons with readable wrapping labels.
- Bug fixes.

## 0.0.138 - 2026-10-13 (keyless test branch only)
- Lock both trailer dimensions and improve axle dragging versus scrolling.
- Revised ruler/control placement and right-aligned Specify arrows.
- Bug fixes.

## 0.0.137 - 2026-10-13 (keyless test branch only)
- Horizontal dual-tire controls, trailer-scoped size autofill and confirmed Delete shortcut.
- Unlock/edit/lock-to-save trailer length.
- Bug fixes.

## 0.0.136 - 2026-10-13 (keyless test branch only)
- Resizable trailer body, measurement rulers and tire-size-aware wheel spacing.
- Driver/passenger tire columns and quick trailer unhooking.
- Bug fixes.

## 0.0.135 - 2026-10-13 (keyless test branch only)
- Smooth touch axle dragging, clearer dual-tire controls and consistent trailer spacing.
- Bug fixes.

## 0.0.134 - 2026-10-13 (keyless test branch only)
- Trailer tire selector and movable, order-preserving axle visual.
- Bug fixes.

## 0.0.133 - 2026-10-13 (keyless test branch only)
- Styled pickers, improved image controls and individual tire/trailer editing.
- Blue anchored headings, required asterisks and nonintrusive tow controls.
- Bug fixes.

## 0.0.132 - 2026-10-13 (keyless test branch only)
- Styled selectors, date dialogs and vehicle image controls.
- Correct Tires header anchoring and required-field markers.
- Improved individual tire lookup and trailer tire editing.
- Tow mode reveals controls without opening a submenu.
- Bug fixes.

## 0.0.131 - 2026-10-13 (keyless test branch only)
- Consistent blue tile headings and unobstructed submenus.
- Safer car editing and confirmed discard actions.
- Easier tire selection, spare storage location and clearer tread estimates.
- Future-leg hazards load concurrently with yellow AI progress notices.
- Bug fixes.

## 0.0.130 - 2026-10-13 (keyless test branch only)
- Tile headings stay visible while scrolling their tile.
- Earlier background hazard checks with a distinct AI-rating stage.
- Clearer VIN trim and recall-lookup results.
- Bug fixes.

## 0.0.129 - 2026-10-13 (keyless test branch only)
- **VINs find their EPA version more often.** Each version the EPA lists (like "Sienna 2WD" and "Sienna AWD") is scored against what the VIN says: two- or all-wheel drive (including NHTSA's "4x2"), hybrid, plug-in, flex fuel, diesel. When versions still tie, the on-phone AI picks the closest one, only when it's clearly closer, and says so. Then the engine / transmission follows from the engine size and cylinders.

## 0.0.128 - 2026-10-13 (keyless test branch only)
- **Typed addresses can have stops in between:** "+ Add a stop" between From and To (each stop its own leg, like a Maps link's).
- **VIN lookups fill the car in once:** the year / make / model / engine boxes no longer empty and refill themselves; looking up the same VIN again leaves them alone. The NHTSA VIN check tries again by itself if NHTSA's page errors.
- **"Now" means leaving now:** it stays current while you look around. A reopened saved trip asks when you're leaving again.
- **Spare tire:** Brave's AI is asked to answer in a fixed way and to write the tip itself in one short sentence; the tip looks like the app's other tips. "See Brave's answer" opens its page for you.
- **Status bar:** wraps on the map, a short line in full-screen menus, "Preparing…" before the first area is done, and a ✕ on Adjustments' own progress too.
- **Search this area** uses fewer website readers and the areas nearest the middle, so the map stays smooth while it runs.
- Bug fixes.

## 0.0.127 - 2026-10-13 (keyless test branch only)
- **The spare tire is read right.** "Doesn't come with a spare" now wins over any mention of one (room for it, buy one separately), so cars with a repair kit no longer show up as having a spare. When the answer says you can get a spare anyway, a tip under "What your car has" says so (with its size, when given).
- **Air checks follow what you picked:** the spare's monthly air check only comes up once you've chosen a full-size or compact spare.
- **New in Advice: tire pressure.** A monthly tick for setting your tires to their cold pressure (the sticker in the driver's door jamb); the trip waits for it like the others.
- During a background station search, Stops and Departure are grayed out too, and Advice → Parameters works.
- Speed by road shows only your route and stops on the map, not every other station.
- Bug fixes.

## 0.0.126 - 2026-10-13 (keyless test branch only)
- **Station searches and price updates can run in the background.** Leaving one (✕, Back or the phone's Back) asks whether to cancel it or keep it running. In the background, a status bar shows its progress with a ✕ to cancel (on the map under the top bar, and in the empty space above the step tabs in full-screen menus), and anything that would change it is grayed out: the car, route and hazards steps, grades, fuel mode, refresh, settings and other trips. When it finishes, the bar offers to open your stops.
- The map's own search shows in the same bar, and gives way when you start a trip search.
- **No more hazard loop:** warnings the AI couldn't get to are read again once, with time to finish, then kept as worded.
- Bug fixes.

## 0.0.125 - 2026-10-13 (keyless test branch only)
- **Website routes follow the roads.** Without a key, a route's line now comes from the Google Maps page's own full drawing (thousands of points, simplified to about 10 m) instead of a few dozen points, so the map, detours, hazards and speed-by-road stretches line up with the real roads.
- **Main map refresh menu:** the same blue buttons as the trip, each with its (?) beside it; no Close button (tap anywhere else).
- **Walmart lookups no longer time out** on long trips: smaller batches, and a slow batch is read again in halves before it counts as an error.

## 0.0.124 - 2026-10-13 (keyless test branch only)
- **Turn-by-turn directions without an API key.** The Google Maps website's own directions (road names, each stretch's miles and time) are now read for each route, so website routes know their roads like API routes do, and **cruising speed works without a key** on any route Maps sent them for.
- **Hazards no longer hang** waiting for the on-phone AI. Warnings are sorted by their wording at once; while the AI is still summarizing, the list says so and updates by itself when it's done.
- Adjustments: the No API and API buttons match, their (?) sit evenly between them, and ▾ shows a matching "Discover stations" button with its own (?).

## 0.0.123 - 2026-10-13 (keyless test branch only)
- **Trips with stops in between, on website routes (no API key), know where each leg ends.** Every leg used to count as mile 0, so Departure put all the fuel stops on the last leg ("0 mi · no fuel stops" on the way there), and the per-leg detours and tank tiles were off too.

## 0.0.122 - 2026-10-12 (keyless test branch only)
- **Leaving is required**, and **Now** fills in the current time.
- **Head back right away** is a switch on round trips (on by default): no date to pick, the way back starts when you arrive. Turn it off and Head back becomes a required time after you leave.

## 0.0.121 - 2026-10-12 (keyless test branch only)
- **Route is shorter:** the summary tile under it is gone (routes are picked on Hazards; the "approximate website route" note moved there).
- **"Now" and "Right away" work on the phone:** they swap in a fresh empty date box, and the button lights up while you're leaving now / heading back right away.
- **Adjust no longer breaks on another route of a saved trip.** If the stations the trip already knows can't plan the route you picked, it finds stations along that route instead.
- Parameters: the (?) on "Check Google's other routes too" says that without a key, website discovery searches those routes too.
- Bug fixes.

## 0.0.120 - 2026-10-12 (keyless test branch only)
- **Advice's tick boxes really hold the trip.** Unticking "I understand when to use recirculate" (or a due spare check) keeps every later step closed, however you get there.
- **Adjustments refresh buttons are blue**, with a refresh icon. "Discover stations again" moved into a small ▾ menu on the No API button, since discovery already runs by itself.
- **No false "coverage is partial" warning.** A website list that scrolls to its bottom and stops growing counts as finished (and is cached), so only lists that were really cut short are reported.
- Bug fixes.

## 0.0.119 - 2026-10-12 (keyless test branch only)
- **Weather from the National Weather Service.** Hazards now use the NWS's own hourly forecast (its forecasters' wording, like "Thunderstorms Likely" or "Freezing Rain", with the chance) for the next 6½ days, and the list shows it. Past that, or if the NWS doesn't answer, Open-Meteo's National Blend of Models. Air quality still comes from Copernicus.
- Bug fixes.

## 0.0.118 - 2026-10-12 (keyless test branch only)
- Route: Leaving comes before Round trip, and "Now" / "Right away" clear a picked time on the phone too.
- Hazards: each route tile has its own progress bar while its weather is checked (two routes at a time), the panel fits itself to the route tiles, and a notice says hazards are projections that can change with little warning.
- Bug fixes.

## 0.0.117 - 2026-10-12 (keyless test branch only)
- **Faster website discovery along a route.** From a 2,600-mile round trip's log: the readers spent 45% of their time waiting for rows that never came, so a list that's at its bottom and quiet for 4 seconds now counts as done (long lists still get up to 12). Search areas are 10 miles apart instead of 6 (57% of rows were repeats). When the phone runs low on memory, readers past the first four step back and free their pages.
- Without an API key, speed limits aren't looked up at all (cruising speed is off), so they don't compete with discovery.
- Bug fixes.

## 0.0.116 - 2026-10-12 (keyless test branch only)
- **New Hazards step, after Route.** You pick each leg's route here, on the big map (the panel takes a quarter of the screen): every option is drawn, with each hazard colored where and when you'd be in it, and labeled on the route you pick. Round trips and trips with stops in between go one leg at a time, with "Step 1/2" at the top. Route is now just where you enter the trip (with a "head back" time for round trips).
- **Hazards are color-coded and say what they are.** Weather warnings are placed on the route by their own outline or by the counties they list (county outlines for all 50 states are built in), and vague ones like a "Special Weather Statement" are read by the on-phone AI so the map says "Dense fog" or "Strong storms". The list keeps the original notice.
- Departure shows the hazards on your route without labels, and only your stops (no dots for the other stations). The weather card moved to Hazards.
- Bug fixes.

## 0.0.115 - 2026-10-12 (keyless test branch only)
- Cruising speed is off without a Google API key (website routes don't have the road details it needs): its controls stay on screen, grayed out, with a short note at the top, and stops are planned at the speed limits.
- Without a key, Stops and Departure note that the costs are rough estimates.
- Bug fixes.

## 0.0.114 - 2026-10-12 (keyless test branch only)
- **Weather and air along the way.** Departure shows what you'll drive through, where and when you'll be there: storms, rain, snow, ice, fog, strong wind, heat and cold (Open-Meteo's forecast, up to 16 days ahead), unhealthy air from smoke, smog or dust (Copernicus air-quality forecast, about 5 days ahead), and National Weather Service warnings. Each stretch says what to do: your climate preset for that weather, recirculate through bad air and back to fresh after, and tire advice from your tread and tire type.
- **Spare tire read by the AI.** The rating model on the phone now reads Brave's answer (setting aside what the car doesn't have), so "no spare, it has a repair kit" is no longer read as a compact spare. An answer misread before is read again, and if you'd confirmed the wrong kind you're asked again.
- Bug fixes.

## 0.0.113 - 2026-10-12 (keyless test branch only)
- Cruising speed works on website routes (no API key): the major roads and their limits now come from the FHWA road inventory along the route, since website routes have no turn-by-turn text.
- Detailed debug logging for website discovery: the area plan, progress every 50 areas, a per-area timing table (page load, list shown, last new row, stop reason, rows, new stations) and a summary of where the time went (lane use, idle tail, waiting after the last row, overlap between areas, phone memory).
- Bug fixes.

## 0.0.112 - 2026-10-12 (keyless test branch only)
- Going over the limit by default now starts at +0, and "no faster than" starts at your car's ideal cruising speed.
- The "let the buffer and speed sliders adjust each other" option is gone: each slider stops at the gray where the other doesn't leave enough gas.
- RAM-based website reader count, adjustable from 1 to 16 in Settings.
- Lazy reader creation and idle-reader cleanup after scans.
- Bug fixes.

## 0.0.111 - 2026-10-12 (keyless test branch only)
- Walmart website prices fill keyless discovery and all-grade refreshes.
- Faster tests with simulated worker clocks, parallel checks and cached build dependencies.
- Bug fixes.

## 0.0.110 - 2026-10-12 (keyless test branch only)
- Optional Google key with website station discovery and approximate website routing.
- Full-list scrolling, four readers, progress, cancellation and duplicate detection.
- Special-weather answers are separate for each season.
- Bug fixes.

## 0.0.109 - 2026-10-12 (keyless test branch only)
- Adjustments-only refresh controls with separate scan buttons and trip-based help.
- No-API refresh handles all fuel grades and diesel where prices are published.
- Correct price-age warnings and fuel-control layering.
- Bug fixes.

## 0.0.108 - 2026-10-12 (keyless test branch only)
- Special-weather presets can copy defaults from their parent season.
- Mileage entries show their logging time.
- Faster no-API refresh with four readers and fewer unnecessary waits.
- Reader memory cleanup and incremental price saving for long scans.
- Bug fixes.

## 0.0.107 - 2026-10-11 (keyless test branch only)
- Refresh cards in Adjustments, Stops and Departure, with API/no-API choices.
- Uncapped website refresh with progress, estimated time remaining and Cancel.
- Persistent station price history, included in full backups.
- Bug fixes.

## 0.0.106 - 2026-10-11 (keyless test branch only)
- Faster saved-price refresh with two parallel readers and targeted early completion.
- Shorter release notes; credits remain in project information.
- Bug fixes.

## 0.0.105 - 2026-10-11 (keyless test branch only)
- **Saved-trip price refresh.** Update matched regular prices from Google Maps web without spending Places or Routes calls. Keep saved stations, route geometry, other fuel grades and unmatched prices; persist refresh results separately from original discovery time.
- **Separate Routes budget.** Default 9,500 monthly attempts for current Essentials routing, enforced atomically before network requests. Cached routes remain usable at the cap.
- Bug fixes.

## 0.0.104 - 2026-10-11 (keyless test branch only)
- **Optional keyless nearby regular prices.** OpenStreetMap locations and Google Maps web search prices, bounded and cached without a paid Places fallback. Coverage and unknown update times are explicitly labeled. Routes and other grades remain unchanged.
- Separate test installation (`com.bensanzone.fuelmap.keyless`), preserving the regular app and its data.
- Bug fixes.

## 0.0.103 - 2026-10-11
- **Keep car pictures.** Downloaded and imported pictures live in app storage and travel with full backups; upgrade preserves existing cached images and photo metadata.
- **Direct APK downloads.** Signed APKs are available on each GitHub release without unpacking an Actions ZIP.
- Bug fixes.

## 0.0.102 - 2026-10-11
- **Complete tire options.** Keep separate Tire Rack product variants instead of merging different speed/load ratings under one model name. The model selector distinguishes ratings and fills the matching warranty and wear rating. Read plain-text categories and image pagination controls, and log rejected cards for incomplete catalogs.
- Bug fixes.

## 0.0.101 - 2026-10-11
- **Tire catalog and warranty autofill.** Read Tire Rack's product cards, results-per-page selector and dynamically loaded pages so brands and models beyond the first results appear. Refresh older incomplete caches, preserve manual warranties, and fill ratings and mileage warranty for an existing or newly selected catalog tire.
- Bug fixes.

## 0.0.100 - 2026-10-11
- **Fuel-mode pill.** A pill at the left of the top bar switches the map between ⛽ Gas & diesel, ⚡ Electric and H₂ Hydrogen. The selector next to it follows: gas grades, charger speed (Fast / Level 2 / All) or hydrogen pressure (All / H70 / H35). Pins, the list, refresh and "Search this area" show chargers or hydrogen stations in those modes, and the mode follows your car when you pick one of another kind. The ⚡ button is gone; its options (hydrogen range shading) are under "EV & hydrogen options…" in the pill's menu.
- Bug fixes.

## 0.0.99 - 2026-10-11
- Fix Tire Rack lookups getting stuck when the hidden page is reused for model and trim requests. Readers are keyed to each request, and lookups share a queue instead of replacing one another.
- Stop stalled page loads, response bodies, and native bridge requests. Show site restrictions, connection errors, timeouts, and unreadable results with a manual retry button and detailed debug logs.
- Ignore a factory-size answer when another version or a manual size was selected while it was loading. Read linked result pages without destroying the active reader.
- Resume incomplete lookups after restarting the app; unfinished requests are no longer cached as completed failures.

## 0.0.98 - 2026-10-11
- Tire Rack vehicle-picker requests now time out cleanly instead of leaving the tire lookup spinning forever. The lookup reports the failure and can retry later.

## 0.0.97 - 2026-10-11
- **Tire Rack sizes work for every car.** Tire Rack files cars under its own names (a 2011 Sienna LE is "Sienna FWD" + "LE V6"), and its size page answers only to those. Tires now asks Tire Rack's vehicle menu for its names and matches your car by trim, drive, engine and body, so the factory size comes up on its own. When that isn't certain (no trim, or two close matches) you pick your version from Tire Rack's list, and you can change it any time.
- Bug fixes.

## 0.0.96 - 2026-10-11
- Bug fixes (Tire Rack's version list is asked from its vehicle picker).

## 0.0.95 - 2026-10-11
- **Pick your trim for tires.** When Tire Rack can't find your car's trim (or there's none), Tires → Tire details shows a dropdown of versions: Tire Rack's own names when its page lists them, plus the model's trims from Fuel API if you have a key.
- Bug fixes.

## 0.0.94 - 2026-10-11
- Bug fixes (older cars' paint colors are looked up again; Tire Rack's version list reads more of its page).

## 0.0.93 - 2026-10-11
- **Tire Rack versions.** When Tire Rack doesn't know your trim (or the car has none), Tires lists the versions Tire Rack has for your model; pick yours to get its factory tire size.
- Older cars (like a 2005 Mustang) get their factory paint colors too: Fuel API only has their side view, so that's what's shown.

## 0.0.92 - 2026-10-11
- Climate control's seasons start with winter.

## 0.0.91 - 2026-10-11
- The current season's outline in Climate control is subtler: a thin, faint light that moves slowly.

## 0.0.90 - 2026-10-11
- Bug fixes (0.0.89's source didn't build).

## 0.0.89 - 2026-10-11
- **Climate control seasons** get an emoji each (🌷 ☀️ 🍂 ❄️), and the season you're in has a glowing light running around its outline. The summary next to the Climate control heading is gone.

## 0.0.88 - 2026-10-11
- The car picture buttons only show while you're editing the car.

## 0.0.87 - 2026-10-11
- **Special weather, by season.** In Climate control, each season now has "Adjust for special weather conditions" right under it, with "What would you do if it's…" for the weather that season brings (winter: snowy, icy, frosty, foggy; and so on). An answer counts in every season that has that weather.
- Import your own picture of a car into the Garage.

## 0.0.86 - 2026-10-10
- **Fuel API is back for colors.** With your Fuel API key in Settings, Edit → Picture lists your trim's factory colors; pick one to see your car in it ("As photographed" goes back to NHTSA's photo). Pictures are shown as Fuel API delivers them, watermark included. They're from the front three-quarter angle closest to NHTSA's (EVOX makes its color pictures at only three angles, none of them NHTSA's shot).

## 0.0.85 - 2026-10-10
- **Photo or Doodle.** Your car's picture is NHTSA's photo of the model, or for cars NHTSA doesn't have (older ones), a photo from Wikimedia Commons, credited to its photographer. Switch to Doodle under Edit → Picture for the app's own drawing of your car's body style in the color you pick; colors are only for the doodle.
- Fuel API is gone (its pictures can't be used without a license), and its saved key is deleted.

## 0.0.84 - 2026-10-10
- **NHTSA's photo first.** Your car's picture is NHTSA's photo of the model. Fuel API (with your key) is only asked when you pick one of your trim's factory colors under Edit, or when NHTSA has no photo of the car; "As photographed" goes back to NHTSA's.

## 0.0.83 - 2026-10-10
- **Your cars, with pictures.** The Garage shows one car at a time with its picture: swipe, tap the arrows or use the arrow keys for the next one. Pictures are NHTSA's photo of the model; add a Fuel API key in Settings and you get your exact trim in its factory paint colors (pick yours under Edit). No photo: a drawing of the body style in your color. Each picture is downloaded once and kept.
- Remove a car from Edit (the small x on the car buttons is gone).

## 0.0.82 - 2026-10-10
- **"What would you do if it's…"** replaces the weather presets in Climate control: snowy, icy, frosty, foggy, rainy, stormy, full of pollen, hot & sunny, humid, smoky or polluted. The ones that come with this time of year are listed first, and Advice shows your answers for them (and which are still open).
- The scroll button sits clear of the Back / Next bar, and turns into "back to the top" near the end.
- Bug fixes (including a lag when the gauge reaches empty).

## 0.0.81 - 2026-10-10
- **An empty tank isn't a starting point.** Empty on the gauge, 0% or 0 miles now grays out Adjustments, Stops and Departure. A red box under the gauge says how much to put in first: enough to reach the nearest station Gasket knows, or the first one along your route (0.1 mile extra included), with a button to use that amount.

## 0.0.80 - 2026-10-10
- **Cabin climate advice.** The card explains when recirculate does make sense (harsh allergens, heavy pollution, and very hot, humid days when the A/C can't keep up and the windows could fog), and you tick "I understand when to use recirculate" once before the trip goes on.
- New High pollen weather preset, and a "No cabin air filter" switch under your car's controls (recirculate is flagged less for those cars).

## 0.0.79 - 2026-10-10
- **Climate control.** A new Garage section: tell Gasket what your car's climate controls have (automatic, dual-zone, heated / cooled seats, heated wheel, rear defroster, sunroof, fan steps), then save your favorite settings as presets: one for each season, any weather you like (rain, snow & ice, foggy windows, hot & sunny, frosty mornings, humid, smoke or dust), and your own. Each preset opens its own page with a sensible starting point.
- **Fresh air, not recirculate.** Advice shows this season's preset and explains why to keep it on fresh air: recirculating makes you drowsy, and with the A/C on the air gets very dry. A preset that recirculates gets flagged.

## 0.0.78 - 2026-10-10
- A trailer's "Unhook & save" is now just "Unhook" (changes are always kept), and "Discard changes" is in orange.

## 0.0.77 - 2026-10-10
- **Tire details on their own pages.** "Tire details" (or "Car tire details") and each hooked-up trailer are now rows that open their own page.
- **Trailers.** A new trailer is hooked up right away and opens to fill in. Its page ends with Delete, Unhook & save, and Discard changes. Unhooked trailers wait under "Saved trailers", next to "+ Add a trailer", where you can hook one back up.
- The alignment tip now says it only applies when both tires on that axle went on around the same time.

## 0.0.76 - 2026-10-10
- **Tow mode.** A switch at the top of Tires: "Tire details" becomes "Car tire details", and each of your trailers gets its own tile (name, hooked up or not, axles, tires per axle, size, Tire Rack tires, wear rating, warranty). Keep as many trailers as you like; the hooked-up ones are drawn behind the car, one after another, and their tires count.
- **Each tire by tread depth or by mileage.** By mileage, every tire opens its own page: its miles, the maker's mileage warranty (filled in from the car's or trailer's tire details) and whether it's been rotated, plus an optional Tire Rack lookup by size.
- **No half-filled tires.** When your tires aren't all the same, the Garage won't go on until every tire is filled in, or you discard the tire changes; Advice warns that your tires could be unsafe.
- **Dual rear wheels only where they can be.** The switch is hidden for cars the EPA rates and anything that isn't a pickup or van, turned on by itself when your VIN says the truck is a dually.
- The understeer crash star now fades out with the rest.
- Bug fixes.

## 0.0.75 - 2026-10-10
- **The spare check is required.** With a full-size or compact spare, Advice's Next waits until you tick "I aired up my spare" (the later steps stay grayed out). The tick lasts 30 days, saved trips included.
- **Tires by position, with pictures.** Turn on dual rear wheels (pickups and vans only; grayed out for other cars) and the picture becomes a dually with four rear tires. Turn on a trailer and pick its axles (1–3) and tires per axle (2 or 4): it hooks up behind the car. Every tire is numbered on the picture, colored by its tread, and gets its own box. Mismatched duals are flagged.
- **Understeer vs oversteer:** the oversteer car now spins the right way (counterclockwise on that left-hand curve), and the second understeer car runs farther off the road into a tree, because understeer is the safer of the two, not a safe one.
- Bug fixes.

## 0.0.74 - 2026-10-10
- **No more lag from rating recalls.** The AI model now runs in the background, apart from the screen, so scrolling and taps stay smooth while it works (if a phone can't, it falls back to one recall at a time).
- **Open recalls first.** Once your VIN has been checked at NHTSA, the recalls still open on your car show up front and are rated right away. The rest (fixed on yours, or for other cars of the model) sit in the folded list and are rated only when you open it. Without a VIN check, nothing is rated until you open the list.
- Bug fixes.

## 0.0.73 - 2026-10-10
- **Past the monthly Google lookup cap, prices still update where they can.** Walmart and Murphy USA prices come from their own sites, so they keep refreshing; the warning now says "Only locations already in your phone's storage were updated, for Walmart and Murphy USA" (on the map and when planning stops).
- Bug fixes.

## 0.0.72 - 2026-10-10
- **Smoother recall rating.** The AI rates recalls three at a time with a pause in between, and goes much slower while you're not on Advice.
- **Clear cache, keep your setup.** Settings, your cars, saved trips, anything that cost a Google lookup, and the recall-rating model stay in the app's storage. Everything that can simply load again (recalls and VIN checks, Tire Rack and Brave answers, recall ratings, logos, speed limits, station lists from the stores' own sites) is now in the cache, so Android's "Clear cache" lets you watch it all load fresh.
- Bug fixes.

## 0.0.71 - 2026-10-09
- **Why tread matters** now loops: the rain never stops, the cars hold at their stopping points for a moment, fade, and drive in again. They face the right way, and an arrow marks where they started braking.
- **Why the better tires go on the back** has three scenes: understeer where the front tires skid, then grip again and the car stays on the road ("Phew!"); understeer where it runs off onto the grass but stays upright ("I'm okay!"); and oversteer, where it spins, rolls over and catches fire ("Not okay! Help!"). The front wheels turn and leave skid marks, and it loops too.
- Bug fixes.

## 0.0.70 - 2026-10-09
- **Your VIN stays private.** The VIN box shows dots like a password, with an eye to show it; the VIN no longer appears under Features, and the debug log writes [VIN] instead of it.
- **Why tread matters, animated.** Three cars brake from the same speed on wet roads in the rain: on new tires the car stops at the stop sign (158 ft); on worn tires they slide 68 and 143 ft past it.
- **Understeer vs oversteer, animated.** On a wet curve, the car with the better tires on the back runs wide and grips again; the one with worn rear tires spins off the road and rolls over.
- Both open as their own pages from Tires, with Back to return.
- Bug fixes.

## 0.0.69 - 2026-10-09
- **Tires, rebuilt around safety.** The line under Tires shows the type, a fuel-economy score out of 10, the wear rating and the tread left, each colored from green to red. Tire details fold away once filled in; the tread is in front.
- **Each tire on its own.** Turn on "My tires aren't all the same" to measure each corner (plus dual or trailer wheels). Gasket says where each tire should go: the better pair always on the rear, and worn tires replaced instead of moved back (on a front-wheel-drive car with worn fronts: new ones on the rear). It allows for your drive, including all-wheel drive's need for matched tires.
- **Pictures that show why:** how much farther worn tires take to stop on a wet road (Discount Tire's test figures), and understeer vs oversteer.
- **Your spare tire.** Gasket asks Brave Search whether your car has a full-size spare, a compact one, a repair kit or none, for you to confirm. Advice asks you to tick "I aired up my spare" every month, and Departure reminds you; no spare gets a plan for a flat.
- **Observed mileage:** one (?) for what the numbers do, "Log mileage" in its own menu (with a date), and the log as a table you can sort by any column and filter by mpg, mph, dates and city / highway / mixed.
- Advice: a recall still being rated shows a progress bar on its tile.
- Everywhere: every menu that opens has the same arrow on the right, and a small ↓ button shows when there's more below (↑ takes you back to the top).
- Bug fixes.

## 0.0.68 - 2026-10-09
- **Saved round trips open straight through.** A saved round trip kept being treated as changed at the Route step, which threw its routes away and stopped you there. Now its routes and leg picks stay, and you can jump from the Garage to Departure.
- **Tank size from Brave's AI answer, not a stray result.** The lookup waits for the AI answer instead of taking the first number on the page (a forum post about another generation). Without an AI answer, it uses the results about your car's year.
- Garage: the tank size box and its ↻ are one box, as wide and level as Vehicle type.
- Adjust: the marks on the buffer and detour sliders sit right over the knob, and the All roads line never passes your rule, even while you drag.
- Bug fixes.

## 0.0.67 - 2026-10-09
- **Switching cars no longer locks the buttons.** Recalls are rated only while Advice is on screen, a little at a time so taps get through, and the model's setup is saved instead of redone each launch. The route's fuel math for the new car waits until the Garage has redrawn.
- **Opening a saved trip shows it's loading.** "Opening your trip" with a moving bar sits where Next goes, and steps 2–7 are grayed out until it's open.
- **Step tabs show how far you can go.** A step is grayed out until everything before it is done. Once it's all done you can jump straight from the Garage to Departure (it used to stop at Adjustments while the stops were being found).
- Bug fixes.

## 0.0.66 - 2026-10-09
- **Recalls you can read.** Each recall is its own tile, most serious first: how serious it is, the part, and one line. Tap it for "What's wrong", "The risk", "The fix" and "When it began", each folded on its own.
- **A small AI model on your phone rates each recall** serious, moderate or minor, and says which kind of problem it reads most like. A loose axle hub that can cause a crash without warning comes out serious; a trunk latch, minor. The model (about 46 MB with its runtime) downloads once, the first time it's needed; recall text never leaves the phone.
- The tank size's ↻ is its own button next to the box.
- Bug fixes.

## 0.0.65 - 2026-10-09
- **Tank size looks itself up.** When a gas or hybrid car has no tank size, Gasket asks Brave Search's AI answer in the background and fills in the box, marked as Brave's answer so you know to check it. If that fails, the box has a ↻ to try again and a "Search Brave yourself" link that opens the page for you. Typing it in always works.
- Bug fixes.

## 0.0.64 - 2026-10-09
- **A VIN finds the car's mileage again.** The Garage redrew itself in the middle of matching a VIN to the EPA, which cleared the year and left the car without mileage. The match also uses the VIN's drive and engine, so a 2008 Charger with all-wheel drive and a 3.5-liter V6 gets the EPA's "Charger AWD" and that engine.

## 0.0.63 - 2026-10-09
- **Recall checks read NHTSA's answer.** The page shows the count and "Unrepaired Recalls" with no space between them ("0Unrepaired Recalls"), and the reader missed it.

## 0.0.62 - 2026-10-09
- **Fixed the recall check that never ran.** A check cut short by closing the app no longer holds the next one back for half an hour while Advisory says "Checking…".

## 0.0.61 - 2026-10-09
- **Faster recall checks:** the background check follows NHTSA's page when it reloads itself, so it answers in seconds instead of hanging until it gives up. A try that gets no answer stops after a minute.

## 0.0.60 - 2026-10-09
- **Saved round trips keep their routes.** A trip that starts from your location no longer drops its saved routes and looks them up again because you've moved a little since saving it.

## 0.0.59 - 2026-10-09
- **Recall checks work:** Gasket now reads NHTSA's "N Unrepaired Recalls Found" answer. It was waiting for older wording and never saw it.
- Bug fixes.

## 0.0.58 - 2026-10-09
- **The buffer and detour sliders snap** to their green, yellow and usual marks, with a tick each time the knob lands on a new one.
- **All roads keeps your rule.** Two small toggles under the slider, "No faster than 70 mph" and "As slow as the trucks", decide whether it follows your top speed and the truck limits.
- **Speed sliders stay smooth while you drag.** The heavier checks run when you let go.
- The background recall check logs exactly why NHTSA didn't answer.
- Bug fixes.

## 0.0.57 - 2026-10-09
- **Loading looks finished sooner.** Adjustments, Stops, Advisory and Tires show their tiles right away, with a loading bar inside each that says what it's waiting on.
- **Routes come by themselves** whenever the Route step has a link or both addresses, including a trip you come back to.
- **Haptics only where they help:** a light tick on each step of the fuel gauge and the buffer and detour sliders, and nowhere else.
- The background recall check starts reading NHTSA's page as soon as it's drawn, tries again after half an hour if it gets no answer, and logs what the page showed.
- Bug fixes.

## 0.0.56 - 2026-10-09
- Fewer popups: a missing field is shown by its outline alone, and results show in place. Popups are left for errors and for saving, backing up and restoring.

## 0.0.55 - 2026-10-09
- **Fixed:** opening Year / make / model on a car with a VIN kept filling itself in, clearing and filling in again, and wiped the tank size. It now shows your car once, and a car keeps its tank size unless you switch it to a different car.
- **Recalls check themselves.** With a VIN in the Garage, the check at NHTSA runs in the background soon after the app opens and again every week, so Advisory is ready when you get there. The "Check my car at NHTSA" button only shows up when the background check couldn't get an answer.
- **Routes come by themselves** once a link is pasted or shared, or both addresses are filled in. Get routes comes back only after you change avoid tolls / highways / ferries or round trip.
- **The leaving time can't be in the past.** A past time is set back to now.
- **The fuel gauge snaps to sixteenths** and its tabs are Gauge, Miles left, Percent. Each one's rounding advice is a Tip like the one in Adjustments, and the extra gallons and miles line under it is gone.
- **"Your tank's gas" sits next to Buffer**, with the other things about your tank.
- Every mark on the buffer and detour sliders shows what it saves or costs. A third row of labels makes room, and a mark with no room for its label isn't drawn.
- Adjustments' tip: cheaper stations farther off the route count, but only if they save more money than the extra miles cost.

## 0.0.54 - 2026-10-09
- **A fuel gauge in Parameters.** Say how much gas you have the way your dash shows it: drag the needle (it snaps to eighths, with a low-fuel light near E), or switch to a percentage or the miles left on your dash. It shows what that comes to in gallons and miles. Each way nudges toward a slightly low guess, since a stop planned a little early costs almost nothing. Electric cars get percent or miles.
- **Adding a car is one menu.** The VIN box comes first, outlined in green and marked Recommended, since it gets your exact version, open recalls and factory tire size. Year / make / model sits under it, and a VIN lookup fills it in.
- Removed the license plate option. No free source turns a plate into a VIN.
- The Tires card's summary line is styled like About this car's.
- The built-in example garage and all test data use generic places and example cars.

## 0.0.53 - 2026-10-08
- **Tires** have their own card in the Garage:
  - **Size:** your trim's factory size is looked up at Tire Rack (for example 195/65R15 for a 2020 Corolla Hybrid LE). If a trim came with several sizes you pick yours, and you can always type it from the sticker inside the driver's door.
  - **Type → brand → model:** chosen from the tires Tire Rack sells in that size. Picking one fills in its wear rating (treadwear, traction, temperature) and the maker's mileage warranty. "Other…" lets you type anything.
  - **Tread left:** measure it with the coin tests explained in the (?), or let Gasket estimate it from the miles on the tires, their expected life, and whether they're rotated regularly.
- **Advisory** gets a Tires card when there's something worth knowing: worn tread (a red dot when it's time to replace them), skipped rotations, or a low wet-traction grade.

## 0.0.52 - 2026-10-08
- **Your VIN is checked for open recalls by itself**, in the background like the price sites, when you add a VIN and then about once a week. If NHTSA doesn't answer, Advisory says so in one line and the "Check my car at NHTSA" button opens its page for you.
- **Range tile** next to City / Highway / Combined: how far a full tank or charge goes at highway mileage (yours if you've logged it). The math is in its (?). It replaces the "About … mi on a full tank" line.
- Less noise in the Garage: the best-cruising-speed card no longer repeats the car's name, and About this car drops its intro line.
- Plain words first, then the technical term in parentheses: "Hybrid automatic (eCVT)", "Front-wheel drive (FWD)", "No turbocharger (naturally aspirated)". The three camshaft layouts now sit together in the features list.

## 0.0.51 - 2026-10-08
- **About this car, reworked.** Powertrain, engine, air intake, transmission and drivetrain show as tiles, in plain words like "3.5-liter V6" or "Automatic, no fixed gears", with a (?) on each that explains it.
- **A ▾ only where your car could differ:** when the EPA lists more than one version of your model (for example, the 2012 Venza's V6 and four-cylinder versions, each with front- or all-wheel drive) and you haven't entered a VIN, the tiles that differ get a ▾ to pick yours, which loads that version's mileage and details. With a VIN there's nothing to pick. Cars you build yourself keep the menus.
- **Features checklist:** collapsed by default, alphabetical, with checkboxes and a (?) on every feature. What the VIN or the EPA confirms comes pre-checked and labeled, and unchecking one asks first. A car can have only one camshaft layout, so picking another swaps it, and asks first if the records say otherwise.
- The seeded Venza is linked to its EPA record.

## 0.0.50 - 2026-10-08
- **New Advisory step**, right after Garage: things worth knowing about your car before you drive. Its tab shows a red dot when something needs a look.
- **Safety recalls moved here from the Garage.** It lists every recall on record for your year, make and model. With a VIN, "Check my car at NHTSA" opens NHTSA's own recall page with your VIN filled in. Gasket reads its answer ("N unrepaired recalls") and remembers it, shows any open recalls with what they fix, and suggests checking again after three months. The page is always shown to you. Gasket never runs it hidden and never gets past its checks for you.
- **Worth turning off:** if your car has cylinder shut-off or engine stop at red lights, Advisory explains what each does, why it can wear the engine, and how to turn it off. Mark each one "I've turned it off" or "Keep it on". Hybrids aren't told to turn off engine stop.
- Departure now mentions open recalls from your VIN check, or recalls on record that haven't been checked yet.
- Removed the stolen-car (NICB) check; its site needs a CAPTCHA.

## 0.0.49 - 2026-10-08
- **Licenses & credits:** Settings → About lists the open-source code Gasket includes (Leaflet, the U.S. state outlines) with their full license texts, credits every data source, and shows Gasket's own license.
- **Google Maps credit:** a small "Google Maps" label wherever Google's stations, prices or routes appear: the station list, a station's details, the map's credit line and the trip planner. Demo data doesn't get it.
- `COMPLIANCE.md` lists the services' terms-of-use questions to settle before a public beta.

## 0.0.48 - 2026-10-08
The first Gasket build.
- **Renamed to Gasket.** The application ID is now `com.bensanzone.fuelmap` (was `com.ben.gasmap`), so Gasket installs as a separate app next to Fuel+ Map, and it's signed with a new key.
- **Moving from Fuel+ Map:** in Fuel+ 0.0.47 use Settings → Your data → Save full backup, then in Gasket use Restore full backup and pick the file from `Download/FuelPlus`. Everything comes over, including API keys, cars, trips, saved searches and this month's lookup counts (the higher count is kept). The restore, and the restart after it, use no Google lookups.
- New full backups are saved to `Downloads/Gasket` as `gasket-full-backup-….json`.
- Exports, logs and reports save to `Downloads/Gasket` with `gasket-…` file names. Data files exported by Fuel+ Map and trips it shared (`-----FUEL+ TRIP-----`) still import.
- The APK is now `Gasket.apk`. `build.sh` stops with a clear message if `KS_PASS` or the keystore is missing, and no longer creates a new signing key on its own.
- Version names follow `0.0.<versionCode>` (see `VERSIONING.md`).
- Fixed: the "Speed settings" panel on the cruising-speed card could snap shut when you changed a value right after opening it.

## 0.0.47 [Fuel+ Map] - 2026-10-08
- Still Fuel+ Map (`com.ben.gasmap`, old signing key) so it installs over 0.0.46: a migration build.
- Settings → Your data → Full backup: save and restore everything (settings including API keys, cars, trips, every saved search and price, bad CITGO list, debug log, this month's Google lookup counts). Restoring replaces everything; lookup counts keep the higher number so the monthly cap still holds. Uses no lookups.
- Versioning switched to `0.0.<versionCode>`.

## 0.0.46 [3.25] - 2026-10-08
- EV and hydrogen basics: ⚡ map panel (fetch every hydrogen station, shade areas out of a fuel-cell car's reach, find DC fast chargers); EV/H₂ trips use chargers or hydrogen stations from the DOE station finder; EV plans charge to 80% and count charging time.
- Garage rework: car chips with ✕, optional trim, units follow the car (gal / kWh / kg), cruising-speed card above fuel economy, new "About this car" tile.
- VIN lookup (NHTSA vPIC) with automatic EPA match; NHTSA recall card with NHTSA/NICB check buttons; plate lookup explained as unavailable.
- Confirmation before every delete (Settings → General → Ask before deleting).
- Saved trips open on Garage and remember route picks.

## 0.0.45 [3.24] - 2026-10-07
- Departure shows miles / driving time / fuel stops as tiles.
- Adjustments always starts fresh (speed-by-road submenu resets on open, new trip and close).

## 0.0.44 [3.23] - 2026-10-07
- Removed the route picker shown before "Get routes" and the "Cheapest…" slider blurbs.
- "Make X my usual buffer / max detour" links; "Adjust speed by road" submenu entry with Discard/Save adjustments.
- One map bubble per station stopped at more than once ("1, 3").

## 0.0.43 [3.22] - 2026-10-07
- New Adjustments step (Garage, Route, Parameters, Adjustments, Stops, Departure) holding the buffer, max-detour and speed sliders, with a green tip box.
- Short step labels on narrow screens.

## 0.0.42 [3.21] - 2026-10-07
- Max-detour slider; speed-by-road submenu with Discard / Save and continue.
- Drag the trip panel from the step tabs; Departure panel fits its content and re-centers the route.
- Better bubble spacing (24 angles, spacing cost, repair pass).

## 0.0.41 [3.20] - 2026-10-07
- Bubbles avoid only the visible top controls and re-place when the panel resizes; multi-pass placement.
- Speed by road holds the panel at 75%; bigger drag handles.
- Troubleshooting report and log shared as a file (native saveAndShare), fixing the hang.
- Logos from the brand's home-page icon link as a further fallback.

## 0.0.40 [3.19] - 2026-10-07
- Price bubbles with diagonal leader lines at any angle; lines never cross; bubbles never on the route.
- Logo fallbacks (DuckDuckGo, site icons, retry each start); draggable main list.

## 0.0.39 [3.18] - 2026-10-07
- Main map: canvas station dots and placed price bubbles (labels.js); brand logos via native fetchIcon; stations' own names.
- "Hide stations with no price" (trips still use them at an estimate where nothing priced is in reach).
- Numbered trip lists; loaders after 0.75 s; faster route switching and reopening; reuse of a saved trip for a similar link.

## 0.0.38 [3.17] - 2026-10-07
- Stop-tile button layout fix; diesel own-risk checkbox only on diesel.
- Settings: Clear cache, Delete bad CITGO list (Undo), Erase all data (two taps).

## 0.0.37 [3.16] - 2026-10-07
- Bad CITGO list (Undo, settings page, map pins); Walmart+ not counted on CITGO diesel unless you take the risk.
- Export / import of your data (adds only); tappable trip price bubbles.

## 0.0.36 [3.15] - 2026-10-07
- Checks which Exxon/Mobil stations take Walmart+ via ExxonMobil's station finder; CITGO discount marked unconfirmed.

## 0.0.35 [3.14] - 2026-10-06
- No automatic price search on app open (new setting, off by default); refresh-spinner style fix.

## 0.0.34 [3.13] - 2026-10-06
- Explicit "Get routes" / "Refresh routes"; later steps dimmed until routes load.
- Chosen stops shown with price bubbles on the big map; numbered gas tiles per place; forward-only speed-limit progress.

## 0.0.33 [3.12] - 2026-10-06
- Five steps (new Parameters step); settings re-plan on entering Stops.
- Garage split into three tiles; numbered place lists; speed-by-road road highlight band; single "Open in Google Maps" button with per-leg links above 9 stops.

## 0.0.32 [3.11] - 2026-10-06
- Layout fixes for long names and large text (no sideways scrolling).

## 0.0.31 [3.10] - 2026-10-06
- Faster step switching (steps kept built); Android sideways-scroll fixes; overflow tests.

## 0.0.30 [3.9] - 2026-10-06
- Trip planner becomes a 4-step panel (Garage, Route, Stops, Departure) with Back/Next checks.
- Trip button picker (new / continue / recent trips); monthly Google lookup counter in the top bar.

## 0.0.29 [3.8] - 2026-10-06
- "Gas to leave with" read straight from the plan; collapsible speed-by-road with pinned chart and filters.

## 0.0.28 [3.7] - 2026-10-06
- Floating (?) popovers; Maps link / Addresses toggle; "Leaving" date/time; collapsible stop cards; route framing button; fewer speed-limit lookups.

## 0.0.27 [3.6] - 2026-10-06
- Stops planned at your cruising speeds; buffer and speed sliders limit each other; road filters and sorting.

## 0.0.26 [3.5] - 2026-10-06
- Truck speed limits from state law; linked buffer and speed sliders; required-field markers.

## 0.0.25 [3.4] - 2026-10-06
- "Round trip" switch adds a real return leg; redesigned buffer markers.

## 0.0.24 [3.3] - 2026-10-06
- Trips with stops in between routed one leg at a time with a route pick per leg; round trips count stations both ways and skip re-searching the way back; one Maps link per leg.

## 0.0.23 [3.2] - 2026-10-06
- Club CITGO day bonuses applied automatically; "Gas to leave with"; trip history (25 trips, reopened with no lookups).

## 0.0.22 [3.1] - 2026-10-05
- Explanations moved behind (?) buttons; station dots shrink as you zoom out.

## 0.0.21 [3.0] - 2026-10-05
- Default "+N over the limit, capped" speed rule; prices to the cent option; touch-safe sliders.

## 0.0.20 [2.9] - 2026-10-05
- Route options on a small map; one speed slider per posted-limit section.

## 0.0.19 [2.8] - 2026-10-05
- Performance for very long routes (spatial grid, lite plans, canvas dots).

## 0.0.18 [2.7] - 2026-10-05
- Speed sliders per major road (from route instructions) plus an "All roads" slider.

## 0.0.17 [2.6] - 2026-10-05
- Parallel lookups; native key/value store for saved answers; exact rebuild of Google Maps' route options.

## 0.0.16 [2.5] - 2026-10-05
- Fixes to route-option matching (thousands separators, longer waits, looser same-route test).

## 0.0.15 [2.4] - 2026-10-05
- Reproduces every route option Google Maps shows; pinned trip-speed chart and total.

## 0.0.14 [2.3] - 2026-10-05
- Per-leg cruising-speed sliders using posted limits (FHWA HPMS, state maximums as fallback).

## 0.0.13 [2.2] - 2026-10-05
- Garage with several cars, fill-up log and the best-cruising-speed card.

## 0.0.12 [2.1] - 2026-10-05
- Buffer slider with background re-planning; optional check of Google's other routes.

## 0.0.11 [2.0] - 2026-10-05
- Oldest archived build: price map (Walmart, Murphy USA, Sam's Club, Exxon, Mobil, CITGO) with Walmart+/Club CITGO discounts, and a trip fuel-stop planner from a Google Maps link.

## 0.0.1 – 0.0.10
- Built between 2026-10-03 and 2026-10-05; no source or notes survive. Old version names unknown.
