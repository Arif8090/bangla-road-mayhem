# Street Life Add-on — Footpaths, Pedestrians, Passengers & Charging

Implemented additively on the v2 geo engine. Grid-city mode keeps working
(passengers spawn on grid sidewalks, charging uses the grid stations).

## Footpaths & street props (`GeoWorldManager`)

Every OSM road run now gets, merged per chunk:

- Brick sidewalk ribbon (both sides, road-class widths), **black/yellow curb
  strips** at both edges, and a dark **drainage channel** strip.
- Sidewalk **ramps** (wedges) onto footpaths at junction corners.
- Seeded roadside props by road class: tea stalls (counter, kettle, cups,
  canopy), fruit vendors (crates + fruit piles), street-food carts
  (umbrella, pots, wheels), bus stops (shelter + bench), benches, trees,
  electric poles with lamp arms/bulbs, Bengali shop signboards, and
  rickshaw stands (canopy + parked autos). Props sit on the footpath
  (never in lanes), skip junctions/bridges, and add colliders.

## Pedestrians (`src/pedestrians/PedestrianManager.ts`)

- **Characters**: men/women/children/elderly/shopkeepers/vendors/office
  workers/students/police/workers/passengers — varied skin tones, shirts,
  lungis, panjabi, salwar-kameez + hijab, school uniforms + backpacks,
  office tie + bag, elderly beard + stick, vendor shoulder-pole, shopping
  bags, phones in hand. Meshes are **pooled** and reused.
- **Geo walking**: pedestrians follow the OSM edge graph on the sidewalk
  (lateral = half-width + 1.15 m), choose continuations at junctions
  (mostly straight-on), and sometimes **cross roads**: wait at the curb
  scanning for traffic gaps (or 5 s timeout), then cross briskly.
  Groups/families spawn together. Vehicle proximity → dodge/flee, then
  re-sync onto the nearest sidewalk.
- **Animations**: walk/fast-walk, stand, talk (head nods, hand gestures),
  phone (handset pose), look-around, waiting-at-crossing head scans;
  police directing flourish. LOD: full animation < 42 m, reduced beyond.
- **Weather/time**: sunny → more office/students; evening → more
  vendors/shopkeepers/shoppers; rain → ~55% density. Counts also scale
  with the graphics preset.

## Passenger pickup & fares (`src/gameplay/PassengerSystem.ts`)

- Waiting passengers stand on footpaths near shopping/office/market/
  residential areas. At < 27 m they notice you; at < 20 m they **wave**
  (raised hand + 🙋 sprite) and say e.g. “ভাই, যাবেন?”.
- Stopped nearby → dialog **“যাত্রী নিতে চান?”** with **যাত্রী নিন / না ধন্যবাদ**.
  Declining (or driving off) leaves them waiting; they stop waving for a while.
- Accepting → they walk to the rear door, **board and sit** (visible through
  the rear opening, head/shoulders + sway/look-around), a destination is
  generated from real graph locations (named POIs/areas, 450 m–3 km routes),
  and navigation guidance starts. En route: “ভাই, সাবধানে চালান।” /
  “এইখানে নামিয়ে দিন।” Near the destination they alight, walk to the
  footpath, and pay.
- **Fare**: `৳30 base + ৳14/km × area factor` (markets/shops ×1.15), rounded
  to ৳5, minimum ৳50 (`FARE_BASE/FARE_PER_KM` in PassengerSystem.ts).
- Seated trips survive Continue (snapshot restores the passenger + destination).

## Charging stations (`GeoWorldManager.buildChargers`, `BatterySystem`)

- 9 geo stations near real anchors (Motijheel, Gulistan, Shahbagh, Paltan,
  Ramna, Moghbazar, Dhanmondi fringe, Kamalapur, Farmgate fringe) in three
  designs — **shop** (1 bay), **garage** (3 bays), **station** (4 bays) —
  with Bengali signboards, cabinets, cable coils, battery crates, parked
  autos and pulsing charge pads. They are **in-game fictional placements**:
  UI labels them “ইন-গেম স্টেশন”; no real-world verification is claimed.
