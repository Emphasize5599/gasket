# Gasket: Fuel Finder & Travel Safety

**The cheapest fill-up on your route, and a car that's ready for the drive.**

Gasket is a personal Android app built around the Walmart+ fuel discount. It maps the stations where the discount works (Walmart, Murphy USA, Sam's Club, Exxon, Mobil and CITGO), shows what you'll actually pay per gallon once every discount is taken off, and plans the cheapest fuel stops for a trip you've laid out in Google Maps.

Before you leave, it checks the car too: open safety recalls on your VIN, tire tread and rotation, and engine features worth turning off.

![Status: alpha](https://img.shields.io/badge/status-alpha-orange)
![Platform: Android 12+](https://img.shields.io/badge/platform-Android%2012%2B-3DDC84)
![No Play services](https://img.shields.io/badge/Google%20Play%20services-not%20needed-blue)
![License: Source First 1.1](https://img.shields.io/badge/license-Source%20First%201.1-lightgrey)

<p>
  <img src="docs/screenshots/map.png" width="200" alt="Map of nearby stations, each with its price after discounts">
  <img src="docs/screenshots/station.png" width="200" alt="A station's posted price, the Walmart+ discount and the price you pay">
  <img src="docs/screenshots/garage.png" width="200" alt="Garage: the car's EPA mileage, range and best cruising speed">
  <img src="docs/screenshots/stops.png" width="200" alt="Trip plan: two fuel stops chosen from 11 stations along the route">
</p>

<sub>Screenshots use demo prices and example cars.</sub>

## No Google key needed

A Google API key is recommended, not required: without one, website searches discover nearby and along-route stations, and website route points support approximate trip planning. These paths are slower and less consistent than the API. With a key, API discovery/routing remain available; saved-price refresh has its own no-API action. This started as the separate **Gasket Keyless Test** app and became Gasket itself in 0.0.218; see [its history and licensing notes](KEYLESS_EXPERIMENT.md).

Signed-in prices, including diesel, can be read on a home server instead of the phone. Install **Gasket Companion** on Umbrel from `https://amidst.sanzone.net/umbrel.git`, sign in to the Gmail you choose in that app's browser, and paste its address and token into Settings → Connections. Setup, the certificate, and what stays on the Umbrel are in [docs/COMPANION.md](docs/COMPANION.md).

**Moving from Gasket Keyless Test:** in the test app, Settings → Data & privacy → Save full backup; install Gasket 0.0.218 or later, then restore that file. Your cars, trips, prices and settings come across. The offline charger inventory and the optional local AI model aren't in backups: download them again in Gasket. If your Google key is restricted to Android apps, it already allows `com.bensanzone.fuelmap`; the test app's package can be removed from it.

In 0.0.105, saved trips have **Refresh saved prices — no API calls** in Stops. This updates matched regular prices at the existing stations while keeping discovery and geometry intact. New station discovery remains API-based. Routes has its own monthly safety cap, default 9,500; the Places cap remains 900.

## Offline EV charger data

Settings → Connections & usage → Other optional keys contains expandable personal-key instructions for DOE and Open Charge Map. **Download U.S. + Canada chargers** saves the DOE inventory in app storage, not cache or the APK; use Wi-Fi. Failed/cancelled downloads retain the previous complete inventory. Local discovery uses an indexed database; route-only online updates can be disabled independently. Update the inventory periodically for newly opened/closed sites. Downloadable inventory is not personal backup data and can be downloaded again after restoring on another phone.

DOE is enabled by default. Optional Open Charge Map adds route coverage using a personal key, cached queries, and paginated open-data results; it is not a nationwide OCM snapshot download. Neither source guarantees live prices or stall availability. The planner uses only unambiguous USD per-kWh rates or explicit free charging; complex/missing tariffs use the user's labeled estimate. Canadian dollar prices are not silently treated as U.S. dollars.

Demo DOE limits: 30/hour and 50/day per public IP; personal keys normally allow 1,000/hour. The app persists this phone's request attempts, provider-reported remaining allowance when supplied, and conservative cooldowns. Other devices/services may also consume quota; this is not an authoritative account-wide meter.

## Download

Open [GitHub Releases](https://github.com/Emphasize5599/gasket/releases) and choose `Gasket-0.0.<version>.apk` under Assets. This is the installable signed APK, not a ZIP. Source code archives and Actions artifacts are separate downloads.

## What it does

### The map
- Only the stations where your discounts apply, each labeled with **the price you pay**, not the posted one.
- A breakdown for every station: the posted price, each discount (Walmart+ 10¢, Sam's member pricing, Club CITGO tiers that stack at CITGO), and how to claim them at the pump.
- Prices come from Google Places and straight from walmart.com and murphyusa.com. If no source has a price, the station shows up without one; Gasket never asks users to report prices.

### The trip planner
Paste or share a Google Maps directions link and Gasket works through seven steps:

1. **Garage**: your cars, with EPA mileage, range, the best cruising speed for the car, and the mileage you actually get.
2. **Advisory**: open safety recalls for your VIN (checked at NHTSA), each rated serious, moderate or minor by a small AI model that runs on the phone; engine features worth turning off; and tire wear.
3. **Route**: the stops and route options from your link.
4. **Parameters**: how much gas you have now, how much you want when you arrive, and how fast you'll drive.
5. **Adjustments**: how far you'll leave the route for gas and how much buffer to keep in the tank.
6. **Stops**: the cheapest set of stops and how many gallons to buy at each, weighing price against detour and time.
7. **Departure**: a summary, and the whole trip sent back to Google Maps with the stops added.

It handles round trips and multi-stop trips, speed limits along the way (from FHWA highway data), electric cars (chargers from the DOE station database) and hydrogen cars.

### The Garage
- Add a car by year, make and model, or by VIN (decoded by NHTSA).
- Mileage and versions of a model come from the EPA's fueleconomy.gov. When the EPA lists several versions, Gasket asks which one is yours unless the VIN settles it.
- **About this car** explains the engine, transmission, drivetrain and features in plain words, with the technical term in parentheses.
- **Tires**: the factory size and the tires sold in it come from Tire Rack. Tread left is measured or estimated from miles, the tire's expected life and rotations.

## Design choices

- **No tracking.** Gasket has no analytics, telemetry, ads or account. Settings, cars and trips stay on the phone.
- **Your keys stay yours.** You bring your own Google Maps Platform key. It's kept on the device, scrubbed from logs, and left out of every export.
- **No Google Play services.** Gasket is built for Pixels running GrapheneOS and uses only standard Android APIs.
- **Light on Google.** Lookups are cached, and a monthly cap (900 by default) is shown on screen. Nothing searches by itself when the app opens.
- **Bot checks stay with you.** When a site wants an "are you human?" check, Gasket opens it so you can complete it yourself. A background read that hits a check just stops; Gasket never tries to get past one.
- **Plain words.** Explanations come first; acronyms appear only in parentheses after them.

## APK choices and Obtainium

Releases publish standalone APKs, not base/config split-install files. From 0.0.582 there are two builds, like Amidst's:

- **Google** (`Gasket-<version>-arm64-v8a.apk`, `Gasket-<version>-universal.apk`): the main map is Google's own map (Maps SDK for Android) under the app. It needs Google Play services; without them it falls back to OpenStreetMap by itself.
- **Libre** (`Gasket-<version>-arm64-v8a-libre.apk`, `Gasket-<version>-universal-libre.apk`; 0.0.582 named them `-libre-arm64-v8a` / `-libre-universal`): OpenStreetMap only, no Google Play services code.

Each comes in two sizes:

1. **`arm64-v8a`**: the smaller download for ARM64 phones, including Pixel 8 and later. Uses the same ARM64 engine as the universal APK, not a separate Tensor-only or Armv9-optimized runtime.
2. **`universal`**: includes both bundled native ABIs, ARM64 and x86-64. This does not add 32-bit CPU support or lower the minimum Android version.

All four have the same package, version code and signing identity. Switching between them (Google and Libre too) does not require uninstalling or deleting app data. `Gasket.apk` is retained as a local universal-build alias only, not a third duplicate release download.

For Obtainium, enable **Attempt to filter APKs by CPU architecture if possible**. Filenames deliberately contain the canonical `arm64-v8a` token only on that APK; the universal filename does not contain it. [Upstream's filename filter](https://github.com/ImranR98/Obtainium/blob/af286fa8d31d7406d6db167e2314d376d74f7696/lib/services/apk_filter_service.dart) selects the matching ARM64 asset when available. This cannot override a user's own filters or guarantee the behavior of every Obtainium version. Without a matching ABI token, that algorithm can leave multiple choices rather than automatically choosing universal.

The Google build is the default: it keeps the plain file names, and the Libre names sort before them (GitHub lists a release's files by name), so Obtainium's default for a new entry, the last APK left after its filters, is a Google one (as with Amidst). An existing Obtainium entry keeps its own saved choice or filter. To force the Google ARM64 APK, set **Filter APKs by Regular Expression** to:

```text
^Gasket-\d+\.\d+\.\d+-arm64-v8a\.apk$
```

To always install the Libre build instead:

```text
^Gasket-\d+\.\d+\.\d+-arm64-v8a-libre\.apk$
```

To force universal instead, replace `arm64-v8a` with `universal`. Keep prereleases enabled: Gasket is in alpha and every release is marked pre-release. If you tracked the old keyless-test releases, point Obtainium at the regular releases instead (remove any `keyless-test` release filter). See [Obtainium's source/filter documentation](https://wiki.obtainium.imranr.dev/sources/).

## How it's built

```
Android app (Java shell + optional LiteRT-LM runtime)
├─ WebView ──── the whole UI: plain HTML / CSS / JS, no framework, no bundler
│               Leaflet + OpenStreetMap tiles for maps
├─ Native ───── a small JavaScript bridge: location, storage, sharing, backups
└─ Hidden site windows ── read walmart.com, murphyusa.com, Google Maps links,
                          NHTSA and Tire Rack pages through injected scripts
```

- `src/com/bensanzone/fuelmap/MainActivity.java`: hosts the WebView and the `Native` bridge. Separate Java classes own optional local generation and verified model downloads.
- `assets/web/`: the UI. `trip.js` (route math and stop planning) is pure logic that also runs in Node. `app.js` has a desktop stand-in for `Native`, so the whole UI runs in Chrome.
- `assets/*_worker.js`: the scripts injected into the hidden site windows.
- `build.sh`: uses checksum-pinned Gradle 8.13 / AGP 8.13.2 to package native dependencies, then signs `Gasket.apk` with the existing key. The original manifest remains the package/version source.

## Building and testing

You need JDK 21 (required by LiteRT-LM's class files), an Android SDK with platform/build-tools 35 (`ANDROID_HOME`, or `ANDROID_SDK_ROOT`; legacy fallback `/usr/lib/android-sdk`), Node.js, and Playwright with Chrome or Chromium. Python/Playwright is needed for the older Python checks. The signed-APK workflow provisions and caches the SDK and native build dependencies. Optional Gemma weights are downloaded only by explicit user consent in Settings, never during builds/tests; see [the AI integration notes](docs/AI_MODEL_PLAN.md).

```sh
# a signed APK (your own keystore; see SIGNING.md)
KEYSTORE=/path/to/your.jks KS_PASS=… ./build.sh

# every test: Node unit tests plus Playwright UI tests at two phone sizes, in parallel (about 2 minutes)
tests/run_all.sh /tmp/shots

# only some of them, without screenshots
NO_SCREENSHOTS=1 tests/run_all.sh /tmp/shots trip_ui garage
```

The UI tests check every step at 320–448 px wide and at 130% text size for sideways scrolling. To try the UI without a phone, open `assets/web/index.html` in Chrome and turn on demo data in Settings.

## Status

Gasket is in **alpha** and built for its author's own use. Signed APKs are available on GitHub Releases. App-store/public-beta distribution remains a later milestone; open features, fixes, device checks and service decisions are tracked together in [`TODO.md`](TODO.md).

Gasket was called **Fuel+ Map** until version 0.0.47. It still restores Fuel+ backups and imports Fuel+ exports and shared trips.

## Documentation

| File | What's in it |
|---|---|
| [`TODO.md`](TODO.md) | The single categorized backlog: features, fixes, tests, performance and release decisions |
| [`RETIRED_WORK.md`](RETIRED_WORK.md) | Retired, irrelevant and conditional/out-of-scope ideas; not active work |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed in every version |
| [`VERSIONING.md`](VERSIONING.md) | Version numbers and how releases are made |
| [`SIGNING.md`](SIGNING.md) | How the release key is made, stored and used |
| [`COMPLIANCE.md`](COMPLIANCE.md) | Service/image-rights inventory and prior review notes; open actions live in TODO.md |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Bundled libraries and data sources, with their licenses |

## License

Gasket is licensed under the [Source First License 1.1](LICENSE.md): you may read, run and change it for non-commercial use. © Benjamin Sanzone.

Third-party code keeps its own license: Leaflet (BSD-2-Clause) and the U.S. state outlines from us-atlas (ISC). Data comes from OpenStreetMap contributors (ODbL), Google Maps, the EPA (fueleconomy.gov), NHTSA, FHWA, the DOE Alternative Fuels Data Center and Tire Rack. The full credits are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and in the app under Settings → About.

Gasket isn't affiliated with Walmart, Murphy USA, Sam's Club, ExxonMobil, CITGO, Google or Tire Rack.
