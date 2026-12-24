# Halocline

A closed marine mesocosm in which fish evolve. Halocline runs a resolved 2D hydrodynamic and biogeochemical model of a 3.0 × 1.4 × 0.9 m reef tank, rendered as a 3D voxel scene, and couples it to an individual-based population of diploid fish. Their genes build their bodies, physiology, life history and neural controllers. Nothing about adaptation is scripted: selection emerges from who eats, grows, survives and mates.

## Public site and documents

- **hc.poyraz.us**: the narrated story, a tank that runs in your browser, the live real tank and the young reef (a
  second tank founded 2026-12-19 with 202 lineages). Built by `tools/site-build.sh`, served by `tools/site-serve.mjs`.
- **Ten experiments** (`tests.html`): preregistered tests of emergence, test vs control over five seeds, live.
- **Reproduce this** (`reproduce.html`): rerun the engine in your browser and compare digests bit for bit.
- **Technical report** `docs/paper/halocline.pdf`, **lab notebook** `docs/LAB-NOTEBOOK.md` (PDF on the press page),
  **open dataset** `docs/dataset/`, **lessons** `docs/edu/`.

The model has grown far beyond the first version described in the tables below (organ genomes, evolved CTRNN brains,
three habitats, a mass ledger).

## Run it

No build step and no dependencies. Serve the folder over HTTP (ES modules don't load from `file://`):

```sh
cd halocline
python3 -m http.server 8000
# open http://localhost:8000
```

Needs a browser with WebGL 2 (any current desktop or mobile browser).

## The showcase engine

**Archived 2026-12-24** (lab notebook 81): the engine is stopped at day 4,325.40 and the site's scheduled jobs are paused. Resume with `systemctl --user start halocline-engine` (it continues from `data/tank.json`) and uncomment the two Halocline lines in `crontab -e`.

A headless engine (`kiosk/engine.mjs`, systemd user service `halocline-engine`) evolves the tank at full speed (~750 simulated days per hour) and saves it to `data/` every minute. The HDMI monitor (`halocline-kiosk.service`) shows `showcase.html`: real-time samples of that tank, filmed by an automatic camera, with a quiet stats rail. Fresh tank: `kiosk/fresh.sh`.

## What's inside (first version)

| Layer | Model |
|---|---|
| Water | Stable-fluids solver (Stam 1999) on a 96 × 45 section, Boussinesq buoyancy, pump jet, overflow, airstone plume, heater convection; 17 advected scalar fields |
| Heat & light | Thermostat + heater + chiller, glass conduction, evaporation, top-off; LED photoperiod, Beer–Lambert PAR with chlorophyll/CDOM/particle attenuation |
| Chemistry | Full carbonate system (DIC, TA, pH by Newton iteration, Ω aragonite), O₂, nitrification (AOB/NOB), bacterioplankton, phytoplankton, zooplankton, refugium, sediment redox cascade with sulfide |
| Plants | Seagrass and macroalgae as explicit shoots with blades, epiphytes and grazing |
| Genome | 244 diploid loci on 8 linkage groups: 46 quantitative traits, 2 MHC loci, 183 neural-weight loci, 12 microsatellites, XY sex; Poisson crossovers, heavy-tailed mutation |
| Physiology | Metabolic theory scaling, swimming hydrodynamic cost, DEB κ-rule allocation, thermal performance, O₂/NH₃/NO₂⁻/H₂S toxicity, Gompertz senescence |
| Behaviour | 14-input recurrent net (8 hidden units) → 7 drives, blended with schooling, obstacle avoidance and nest guarding |
| Evolution | Mate choice by hue/ornament/size/similarity, hybrid inviability, automatic speciation detection by genotype clustering, MHC frequency-dependent disease selection |

## Using it

- **Tank:** drag to orbit, right-drag or shift-drag to pan, scroll to zoom, click a fish to inspect its genome, physiology and neural controller.
- **Keys:** `Space` pause · `1`–`4` speed (1×, 4×, 16×, 64×) · `F` follow the selected fish · `Esc` release · `L` next lens · `R` reset camera.
- **Lenses:** overlay temperature, O₂, pH, ammonia, nitrate, phosphate, chlorophyll, zooplankton, DOC, light, pathogen load or flow on the water column.
- **Keeper actions:** feed, water change, introduce a pathogen, stock fish.
- **Scenarios:** reference reef, eutrophication, heatwave, pump failure, acidification, no feeding, evolution sprint, epizootic.
- **Analysis dock:** Muller plot of lineages, phylogeny, trait space, Lande–Arnold selection gradients and heritability, population genetics (Ho, He, F_IS, G_ST, MHC), food web with realised trophic levels, causes of death, chemistry time series, all 164 parameters as live sliders, full Methods with references, and the event log.

## Files

```
index.html        layout + Methods text
css/style.css     styling
js/main.js        boot, main loop, adaptive stepping, keyboard
js/sim.js         orchestration, scheduling, keeper interventions, alarms
js/env.js         hydrodynamics, heat, light, chemistry, sediment
js/chem.js        carbonate system and gas solubility
js/terrain.js     rockwork and tank geometry
js/biota.js       fish, plants, eggs, physiology, behaviour, predation, disease
js/genome.js      loci, meiosis, mutation, founders
js/species.js     species registry, census, speciation detection
js/analytics.js   time series, selection, heritability, population genetics
js/render.js      WebGL 2 voxel renderer with water optics
js/ui.js          panels, charts, lenses, parameters
js/params.js      164 parameters and scenario presets
js/rng.js         seeded RNG
js/showcase*.js   monitor showcase: camera director and stats rail
js/persist.js     save/restore of the whole simulation (IndexedDB and portable JSON)
js/keeper.js      restocks a founding lineage that falls below 3 fish
kiosk/            engine, local server, kiosk session and services
tools/            headless runners, diagnostics, browser tests, monitor helpers
```