- Grid-city stations reuse their existing pads/arches with the same dialog.
- Stopped at a station → **“ব্যাটারি চার্জ দিতে চান?”** → choose
  50% / 80% / 100% (with estimated cost). A cable connects station→rickshaw,
  charge rises at 2.4%/s (+0.35/upgrade level), cost per % is
  shop ৳2.4 / garage ৳1.9 / station ৳1.5 deducted live from your balance;
  stop anytime (button or driving off). Sessions/history save with stats.
- **Minimap/full map**: ⚡ markers (colour-ringed by type on the full map).
  Below 22% battery: warning toast + auto-navigation to the nearest station
  (unless carrying a passenger).
- The old proximity auto-charge was removed — charging is always this
  explicit session, using the same `BatterySystem` charge value everywhere.

## Save additions (migration-safe)

`passengerStats` (trips, fares earned, passenger-km, charging sessions/%/cost,
achievements), `chargingHistory` (last 20), and `lastSession.passengerTrip`.
Old saves merge with defaults; nothing existing is reset.

## Three passengers, wallet & paid charging (upgrade)

- **Capacity 3** in assigned rear seats (`PASSENGER_SEATS` in
  `src/config/economy.ts`): Seat 1 left (−0.44), Seat 2 centre (0),
  Seat 3 right (+0.44), all at y 0.26/z 1.12 on the bench (no overlap,
  no floating). Boarding walks to the seat's own side door; aborting
  (driving off) frees the reserved seat.
- **HUD chip** `🧍 যাত্রী: ০/৩` updates (with a pop animation) on
  board/alight; full capacity shows “অটোরিকশার সব সিট ভর্তি!” instead
  of the dialog. Offer dialog title is now “যাত্রী উঠাবেন?”.
- **Individual trips**: every passenger keeps passengerId, seat, pickup
  label, destination (real POI/areas over the graph), agreed fare,
  distance and status (BOARDING→ONBOARD→COMPLETED/CANCELLED).
  **Destination queue** = nearest-first re-evaluated on accept/alight;
  the active destination drives navigation; minimap/full-map show
  seat-coloured pins (1 blue · 2 green · 3 orange, active highlighted
  with the Bengali name).
- **Fares**: `fareForTrip()` — configured route fare by destination zone
  (`ROUTE_FARES` in economy.ts; Motijheel ৳140, Mirpur ৳260, Uttara ৳340…)
  wins; otherwise ৳30 + ৳14/km × area factor. Game-economy values only.
- **Wallet**: balance is the existing `save.money` (+ run earnings in HUD).
  Every fare/charging payment writes an `EconomyTransaction`
  (PASSENGER_FARE / CHARGING_PAYMENT, unique refId → duplicate payments
  impossible), trip history and daily fare totals persist (migrations in
  SaveManager). Pause menu → **💰 অর্থনীতি ও ওয়ালেট** shows balance,
  today's fare, trips, charging cost, net profit, trip + transaction lists.
- **Paid charging**: cost = energy(kWh) × price/kWh ÷ efficiency
  (shop ৳520 / garage ৳430 / station ৳340 per kWh; pack 0.42 kWh × upgrade
  scaling). The dialog shows balance + per-option estimates and disables
  unaffordable targets (“আপনার কাছে পর্যাপ্ত টাকা নেই!”). Payment is taken
  per-% as charge rises (interruption reconciles automatically — you only
  ever pay for energy actually delivered), recorded once on stop/finish.
  Charging offers are suppressed while passengers are aboard.
- **Verified**: seats 1/2/3 occupied at exact local seats, fourth rejected,
  all three delivered nearest-first with fares ৳60/65/75 credited exactly
  once (transaction refIds), active destination advancing, paid charging
  maths exact (40%→80% estimate ৳82, session 40%→50% cost ৳20), wallet/
  trips/transactions surviving reload, grid mode intact.

## Verified (browser, geo mode)

Passenger wave → dialog → accept → boarding → seated (visible) → destination
named from a real POI → alight → fare credited + `first_trip` achievement;
charging offer (50/80/100% with costs) → session 38%→52% with cable, live
cost deduction, stop button, history recorded; pedestrian sidewalk sample
matches sidewalk offsets; low-battery auto-navigation engages; grid mode
regression drive clean; zero console errors.
