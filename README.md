# Evolution

A 2D ocean where life evolves from one kind of cell. Nothing is scripted: there is no list of species, no goal and no fitness score. Cells take in energy, copy their DNA with mistakes, and die. Everything else follows from that.

This is **stage 1: single cells**. Bodies, brains, predators and climate are not in yet.

## See it

It is a static site with no build step, so GitHub Pages can serve it as is: **Settings → Pages → Deploy from a branch**, choose the branch and `/ (root)`.

To run it on your own computer (needs Node 18 or newer):

```
npm start          # http://localhost:8080
```

- **Drag** to look around, **scroll or pinch** to zoom, **tap a cell** to follow it and read its DNA.
- **1× / 4× / 16× / Max** set the speed. 1× is for watching lives, 16× and Max are for watching evolution.
- **View** shows what the cells are dealing with: light, dead matter, minerals, sulfide, heat.
- **New world** takes a seed. The same seed always replays the same history.
- Keys: space pauses, 1–4 set speed, arrows move, + and − zoom.

## How it works

**DNA.** Each genome is a string of A, C, G and T, read with the real genetic code: start at ATG, translate codons, stop at a stop codon. How strongly a gene is used depends on how well the bases before it match a ribosome binding site. The first amino acid sets the kind of protein, and the water-repelling strength of the others tunes it. Silent mutations, frame shifts, gene duplication and genes arising from junk DNA all come from these rules.

**Trade-offs.** A cell has a limited protein budget, so every ability costs growth and every other ability.

**Energy and matter.** Nutrients are conserved exactly, going from water to cells to dead matter and back. Energy comes from light, from sulfide at the vents, or from eating dead matter. Light fades with depth, red first, and cells shade those below them.

**Movement.** At this scale there is no momentum, so a cell stops when it stops pushing. Swimmers steer as *E. coli* does, by turning less when things are improving.

**The first cell** lives on vent sulfide. It cannot use light, swim or sense anything.

**Species** are labels drawn around clusters of similar cells. The simulation never uses them.

## Is it really evolving?

`node tools/experiment.js 40000 1 2 4 6` lets four worlds evolve, then races random survivors against the original cell in a fresh ocean with mutation off. Evolved cells won 38 of 40 races. The first cell against itself should score 50%; at the vents it scored 40 to 53%, and scattered across the whole ocean, where few survive, 20 to 48%.

## What is simplified

- Size and time are squeezed: cells are huge next to the ocean, and mutation rates are far higher than in nature.
- The kinds of protein are fixed. Evolution decides which ones a cell has, how many and how they are tuned, but it cannot invent a kind that is not in the code.
- The first cell is given. The origin of life itself is not simulated.
- Reproduction is by splitting only, with no gene swapping.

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
