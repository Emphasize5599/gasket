# Third-party notices

Gasket is licensed under the Source First License 1.1 (see `LICENSE.md`). That license covers Gasket's own code only. The third-party parts below keep their own licenses.

## Experimental OpenStreetMap station data

The keyless test branch queries fuel-station locations from OpenStreetMap via Overpass. Data © OpenStreetMap contributors, available under the Open Database License (ODbL): https://www.openstreetmap.org/copyright . Station attribution is shown in the experimental map's station details and results. No Overpass server software is bundled.

Vela (https://github.com/PimpinPumpkin/Vela), GPL-3.0, was researched for feasibility. No Vela code, libraries, calibration files or request templates are incorporated; see KEYLESS_EXPERIMENT.md for the independent implementation and direct-reuse licensing gate.

## Charger inventories

DOE Alternative Fuels Data Center (AFDC), served by the NLR Developer Network: https://afdc.energy.gov/stations/ . Optional downloads retain a local inventory of public operating U.S./Canadian chargers, including source dates and published pricing descriptions. Data is downloaded directly by the user, not bundled or redistributed as a Gasket-hosted snapshot. Inventory and pricing are not a guarantee of current availability or tariffs.

Open Charge Map: https://openchargemap.org/ . Optional route queries request `opendata=true`; records retain the original data-provider attribution, applicable license, and OCM record link. OCM-contributor data is licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/); imported records can carry other licenses, shown with the record. Gasket does not copy OCM application code or treat its fair-use API as unlimited. See https://openchargemap.org/develop and https://github.com/openchargemap/ocm-export for source-specific terms and export guidance.

## Recreation.gov campgrounds (RIDB)

Recreation Information Database (RIDB), Recreation.gov / U.S. federal land-management agencies: https://ridb.recreation.gov/ . The optional campground download in Settings → Trip defaults reads only the facilities file of RIDB's public full export directly from Recreation.gov to the phone; it is not bundled or redistributed by Gasket. Starting the download accepts the RIDB data access agreement (https://ridb.recreation.gov/download). Fees, stay limits and reservation details are shown as the agency's own text and can be out of date.

## EPA road-load (coast-down) coefficients for battery EVs

Gasket bundles `assets/web/evroadload-data.js`, built by `tools/gen-ev-roadload.py` from the U.S. EPA Test Car List workbooks for model years 2017–2026 (https://www.epa.gov/compliance-and-fuel-economy-data/data-cars-used-testing-fuel-economy) matched by name to the fueleconomy.gov vehicle list (https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip). For each EPA-listed battery EV it keeps the target coast-down coefficients A, B and C (or none when no test vehicle matched). Both are works of the U.S. government and in the public domain. The coefficients set each car's energy-versus-speed curve; the battery-power conversion and its constants are Gasket's estimates (docs/EV_MILEAGE_CURVES.md).

## Open EV Data (EV charging curves)

Gasket bundles DC charging curves (state of charge → kW) for 346 vehicles from Open EV Data (https://github.com/KilowattApp/open-ev-data), file `data/ev-data.json` dated 2025-04-12 (SHA-256 c1b6e45bad920b5c99c38b2e2eee0bad079e9080b3f2506f291895e2a1399b66), reduced by `tools/gen-ev-curves.js` into `assets/web/evcurves-data.js` (the dataset's default template curves and rows whose peak equals the battery size were left out). The car editor names the dataset whenever it supplies a car's curve. Curves are estimates; real charging also depends on battery temperature, the charger and the car's software.

```
MIT License with Attribution Requirement

Copyright (c) 2024 Tijs Teulings

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

1. The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

2. Attribution Requirement: Any use of the Software in a product, application, 
website, or other public-facing implementation must include clear and visible 
attribution to "Open EV Data (https://github.com/KilowattApp/open-ev-data)" 
in one of the following locations:
   - About page or section
   - Documentation
   - README file
   - Other appropriate location where credits are typically displayed

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Leaflet 1.9.4

Bundled as `assets/web/lib/leaflet.js` and `assets/web/lib/leaflet.css`. https://leafletjs.com

```
BSD 2-Clause License

Copyright (c) 2010-2023, Volodymyr Agafonkin
Copyright (c) 2010-2011, CloudMade
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## ZXing for JavaScript 0.23.0 (the VIN barcode scanner)

Bundled as `assets/web/lib/zxing.min.js` (the package's own UMD build, unmodified), loaded only when you scan a VIN. https://github.com/zxing-js/library . Copyright the ZXing authors and the ZXing for JavaScript contributors, under the Apache License 2.0:

```
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

========================================================================
jai-imageio
========================================================================

Copyright (c) 2005 Sun Microsystems, Inc.
Copyright © 2010-2014 University of Manchester
Copyright © 2010-2015 Stian Soiland-Reyes
Copyright © 2015 Peter Hull
All Rights Reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistribution of source code must retain the above copyright
  notice, this list of conditions and the following disclaimer.

- Redistribution in binary form must reproduce the above copyright
  notice, this list of conditions and the following disclaimer in
  the documentation and/or other materials provided with the
  distribution.

Neither the name of Sun Microsystems, Inc. or the names of
contributors may be used to endorse or promote products derived
from this software without specific prior written permission.

This software is provided "AS IS," without a warranty of any
kind. ALL EXPRESS OR IMPLIED CONDITIONS, REPRESENTATIONS AND
WARRANTIES, INCLUDING ANY IMPLIED WARRANTY OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE OR NON-INFRINGEMENT, ARE HEREBY
EXCLUDED. SUN MIDROSYSTEMS, INC. ("SUN") AND ITS LICENSORS SHALL
NOT BE LIABLE FOR ANY DAMAGES SUFFERED BY LICENSEE AS A RESULT OF
USING, MODIFYING OR DISTRIBUTING THIS SOFTWARE OR ITS
DERIVATIVES. IN NO EVENT WILL SUN OR ITS LICENSORS BE LIABLE FOR
ANY LOST REVENUE, PROFIT OR DATA, OR FOR DIRECT, INDIRECT, SPECIAL,
CONSEQUENTIAL, INCIDENTAL OR PUNITIVE DAMAGES, HOWEVER CAUSED AND
REGARDLESS OF THE THEORY OF LIABILITY, ARISING OUT OF THE USE OF OR
INABILITY TO USE THIS SOFTWARE, EVEN IF SUN HAS BEEN ADVISED OF THE
POSSIBILITY OF SUCH DAMAGES.

You acknowledge that this software is not designed or intended for
use in the design, construction, operation or maintenance of any
nuclear facility.
```

Its build includes ts-custom-error 3.3.1 (MIT):

```
The MIT License

Copyright (c) 2019 Adrien Gibrat https://github.com/adriengibrat

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

The camera picture is read on the phone and is never saved or sent anywhere.

## us-atlas (U.S. state and county outlines)

`assets/web/states.js` and `assets/web/counties.js` hold U.S. state and county outlines derived from us-atlas (https://github.com/topojson/us-atlas), which is built from the U.S. Census Bureau's cartographic boundary files. The Census Bureau data is a U.S. government work in the public domain. us-atlas is distributed under this license:

```
Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## The recall-rating model (downloaded on first use, not bundled)

Advisory rates how serious a recall is on the phone. The first time it's needed, the app downloads these and keeps them on the phone (about 46 MB):

- **Transformers.js 3.7.1** (Hugging Face), from cdn.jsdelivr.net. Apache License 2.0. https://github.com/huggingface/transformers.js
- **ONNX Runtime Web** (Microsoft), the runtime Transformers.js ships with. MIT License. https://github.com/microsoft/onnxruntime
- **all-MiniLM-L6-v2** (sentence-transformers; the quantized ONNX copy by Xenova), from huggingface.co. Apache License 2.0. https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2

The recall text is rated on the phone; it isn't sent anywhere.

## Optional on-device explanations

Gemma 4 E4B instruction-tuned, Google, is downloaded only with consent; it is not bundled in the APK. Apache License 2.0. Model: https://huggingface.co/google/gemma-4-E4B-it . LiteRT conversion: https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm . Downloaded weights stay on the device and are excluded from backups.

LiteRT-LM Android 0.18.0 (Google AI Edge, Apache License 2.0) is bundled unmodified for native inference: https://github.com/google-ai-edge/LiteRT-LM . Java dependencies include Gson 2.14.0 (Google), Kotlin 2.4.0 and Kotlin coroutines 1.11.0 (JetBrains), under Apache License 2.0. The build verifies the official AAR checksum and preserves the resolved dependency license files and LiteRT-LM's complete native THIRD_PARTY_NOTICE.txt, including its differently licensed components. These are available using **Full AI runtime license notices** in Licenses & credits. The runtime's Apache license also accompanies these notices.

## Propulsion research data and estimates

The optional one-car Model 3 SR+ CATL LFP profile and `research/charge-fill-v3/baseline_v2/derived` contain modified/cleaned/fitted data from Rosenberger et al., Technical University of Munich, driving/charging and dyno datasets: https://doi.org/10.14459/2024mp1735494 and https://doi.org/10.14459/2024mp1735471 . Creative Commons Attribution 4.0: https://creativecommons.org/licenses/by/4.0/ . Imported through the owner's v3 research bundle; Gasket adds numerical corrections and a JavaScript implementation. No endorsement is implied. The raw data and full fitting environment are not bundled. See `docs/PROPULSION_MODELS.md` for assumptions, extrapolations and validation limits.

The generic charging-taper and AC/DC conversion estimates draw on the DESL EPFL Level-3 EV charging dataset: https://github.com/DESL-EPFL/Level-3-EV-charging-dataset . They are not measured per-vehicle curves. Its MIT notice follows:

MIT License

Copyright (c) 2025 Distributed Electrical Systems Laboratory (DESL), École Polytechnique Fédérale De Lausanne (EPFL)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Runtime map data and online services

### Google Maps (Google build only)

The Google build (`Gasket-<version>-arm64-v8a.apk` / `-universal.apk`, 0.0.582) draws its main map with Google's Maps SDK for Android (`com.google.android.gms:play-services-maps`), distributed by Google under the Android Software Development Kit License and used under the Google Maps Platform Terms of Service: https://cloud.google.com/maps-platform/terms . Map data and imagery © Google and its data providers, shown with the Google logo on the map. The Libre build contains none of it and uses OpenStreetMap tiles instead.

### Traffic-energy research references

Experimental traffic and cabin-energy parameters are derived estimates, not copied provider software or bundled raw test archives. Argonne National Laboratory, Downloadable Dynamometer Database (D3), Advanced Mobility Technology Laboratory, U.S. Department of Energy: https://www.anl.gov/taps/downloadable-dynamometer-database . Additional published study references and measured-versus-assumed limitations are retained in docs/TRAFFIC_ENERGY_HANDOFF.md and docs/TRAFFIC_ENERGY_EVIDENCE.md. Google traffic-category assumptions are not Google-published numerical speeds.

None of this data is bundled in the repository. The app fetches it while it runs, and each source's own terms apply.

- **OpenStreetMap:** map tiles and place names (Nominatim). © OpenStreetMap contributors. The data is available under the Open Database License: https://www.openstreetmap.org/copyright
- **Google Maps:** station names, places and prices (Places API), and driving routes (Routes API). Google Maps Platform Terms of Service: https://cloud.google.com/maps-platform/terms. The app shows a "Google Maps" credit wherever this content appears.
- **U.S. Environmental Protection Agency:** fuel economy data from fueleconomy.gov. When fueleconomy.gov is down, Gasket reads the EPA's own vehicles.csv download as saved by the Internet Archive's Wayback Machine (web.archive.org). `assets/web/phevlist-data.js` (which vehicles are plug-in hybrids) is built from the same download by `tools/gen-phev-list.js`.
- **National Highway Traffic Safety Administration:** vehicle make/model catalog and VIN decoding (vPIC), and safety recalls. The commercial vehicle lists in the app (`assets/web/commercial-data.js`) are made from its standalone vPIC database and its recall files by `tools/gen-commercial-vehicles.js`. Catalog identity is not a fuel-economy rating or tire-fitment certification.
- **Federal Highway Administration:** posted speed limits (Highway Performance Monitoring System, via geo.dot.gov).
- **U.S. Department of Energy:** electric-charging and hydrogen station locations from the Alternative Fuels Data Center, via the National Renewable Energy Laboratory's developer network.
- **Brave Search:** a car's fuel tank size and which kind of spare tire it has, read from Brave Search's AI answer when the Garage has none (marked as such; check your owner's manual).
- **Tire Rack:** a car's factory tire size, and the tires sold in that size (type, wear rating, mileage warranty), read from tirerack.com when you open Tires in the Garage.
- **Discount Tire (Treadwell Research Park):** the wet stopping distances in Tires' "Why tread matters" picture (158 ft on new tires, 226 and 301 ft on worn ones), from its published new-vs-worn test results and credited under the picture. The picture itself is the app's own drawing.
- **Toll prices:** with your own HERE key (Settings), HERE Technologies' Routing API v8 prices toll roads on route options Route compares (router.hereapi.com; © HERE, credited where the prices show). Only the route's points and your trailer's axle count are sent.
- **Car pictures:** NHTSA's photo of each model (EVOX Images, the pictures nhtsa.gov's vehicle pages show) from api.nhtsa.gov, credited under it; when NHTSA has none, a photo from Wikimedia Commons, credited under it with its photographer and license (mostly Creative Commons; the link opens the file's page). With your own Fuel API key, your trim in a factory color from Fuel API (fuelapi.com, © EVOX Images), shown as delivered and credited under it. Doodles are the app's own drawings.
- **Open-Meteo (open-meteo.com):** the weather forecast along a trip's route past the National Weather Service's own (NOAA's National Blend of Models, else its default models) and the air-quality forecast (from the Copernicus Atmosphere Monitoring Service). Weather data by Open-Meteo.com, available under Creative Commons Attribution 4.0 (CC BY 4.0): https://open-meteo.com/en/license . Air quality: contains modified Copernicus Atmosphere Monitoring Service information 2026. Credited under the "Weather & air along the way" card. It also gives the wind for the fuel use of a towing trip. Open-Meteo also resolves exact rest-site/destination coordinates to IANA timezones in batched requests; zones are saved for local arrival displays. Rest-site hours come from the separately attributed inventory sources, not Open-Meteo.
- **Terrain Tiles (AWS Open Data, https://registry.opendata.aws/terrain-tiles/):** heights along a towing trip's route, for its fuel use, read from s3.amazonaws.com. Only tile numbers are sent. Mapzen; United States 3DEP and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
- **National Weather Service (api.weather.gov):** the hourly forecast along a trip's route (about 6½ days ahead) and active watches, warnings and advisories. U.S. government work, public domain.
- **Weather Underground / The Weather Company (api.weather.com) and AccuWeather (accuweather.com):** hourly forecasts, pollen, weather alerts and a current air-quality reading for rest-stop stays, read at run time through the sites' own app/website endpoints (not an official API agreement; see COMPLIANCE.md #18). Credited in each stay's Sources & freshness. Data © The Weather Company and AccuWeather.
- **Station operators' own websites:** prices and station details from walmart.com and murphyusa.com, and the ExxonMobil station finder.
- **FLO public charging map:** station-specific tariff and connector facts read at runtime from the public FLO Network map service (`emobility.flo.ca`). FLO and station-host content remains theirs; no map code, tiles, credentials or bulk dataset is bundled. See `docs/EV_PRICE_SOURCES.md` for limitations.
- **Brand logos:** fetched from each brand's own website or icon services at run time. The logos are trademarks of their owners.

### Rest-place media and interpreted scenes

Rest-place enrichment queries nearby OpenStreetMap features and Wikimedia Commons with the opened site's coordinates. Nearby facilities are labeled separately from confirmed site facts. © OpenStreetMap contributors, https://www.openstreetmap.org/copyright (ODbL). Interpreted vector artwork is Gasket-authored decoration, not satellite imagery or an access map. No generative AI is required.

Commons images are accepted only with nearby geolocation, relevant subject and supported reusable license metadata (CC BY, CC BY-SA, CC0 or public domain). Each displayed photo links its file page and gives the supplied author/license/date when available; image cropping is disclosed. Images are not bundled in the APK. Source metadata is stored in the restplaces app-storage namespace and full backups. Official DOT/tourism photo pages were researched, but photographs with unresolved individual reuse rights are not automatically embedded.

### Rest-stop place links

Visible rest results also check nearby Google Street View panorama metadata and request one Google satellite tile at neighborhood zoom 17. © Google Maps and its imagery providers. Previews are credited and open the original Google Maps satellite view; a marker identifies the inventory location, not a verified entrance. Panorama links use the confirmed nearby panorama ID. Positive coverage metadata is reused for 48 hours and completed absence for one day; failures remain unknown and can be retried. At most 96 transient satellite thumbnails are held in memory, shared by map tile, and are not written to backups or durable place records. Only visible results (with a short scroll margin) request views. Lightweight network readers follow the 1–50 rest-reader selection, with starts paced and restriction responses pausing queued work. No imagery, credentials or third-party library is bundled.

The per-leg rest directory checks visible rest-site names and coordinates against the Google Maps website using a separate, single text-only reader. Matching requires a nearby, relevant, direction-compatible place; an uncompleted or blocked lookup is not treated as proof of absence. Matched pages open externally. Inventory and Maps sources appear beneath the place name. No Google reviews or photographs are copied into this directory. Ordinary matches are stored for30days, unmatched completed searches for1day; user-entered links/details remain in app storage and backups. Google Maps site verification stays in its own WebView and pauses queued rest lookups. Editing fallback facts uses nearby OpenStreetMap information for the user to review, without fetching unused photo galleries.

## Offline timezone lookup

`assets/web/vendor/tz-lookup.js` is the unmodified browser distribution of `@photostructure/tz-lookup` 11.7.0 by The Dark Sky Company and PhotoStructure contributors, CC0-1.0. Full license: `assets/web/vendor/tz-lookup-LICENSE.txt`; pinned package provenance and integrity: `tz-lookup-SOURCE.json`. Source: https://github.com/photostructure/tz-lookup . Its compressed timezone estimates derive from timezone-boundary-builder, https://github.com/evansiroky/timezone-boundary-builder , based on © OpenStreetMap contributors (ODbL, https://www.openstreetmap.org/copyright). Original boundary sources remain available there. Estimates trade precision for a small offline footprint; Gasket prefers explicit/saved provider zones and defers detected ambiguous boundary neighborhoods to its existing online resolver. Android/browser IANA rules supply daylight-saving offsets.
## uPlot 1.6.32

`assets/web/lib/uplot.min.js` and `uplot.min.css` are the unmodified distribution of uPlot 1.6.32 (https://github.com/leeoniya/uPlot), used to draw the rest-weather charts. npm `uplot@1.6.32`, `dist/uPlot.iife.min.js` sha256 19c8d4c6ad88929a79f4ae49d6f7161566dfd0ba3d15cc495e974f787eb78f1f, `dist/uPlot.min.css` sha256 df630c6a8d6f8eeaff264b50f73ce5b114f646ffd9a0bb74f049b0a00135fa04.

The MIT License (MIT)

Copyright (c) 2022 Leon Sorokin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## SunCalc 1.9.0

Offline sunrise, sunset and civil-twilight calculations by Vladimir Agafonkin, BSD-2-Clause. Source: https://github.com/mourner/suncalc/tree/v1.9.0 . Full notice: `assets/web/vendor/suncalc-LICENSE.txt`.

## Digitized EV charging profiles

Hannah Morin, Aeka Chatra, Jeremy Michalek and Jay Whitacre, [Digitized Electric Vehicle Fast-Charging Profiles by Model, v1](https://doi.org/10.6084/m9.figshare.30570653.v1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected Tesla curves in `assets/web/chargecurve.js` were sampled and rounded from the dataset, with inferred endpoints. Original curve publishers and model applicability are documented in `docs/TESLA_PACKS.md`.

## Rest weather layout

Header and horizontal forecast layout adapted from [Weather App Clone](https://github.com/j-labbe/weather-app-clone). No Apple fonts or SF Symbols are bundled.

MIT License

Copyright (c) 2022 Jack Labbe

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Valhalla 3.9.3 (truck routes on your Umbrel, not in the phone app)

The optional Umbrel app Gasket Truck Routes runs the official Valhalla image (https://github.com/valhalla/valhalla). Its programs are unmodified; its road rules file (`graph.lua`) has Gasket's truck-only limits added at the end. MIT License. Copyright (c) 2018 Valhalla contributors. Copyright (c) 2015-2017 Mapillary AB, Mapzen. Its license text ships inside that project. The image also contains Node.js (MIT License, https://github.com/nodejs/node).

Truck routes come from map data © OpenStreetMap contributors, available under the Open Database License (https://www.openstreetmap.org/copyright), downloaded from Geofabrik. Time zone outlines come from timezone-boundary-builder (ODbL, from OpenStreetMap). Hill data, if chosen, comes from the Terrain Tiles public data set (https://registry.opendata.aws/terrain-tiles/), which credits its own sources.

## OpenStreetMapSpeeds (truck drive times)

Usual speeds by state and kind of road, where a road has no posted limit in the map. Source: https://github.com/OpenStreetMapSpeeds/schema . Shortened to US states.

MIT License

Copyright (c) 2021 OpenStreetMapSpeeds

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

1. The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

2. Attribution Requirement: Any use of the Software in a product, application, 
website, or other public-facing implementation must include clear and visible 
attribution to "Open EV Data (https://github.com/KilowattApp/open-ev-data)" 
in one of the following locations:
   - About page or section
   - Documentation
   - README file
   - Other appropriate location where credits are typically displayed

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Railroad bridges over roads (truck routes)

`assets/web/railbridges-data.js` has three separate parts, made by `tools/gen-rail-bridges.js`:

- **Map part:** where railroads cross over roads, road names and posted heights. © OpenStreetMap contributors, read 2026-12-22 through QLever (https://qlever.dev). This part is a database made from OpenStreetMap and is available under the Open Database License 1.0: https://opendatacommons.org/licenses/odbl/1-0/ and https://www.openstreetmap.org/copyright
- **State part:** heights for some of those bridges. Illinois Department of Transportation, Vertical Clearance layer, under Creative Commons Attribution-ShareAlike 2.0 (https://creativecommons.org/licenses/by-sa/2.0/), changed: only the lowest height at matched railroad bridges, in whole centimeters. Washington State Department of Transportation, Vertical Clearances; WSDOT gives no warranty and offers the data for planning use only. National Bridge Inventory, public domain. Since 2026-12-23 also: Connecticut Department of Transportation; Ohio Department of Transportation; Minnesota Department of Transportation; Oklahoma Department of Transportation; Texas Department of Transportation (copyright Texas Department of Transportation); District of Columbia (DC GIS), under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/), changed: only the lowest height at matched railroad bridges, in whole centimeters. Since 2027-01-02 also: Idaho Transportation Department (statewide asset survey 2023, as is, without warranty); Nevada Department of Transportation (vertical clearances in Clark County, 2018, without warranty); Oregon Department of Transportation; City and County of San Francisco (Open Data Commons Public Domain Dedication and License); California Department of Transportation, as listed by the City of Buena Park; Delaware Department of Transportation (no warranty); New Hampshire Department of Transportation (for planning only, not guaranteed); Maine Department of Transportation; Pennsylvania Department of Transportation (for information and planning only); Massachusetts Department of Transportation; Utah Department of Transportation (for information, verify in the field, no warranty); New Mexico Department of Transportation (at the user’s own risk); Kansas Department of Transportation (height signs 2023, no warranty); Lancaster County, Nebraska; Wyoming Department of Transportation. Changed: only the lowest height at matched railroad bridges.
- **Federal part:** places of railroad-over-road crossings missing from the map. Federal Railroad Administration, Crossing Inventory Data (Form 71), public domain: https://data.transportation.gov/d/m2f8-22s6

## Posted bridge weight limits (truck routes)

`assets/web/bridgeweights-data.js`, made by `tools/gen-bridge-weights.js`: positions and names from the National Bridge Inventory (public domain), limits from lists the states publish, read 2026-12-23 and 2026-12-24 (Oklahoma 2027-01-01) and changed: only bridges on larger roads, in US short tons. Kentucky Transportation Cabinet (CC0), Alabama Department of Transportation, Louisiana Department of Transportation and Development, Virginia Department of Transportation, Pennsylvania Department of Transportation, Minnesota Department of Transportation, Illinois Department of Transportation, Wisconsin Department of Transportation, Kansas Department of Transportation, Georgia Department of Transportation, Arkansas Department of Transportation, New York State Department of Transportation, North Carolina Department of Transportation, Oregon Department of Transportation, Missouri Department of Transportation, Connecticut Department of Transportation, Oklahoma Department of Transportation, Texas Department of Transportation (copyright Texas Department of Transportation, for informational purposes only), Washington State Department of Transportation, Nebraska Department of Transportation, West Virginia Division of Highways, North Dakota Department of Transportation, Montana Department of Transportation, Delaware Department of Transportation, Iowa Department of Transportation (its older service says: "Data should not be used for decision making, as certain data values may not reflect current conditions."), Vermont Agency of Transportation. For states without a list, and for bridges missing from some states' lists: National Bridge Inventory 2026, public domain. The states give no warranty; Pennsylvania offers its data for information and planning, and Wisconsin says its data is not intended to be used for navigation. The signs on the road decide.

## Where listed bridges are on the map (truck routes)

The parts `map` and `acrossMap` in `assets/web/bridgeweights-data.js`, `lowbridges-data.js` and `closedbridges-data.js`, `underMap` in `lowbridges-data.js`, and `tools/bridge-map.json` and `tools/under-map.json`: the place, direction and road name of listed bridges on the map. © OpenStreetMap contributors, read 2026-12-31 and 2027-01-01 through Overpass (https://overpass-api.de) and QLever (https://qlever.dev). These parts are a database made from OpenStreetMap, available under the Open Database License 1.0: https://opendatacommons.org/licenses/odbl/1-0/. The rest of those files isn't from it.

## US National Bridge Inventory (low bridges)

Bridge positions and clearances from the Federal Highway Administration's National Bridge Inventory, a work of the US government in the public domain. Copy last edited 2025-08-11, corrected with the 2026 inventory (data of 2026-08-04) and with bridge lists of the Colorado, Connecticut, Delaware, Indiana, Iowa, Kansas, Louisiana, Minnesota, Ohio, Oklahoma, Pennsylvania, Texas (copyright Texas Department of Transportation), Utah, Virginia and Washington State Departments of Transportation, the Kentucky Transportation Cabinet (CC0) and the District of Columbia (DC GIS, Creative Commons Attribution 4.0, https://creativecommons.org/licenses/by/4.0/), changed: only bridges under 15 ft 1 in, in whole centimeters. The states give no warranty; Pennsylvania and Washington offer their data for planning use.

## Truck length limits from the states

`assets/web/lengthlimits-data.js`: roads where a state limits the length of a truck, its trailer or the distance from kingpin to rear axle, read on 2027-01-01 from the California Department of Transportation (Truck Network; public domain under Caltrans' conditions of use), the Oregon Department of Transportation (route maps), the Virginia Department of Transportation (Designated Truck Routes and Restrictions) and the North Carolina Department of Transportation (North Carolina Truck Network). Gasket shortened the lines and worded the limits its own way. The agencies give this for information only, without warranty; it is not a legal document, and they don't endorse Gasket. Signs and the states' own rules count. Details: docs/TURNING_ROOM.md.

## Road closures from the states

Read live on the phone for truck and bus routes, from lists that state agencies publish. Iowa's 511 events, Nebraska's 511 events and the Midwest winter road conditions are from the Iowa Department of Transportation, under the Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/); Gasket keeps only what is closed and words it its own way. Work zone lists come from the agencies in the U.S. Department of Transportation's Work Zone Data Exchange feed registry; Kentucky's from the Kentucky Transportation Cabinet, Illinois' from the Illinois Department of Transportation and California's from Caltrans. The agencies don't promise that these lists are complete or right, and don't endorse Gasket.
