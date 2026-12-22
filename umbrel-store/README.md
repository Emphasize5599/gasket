# Gasket Umbrel store

Community app store for [Gasket](https://github.com/Emphasize5599/gasket). Umbrel installs it from `https://gasket.sanzone.net/umbrel.git`.

- `gasket-valhalla` (Gasket Truck Routes): runs the Valhalla routing engine for truck routes. Setup is in `docs/VALHALLA_UMBREL.md`. Published to `ghcr.io/emphasize5599/gasket-valhalla` by the `valhalla-image` workflow.
- `gasket-companion`: a signed-in Google Maps window on your Umbrel that reads fuel prices, including diesel, for the phone app. Setup is in the Gasket repo at `docs/COMPANION.md`.

The multi-architecture container is published to `ghcr.io/emphasize5599/gasket-companion` by the Gasket repository’s `companion-image` workflow.
