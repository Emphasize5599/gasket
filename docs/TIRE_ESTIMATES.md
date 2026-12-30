# Tire graphics: estimates, not measurements

1. Same-set mileage entry requires a finite nonnegative mileage, an explicit rotation answer (including Not sure), and a tire type before Done/Back can commit it. Zero miles is valid; blanks are not zero. Measured mode requires a depth instead. Edits remain in a separate draft until committed; discard confirms and leaves the saved tires unchanged.
2. Wheel colors use the same wear scale as individual tires. Regularly rotated matched tires are estimated evenly. For skipped/irregular rotations, broad axle multipliers illustrate drivetrain-related uneven wear: FWD front-heavy, RWD rear-heavy, AWD/4WD modest front bias. Unknown drive uses the existing set-wide rotation penalty. No unsupported left-versus-right differences are invented; a dually's inner/outer pair shares its axle estimate.
3. Manufacturer mileage warranty takes precedence, followed by the existing UTQG-based approximation. With neither, type defaults are planning assumptions: touring/highway 60k, general/all-terrain 50k, mud 40k, winter 35k, summer/UHP 30k, max/extreme performance 25k, track/competition/drag 10k miles. They are not empirical predictions for a specific tire; individual tires can differ substantially. New-depth assumptions and half-32nd rounding remain approximate.
4. Source guidance supports uneven wear and regular rotation, not these numerical coefficients. [Tire Rack](https://www.tirerack.com/upgrade-garage/where-to-install-new-pairs-of-tires) explains faster front wear on FWD cars and deeper tires on the rear. [Michelin's rotation guide](https://www.michelinman.com/auto/auto-tips-and-advice/tire-maintenance/tire-rotation) directs owners to the appropriate pattern/interval and warranty conditions. [Michelin's replacement guidance](https://www.michelinman.com/auto/auto-tips-and-advice/tire-buying-guide/when-do-i-need-new-tires) stresses inspection rather than mileage alone.
5. The existing centralized generalized-estimate warning remains. Rotation help explains that axle colors are broad assumptions and asks for actual tread/pressure checks. Measured values take precedence; colors must never certify roadworthiness, traction or tire condition.

# Tire graphics: drawn to scale

The tires tile draws the vehicle, every hooked-up trailer, their axles and their tires at one scale, feet to drawing units
(`vehiclesize.js` for sizes and places, `wheelSvg` in `tires.js` for the drawing). Car tire details draws the vehicle alone. The trailer page
keeps its own zoom, since it has rulers in feet and handles to drag.

- **Scale:** 6.5 units a foot, less when the whole rig is over 49 ft, so it always fits in 320 units (about 415 px on a 320 px phone,
  455 px on a wider one). So a car, a pickup, a semi without a trailer and a coach compare with each other. A rig over 49 ft fills the height and its vehicle is smaller.
  It never goes under 2.6 units a foot, so a rig over 123 ft gets taller instead.
- **Vehicle size, first that is known:** the length and width you entered for the vehicle on its own (truck route size); a demo's own size;
  the measured length of the whole rig less the trailer and a 3 ft tongue, only for a trailer pulled from the bumper and only within 13% of the typical length; the typical size below.
- **Typical sizes are for the drawing only.** Nothing saves them or shows them as yours, and truck routes and limits never see them.
- **Trailers:** its own length, width and axles. The gap to the vehicle comes from the measured length of the rig, else 3 ft. A semi's trailer,
  a fifth wheel, or a trailer that must overlap to match the measured length (a gooseneck) is drawn over the vehicle, faintly see-through.
- **Tires:** width and height from the size. A trailer whose body and tires would pass 8 ft 6 in, the legal limit, has its tires under the body.
- **Compromises:** at scale a wheel is 4 to 7 units wide, too narrow for its number, so every number is on a tag beside it; tags move apart when axles are close.
  Spares lie where there is room in the body, near the end they belong to, not where they are really mounted. They shrink only if there are too many to fit.

| Kind | Length × width, ft | From |
|---|---|---|
| Small car | 12.6 × 5.5 | 2024 Mitsubishi Mirage, 151.4 × 65.6 in [a] |
| Compact car | 15.2 × 5.85 | 2024 Toyota Corolla, 182.3 × 70.1 in [a] |
| Midsize car, and any car whose class isn't known | 16 × 6.05 | 2024 Toyota Camry, 192.1 × 72.4 in [a] |
| Large car | 17.2 × 6.4 | 2024-listed Dodge Charger, 206.6 in long [a]; width assumed |
| Small SUV | 15.1 × 6.1 | 2024 Toyota RAV4, 180.9 × 73 in [a] |
| SUV, class not known | 16.2 × 6.35 | 2024 Toyota Highlander, 194.9 × 76 in [a] |
| Large SUV | 17.6 × 6.75 | 2024 Chevrolet Tahoe, 210.7 × 81 in [a] |
| Minivan | 17 × 6.55 | 2024 Toyota Sienna, 203.7 × 78.5 in [a] |
| Van | 19.6 × 6.8 | 2024 Ford Transit, 235.5 in long [a]; width without mirrors assumed |
| Small pickup | 17.8 × 6.4 | 2024 Toyota Tacoma, 213 × 76.9 in [a] |
| Pickup | 19.3 × 6.8 | 2024 Silverado 1500 crew cab, short bed, 231.9 × 81.2 in, wheelbase 147.4 [a, b] |
| Pickup with dual rear wheels | 21.7 × 8 | 2024 Ram 3500 crew cab, 8 ft box, 260.8 × 96.5 in, wheelbase 169 [c] |
| Tractor without a sleeper (under 25.5 ft) | 23.5 × 8.5 | Freightliner Cascadia day cab, 7,166 mm; front axle 1,315 mm back, wheelbase 4,425 mm [d]. Width assumed |
| Tractor with a sleeper | 28.3 × 8.5 | the same with a 60 in sleeper, 8,616 mm, wheelbase 5,875 mm [d]. Width assumed |
| Light box truck | 21 × 8 | Isuzu NPR-HD, 200.5 to 267.5 in by wheelbase [e]; width assumed |
| Box truck on 22.5 in wheels | 35 × 8.5 | assumed for a 26 ft box |
| Bus | 40 × 8.5 | a 40 ft city bus, assumed axles |
| Coach | 45.5 × 8.5 | MCI J4500 length; axles from MCI's D4500: 75.9 in to the first, 318 in to the second [f] |
| Articulated bus (over 50 ft) | 60.7 × 8.5 | New Flyer D60LF, axles 228.22 and 302.77 in apart [g]; where the first one is, assumed |
| Class A motorhome (19.5 or 22.5 in wheels) | 32 × 8.4 | near the Winnebago Vista 31B: 31 ft 2 in, wheelbase 208 in [h] |
| Class C motorhome (smaller wheels) | 28 × 8.4 | near the Thor Four Winds 28Z: wheelbase 212 in [i]; length assumed |

Where a source gives no axles, the front one is about a fifth of the length back and the rear one about four fifths. Two axles on a tractor or trailer are about
4 ft apart (MAC's tank trailer says 49 in, DEMO_FLEET.md source 12).

a. iseecars.com/car/2024-toyota-corolla-dimensions and the same page for each model. b. vehiclesizes.com. c. Ram's 2024 specifications, DEMO_FLEET.md source 2.
d. https://www.velocitytruckcentres.com.au/storage/app/media//Freightliner/Cascadia/Cascadia%20126%20Spec%20Sheet%20-%20Digital.pdf (Australian; the numbers are read off its drawings)
e. DEMO_FLEET.md source 13. f. MCI D Series Commuter Specs, mcicoach.com (read as a search summary). g. https://www.cptdb.ca/wiki/index.php/New_Flyer_Industries_D60LF (search summary).
h. https://www.rvguide.com/specs/winnebago/class-a/2022/vista/31b.html i. https://www.rvguide.com/specs/thor-motor-coach/class-c/2022/four-winds/28z.html
