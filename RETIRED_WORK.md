# Retired and out-of-scope work

These items are not part of the active backlog. Keep their original identifiers where assigned; move an item back to [TODO.md](TODO.md) only when the owner reopens it. Completed work is removed from the backlog, not collected here; release history remains in `CHANGELOG.md`.

## Retired by the owner, 2026-12-20 (0.0.645)

Cash prices are out of scope; scan optimization for Walmart, Murphy and other web sources is inconsequential; the scan-performance and cache-efficiency items have no recorded completion, but the owner thinks they may already be accomplished and retired them rather than marking them done.

14. **Cash-price offers and comparisons.** The current one-price-per-grade model does not preserve payment eligibility; Google fuel-price responses have no cash/card field. Add separate explicitly labeled offers, cash/card preferences, correct reward/cashback eligibility and history/cache support, then verify real source coverage. Never infer that an unlabeled price is cash. Findings and a proposed design are in [DATA_OPTIONS.md](docs/DATA_OPTIONS.md).

48. **Optimize Walmart, Murphy and every other web-based scan.** Apply the same measured approach used for Google Maps: determine the minimum resources and browser capabilities required, reduce redundant requests and parsing work, reuse safe caches, and tune parallelism and reader lifetimes. Benchmark cold/warm scans and real-phone RAM/throughput while comparing station identities and every supported fuel grade. Preserve coverage, explicit site checks, pause/resume, cancellation and data integrity; do not assume Google's resource filter is safe for other sites. Related to items 16 and 17.

16. **Find new ways past the station-scan performance ceiling.** Continue beyond 0.0.182's measured desktop graphics filter, lower-allocation parser, selective recovery and opt-in aggressive admission. Phone logs confirmed large-AI memory competition; compare identical routes after model work finishes, then standard/aggressive 20 and 50 workers. Investigate redundant work, scheduling, shared route coverage, reader lifecycle and persistence overhead while preserving coverage, cancellation and stability. Measure actual phone concurrency/memory and stress-test the optional 50-reader ceiling; desktop memory savings are not proof of safe phone limits. Measurements and rejected experiments: [reader performance](docs/READER_PERFORMANCE.md). Related to item 17.
    2026-11-16: desktop UI and lifecycle pass documented in [the UI performance audit](docs/UI_PERFORMANCE_AUDIT_2026-11-16.md), including 423 replay clicks, cancellation/scroll/timing stress, lazy reader creation and idle retirement. Remaining device validation must measure PSS, repeated warm-session retention, actual input latency and the residual station-preparation/persistence/final-timing long tasks. Browser fixture heaps are not Android RAM estimates.

17. **Actual web traffic and cache efficiency.** Extend 0.0.181's desktop transfer/renderer-memory and exact-frame parser measurements to actual Android WebView cache hits/misses and more areas/grades. Compare station identities and prices, not only counts; check recovery frequency and non-regular price availability on phones. Investigate safe response reuse beyond the measured graphics filter; a fetch/XHR observer and disabling WebGL were measured and rejected. See [reader performance](docs/READER_PERFORMANCE.md); related to item 16.

## Retired as not relevant

8. **Trailer tire mismatch/age guidance.** Retired as not relevant per the owner's 2026-10-14 update. General tire dry-rot and aging information remains open as item 9 in TODO.md.

## Conditional follow-up

The 0.0.224 **app-local GPU texture-layer compatibility experiment** is retired in0.0.225 at the owner's request: distortion reproduced while its hardware layer was active. This is not equivalent to Android's Disable HW overlays workaround. Engine reuse and automatic diagnostics remain; the manual glitch marker becomes opt-in. Implementation/release history remains in Git and the changelog.

10. **Alternative keyless photo sourcing.** Not active. Reconsider only if actual use shows Commons coverage is too sparse, as requested by the owner. Optional Fuel API support remains.

## Impractical

13. **Pollen along routes.** Marked impractical at the owner's request, 2026-10-14. No suitable free/keyless U.S. forecast source was established; keyed commercial alternatives add cost and licensing/display constraints. Historical research remains in [DATA_OPTIONS.md](docs/DATA_OPTIONS.md). No pollen provider was enabled.
15. **Offline use.** Marked impractical at the owner's request, 2026-10-14. This retires the proposed offline-use work, not existing saved trips or station storage; no offline capability or safety guarantee is implied.

## Out of current scope

Direct Vela code/template reuse is not planned; none is currently bundled. Revisit license compatibility, notices and corresponding-source obligations only if direct reuse is proposed. See [KEYLESS_EXPERIMENT.md](KEYLESS_EXPERIMENT.md#license-decision).


**iOverlander campsite integration.** Excluded at the owner's request, 2026-10-27. Do not include it in active campsite discovery/provider suggestions unless reopened.
