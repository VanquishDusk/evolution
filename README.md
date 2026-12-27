# Evolution

A 2D ocean where life evolves from one kind of cell. Nothing is scripted: there is no list of species, no goal and no fitness score. Cells take in energy, copy their DNA with mistakes, and die. Everything else follows from that.

This is **stage 3: oxygen, climate and life on the sea floor**. A family tree and fossils are not in yet.

## See it

It is a static site with no build step, so GitHub Pages can serve it as is: **Settings → Pages → Deploy from a branch**, choose the branch and `/ (root)`.

To run it on your own computer (needs Node 18 or newer):

```
npm start          # http://localhost:8080
```

- **Drag** to look around, **scroll or pinch** to zoom, **tap a cell** to follow it, read its DNA and see the body it belongs to, with its nerve signals live.
- **1× / 4× / 16× / Max** set the speed. 1× is for watching lives, 16× and Max are for watching evolution.
- **View** shows what the cells are dealing with: light, dead matter, minerals, sulfide, heat, oxygen.
- **New world** takes a seed. The same seed always replays the same history.
- Keys: space pauses, 1–4 set speed, arrows move, + and − zoom.

## How it works

**DNA.** Each genome is a string of A, C, G and T, read with the real genetic code: start at ATG, translate codons, stop at a stop codon. How strongly a gene is used depends on how well the bases before it match a ribosome binding site. The first amino acid sets the kind of protein, and the water-repelling strength of the others tunes it. Silent mutations, frame shifts, gene duplication and genes arising from junk DNA all come from these rules.

**Trade-offs.** A cell has a limited protein budget, so every ability costs growth and every other ability.

**Energy and matter.** Nutrients are conserved exactly, going from water to cells to dead matter and back. Energy comes from light, from sulfide at the vents, or from eating dead matter. Light fades with depth, red first, and cells shade those below them.

**Oxygen.** The first light-eaters need iron or sulfide from the water. A change in one gene lets a cell split water instead, which works anywhere there is light and gives off oxygen. At first the oxygen rusts the iron out of the sea; only then does it build up in the air. It harms cells without protection, but food burned with oxygen yields more energy, and hunting, big cells and strong glue all depend on it. It also makes ozone, which shields the surface from UV.

**Climate.** Volcanoes add carbon dioxide and the weathering of rock removes it, faster when it is warm. Methane from life warms the young planet until oxygen destroys it. Ice reflects sunlight and cools things further, so the ocean can freeze almost completely, until carbon dioxide builds up and melts it. Ice also grinds rock into flour that feeds the sea in the thaw.

**The sea floor.** Dead matter settles into a layer on the bottom. Cells touching it can feed on it through their skin, and soft bodies sag onto it.

**Movement.** At this scale there is no momentum, so a cell stops when it stops pushing. Swimmers steer as *E. coli* does, by turning less when things are improving.

**Predators.** Some proteins let a cell swallow smaller living cells, slowly digest them and lose part of the meal to the water. Cells never eat their own clone.

**Bodies.** Glue proteins keep daughter cells attached. A body grows from one founder cell by rules in its DNA: how many rounds of division, at what angle, how it branches. Switch genes turn other genes on or off depending on where a cell sits, so cells with the same DNA can do different jobs. Bodies share food and let go of buds as young.

**Muscles and nerves.** Muscle bends the joint between two cells. Nerve signals pass from cell to cell with a delay, which sets the rhythm of the stroke, and link the senses to steering. No swimming motion is programmed in: the pull of the water on every cell is added up each tick, and the body goes where that takes it. As in real water at this scale, a body with a single joint gets nowhere, and a longer one can travel.

**The first cell** lives on vent sulfide. It cannot use light, swim, hunt, stick together or sense anything.

**Species** are labels drawn around clusters of similar cells. The simulation never uses them.

## Is it really evolving?

`node tools/experiment.js 100000 1 2 4 6` lets four worlds evolve, then races random survivors against the original cell with mutation off, in the water and at the spot where each survivor lives. Evolved cells won 40 of 40 races, with 53 to 100% of the descendants. The first cell against itself should score 50%; single control races scored 28 to 60%, so one race alone is noisy.

Cells specialise. After only 40,000 ticks they were not clearly better than the first cell in a brand-new ocean, which is why the race is held at home.

What appears differs from world to world. Four worlds (seeds 1, 4, 5, 6) were run for 180,000 ticks, or 200 days. In all four, oxygen reached the air (day 63 to 127), an almost complete freeze followed within 25 days, and it thawed later. Bodies then held 53 to 97% of all cells, the largest having 21 to 46. In one of them, soft bodies lying flat on the sea floor became common enough to be noted, on day 162. In shorter runs of eight worlds, one still had no light-eaters after 110,000 ticks.

## What is simplified

- Size and time are squeezed: cells are huge next to the ocean, and mutation rates are far higher than in nature.
- The kinds of protein are fixed. Evolution decides which ones a cell has, how many and how they are tuned, but it cannot invent a kind that is not in the code.
- Air and climate are single numbers for the whole planet, tuned so that changes take days rather than millions of years.
- The ocean is seen from the side, so a flat animal looks like a strip along the bottom.
- The first cell is given. The origin of life itself is not simulated.
- Reproduction is by splitting and budding only, with no gene swapping.
- Growing a body copies DNA without mistakes. Mutations enter when a new individual sets off, so there is no cancer.
- A body has at most 240 cells, and its cells may overlap on screen.

## Files

| | |
|---|---|
| `js/sim/` | the simulation; no graphics, runs in Node or a browser |
| `js/sim/config.js` | every tunable number |
| `js/worker.js` | runs the simulation in the background |
| `js/render.js`, `js/shaders.js` | drawing |
| `js/ui.js`, `js/main.js` | panels and controls |
| `tools/` | local server, text-only runs, experiments |
| `tests/` | `npm test` |
