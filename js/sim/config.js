// Every tunable number in the simulation lives here.
// Units: distance in world units, time in ticks (30 ticks = 1 second at 1x),
// matter in "nutrient units", energy in arbitrary energy units.

export const W = 2560;          // the ocean wraps left to right, like a planet
export const H = 1280;          // depth of the box; the sea floor sits above this
export const CELL = 20;         // size of one chemistry grid square
export const GX = W / CELL;
export const GY = H / CELL;
export const MAX_CELLS = 9000;  // memory limit, not an ecological one: nutrients should cap life first
export const TICKS_PER_SECOND = 30;

export const P = {
  // --- matter -------------------------------------------------------------
  mineral0: 0.62,        // starting dissolved mineral per grid square
  organic0: 0.10,        // the "primordial soup"
  diffusion: 5,          // spread of dissolved chemicals, units^2 per tick
  organicSink: 0.055,    // dead matter falls as marine snow, units per tick
  organicBreakdown: 2.0e-5, // slow non-living decay of organics into minerals

  // --- energy sources -----------------------------------------------------
  ventCount: 3,
  ventSulfide: 2.8,      // sulfide released per vent per tick
  sulfideLoss: 0.005,   // sulfide oxidises away
  waterAbsorb: [0.0062, 0.0023, 0.0011], // red dies first with depth, blue goes deepest
  uvAbsorb: 0.022,       // no ozone layer yet, so surface UV is harsh
  biomassShade: 5.2,     // how strongly pigments shade the water below them
  dayLength: 900,        // ticks

  // --- cell chemistry -----------------------------------------------------
  fixCost: 4.0,          // energy to turn 1 mineral into 1 organic building block
  buildCost: 1.0,        // energy to turn 1 building block into 1 living mass
  respireGain: 3.0,      // energy from burning 1 building block (less than fixCost: no free lunch)
  sulfideGain: 2.2,      // energy per unit sulfide
  photoRate: 0.55,
  chemoRate: 0.16,
  organicRate: 0.16,
  mineralRate: 0.10,
  mineralBase: 0.03,     // leaky uptake every cell has
  fixRate: 0.10,
  growRate: 0.016,
  respireRate: 0.02,
  maintenance: 0.0027,   // energy per tick to stay alive, scaled by mass^0.75 (Kleiber's law)
  overheadMass: 0.22,    // DNA and ribosomes take the same room in any cell, so tiny cells are mostly overhead
  spreadLimit: 5.5,      // food spreads slowly inside a cell, so growth fades as one cell nears this mass
  energyCap: 1.7,        // energy per mass a cell can hold without storage proteins
  storageCap: 34,
  copyCost: 0.00035,     // energy to copy one DNA base

  // --- movement (microbe scale: no inertia, everything stops when it stops pushing)
  swimSpeed: 12,
  swimCost: 0.007,
  sinkSpeed: 0.055,
  energyTaxis: 1.6,      // swimmers turn less while their own income is rising, even with no senses
  stir: 0.55,            // moving through water refreshes the depleted layer around a cell, most for big fast ones
  jitter: 0.35,
  flow: 0.16,

  // --- bodies -------------------------------------------------------------
  share: 0.2,            // how fast joined cells even out food and energy
  sideDrag: 3.5,         // sideways vs lengthwise drag: 2 for a round rod, more for flat ribbon-like swimmers
  tear: 0.004,           // chance per tick that an unglued joint tears
  muscleCost: 0.003,     // keeping muscle tense
  strokeCost: 0.025,     // work done against the water: rises with the square of how fast a joint bends
  steer: 0.16,           // how hard a nervous system can turn the body toward or away from what it senses
  crowdedTails: 0.1,     // flagella in a body get in each other's way; muscle does not

  // --- eating the living --------------------------------------------------
  biteSize: 0.6,        // a cell can only swallow prey (its whole body counted) lighter than this share of itself
  biteChance: 6,
  digest: 0.012,         // share of own mass digested per tick
  digestLoss: 0.25,      // part of every meal is spilled as dead matter

  // --- damage and death ---------------------------------------------------
  aging: 1 / 5200,
  uvDamage: 0.0030,
  heatDamage: 0.006,
  sulfideDamage: 0.0011,
  accident: 1 / 9000,    // chance per tick of dying from bad luck

  // --- heredity -----------------------------------------------------------
  mutation: 0.0018,      // chance per DNA base per division before repair
  indelShare: 0.10,
  bigMutation: 0.05,    // chance per division of a segment duplication / deletion / move
  maxGenome: 4000,

  // --- naming -------------------------------------------------------------
  speciesDistance: 0.36, // how different a cell must be from a species' founder to be called a new one
  establishAt: 12,       // living members before a new cluster counts as a species
};
