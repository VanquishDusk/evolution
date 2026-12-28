// Every tunable number in the simulation lives here.
// Units: distance in world units, time in ticks (30 ticks = 1 second at 1x),
// matter in "nutrient units", energy in arbitrary energy units.

export const W = 2560;          // the ocean wraps left to right, like a planet
export const H = 1280;          // depth of the box; the sea floor sits above this
export const CELL = 20;         // size of one chemistry grid square
export const GX = W / CELL;
export const GY = H / CELL;
export const MAX_CELLS = 9000;  // memory limit, not an ecological one: nutrients should cap life first
export const MX = 256;          // columns of the sea-floor food layer
export const TICKS_PER_SECOND = 30;
export const ROCK = 130;       // thickness of the layered rock under the sea floor: the whole history of the world, squeezed to fit

export const P = {
  // --- matter -------------------------------------------------------------
  mineral0: 0.62,        // starting dissolved mineral per grid square
  organic0: 0.10,        // the "primordial soup"
  diffusion: 5,          // spread of dissolved chemicals, units^2 per tick
  organicSink: 0.09,     // dead matter falls as marine snow, units per tick
  organicBreakdown: 2.0e-5, // slow non-living decay of organics into minerals

  rock0: 2600,           // minerals locked in rock, let out slowly by weather
  weathering: 7e-6,      // share of the rock dissolved per tick in a mild climate
  settle: 0.010,         // share of dead matter near the bottom that joins the sea-floor layer, per tick
  stirUp: 0.00025,       // share of that layer washed back into the water, per tick
  slideEvery: 550,       // ticks between mudslides on the sea floor, somewhere, when volcanoes are normally active
  floorRot: 0.00004,     // share that rots back to minerals, per tick
  burial: 0.000012,      // share buried for good; the oxygen that made it stays behind

  // --- oxygen -------------------------------------------------------------
  oxygenPer: 3,          // oxygen released when light builds 1 unit of living matter, used when it is burned
  airSize: 3000,         // oxygen the air holds at level 1 (roughly today's)
  airExchange: 0.06,     // how fast surface water and air even out
  airSink: 0.10,         // volcanic gases and fresh rock eat oxygen
  iron0: 0.5,           // the young ocean is full of dissolved iron
  ventIron: 0.015,
  ironUse: 0.09,         // iron spent per unit of energy by light-eaters that cannot split water
  splitCost: 0.78,       // splitting water is hard work: share of the light energy kept
  oxygenBonus: 1.8,      // extra energy from burning 1 building block with plenty of oxygen
  oxygenHalf: 0.10,
  oxygenDamage: 0.0007,  // oxygen is poison to the unprepared

  // --- climate ------------------------------------------------------------
  carbonTime: 6000,      // ticks for volcanoes to double the carbon dioxide
  greenhouse: 0.11, methane: 0.16, albedo: 0.16, coolBias: 0.10,

  // --- energy sources -----------------------------------------------------
  ventCount: 3,
  ventSulfide: 2.8,      // sulfide released per vent per tick
  sulfideLoss: 0.005,   // sulfide oxidises away
  waterAbsorb: [0.0062, 0.0023, 0.0011], // red dies first with depth, blue goes deepest
  uvAbsorb: 0.022,       // no ozone layer yet, so surface UV is harsh until oxygen builds one
  biomassShade: 5.2,     // how strongly pigments shade the water below them
  dayLength: 900,        // ticks

  // --- cell chemistry -----------------------------------------------------
  fixCost: 4.0,          // energy to turn 1 mineral into 1 organic building block
  buildCost: 1.0,        // energy to turn 1 building block into 1 living mass
  respireGain: 3.0,      // energy from burning 1 building block (less than fixCost: no free lunch)
  sulfideGain: 2.2,      // energy per unit sulfide
  photoRate: 1.1,
  chemoRate: 0.16,
  organicRate: 0.16,
  mineralRate: 0.10,
  mineralBase: 0.03,     // leaky uptake every cell has
  fixRate: 0.10,
  growRate: 0.016,
  respireRate: 0.02,
  maintenance: 0.0027,   // energy per tick to stay alive, scaled by mass^0.75 (Kleiber's law)
  overheadMass: 0.22,    // DNA and ribosomes take the same room in any cell, so tiny cells are mostly overhead
  spreadLimit: 4.2,      // food and oxygen spread slowly inside a cell, so growth fades as one cell nears this mass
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
  stillWater: 60,        // currents fade to nothing over this distance above the sea floor

  // --- bodies -------------------------------------------------------------
  share: 0.2,            // how fast joined cells even out food and energy
  sideDrag: 3.5,         // sideways vs lengthwise drag: 2 for a round rod, more for flat ribbon-like swimmers
  slump: 10,             // how readily soft bodies spread out on the bottom; stiff cell walls resist it
  cling: 0.12,           // the glue that holds cells together also sticks them to the ground
  tear: 0.004,           // chance per tick that an unglued joint tears
  muscleCost: 0.003,     // keeping muscle tense
  strokeCost: 0.025,     // work done against the water: rises with the square of how fast a joint bends
  steer: 0.16,           // how hard a nervous system can turn the body toward or away from what it senses
  crowdedTails: 0.1,     // flagella in a body get in each other's way; muscle does not

  grazeRate: 0.60,       // eating the sea-floor layer through the skin
  grazeHalf: 0.25,
  leak: 22,              // digested food seeps out from under a body's edges over about this distance, so wide ones lose less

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
