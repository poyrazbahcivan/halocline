# Halocline lab notebook

Every experiment, trial, test and fix attempt, in order, **including the ones that failed**. One entry per attempt.
Numbers are the measured ones. Nothing is deleted or rewritten later: if an entry turns out wrong, a later entry says so.

Format: **Question**: what we wanted to know or fix. **Method**: what was run (tool, snapshot, days, seeds, controls).
**Result**: the numbers. **Verdict**: PASS / FAIL / PARTIAL / BUG FOUND / ABANDONED. **Next**: what it led to (commit, entry).


Rule for every agent (Claude, Codex, Antigravity): write the entry when the result is in, before moving on, whether it worked or not.

---

## 2026-12-05

**1. v1 population collapse.** Question: why did the first tank die out? Method: inspection of v1 dynamics. Result: juveniles could not feed, maturation was a hard size gate, mate cues were missing, a predator separation bug existed, interference was missing; sizeMort set to 0.004. Verdict: BUG FOUND (several), fixed. Next: commit 97d5c93.

**2. v1 breeding stall around day 50-70.** Observed in early runs and noted as open for M0. Verdict: open at the time, overtaken by the v2 rebuild.

**3. Monitor glitches (blocky, white rectangles).** Question: GPU or simulation? Result: iGPU overload (13 fps, adaptive scale at 50 %), plus a real simulation bug: deposits written into rock-interior cells (cellAt 8-cell search), which leaked mass and showed as white rectangles. Verdict: BUG FOUND, fixed; 30 fps at 85 % scale, 0 hitches.

**4. M1 developmental genome sandbox.** Method: sandbox evolution with the new genome. Result: fish evolved into armoured walkers and sessile filter feeders. Verdict: PASS (qualitative). Commits bf0b9d6, 3b48c17.

**5. Engine speed with attention-limited sensing.** Result: 16 -> 96 sim-days/hour. Verdict: PASS.

**6. Nutrient drift.** Observation: NO3 ~100 µM and PO4 ~9 µM rising in the live tank. Verdict: problem logged, led to the M2 ledger (entry 10).

**7. Filter feeders vs a phytoplankton bloom.** Result: bloom cleared in about 4 days (chl 31 -> 0.2). Verdict: PASS.

**8. M3 herbivore-removal acceptance, first try.** Question: does removing grazers let turf take over? Result: no difference; turf respiration and sloughing were too high for turf to regrow at low nutrients. Verdict: **FAIL**. Next: entry 9.

## 2026-12-06

**9. M3 retry and M4 heatwave acceptance.** Method: M3 with turf respiration 0.03 and slough 0.02 (literature range); also found corals and sponges "grazing" turf (bug). M4: +3 °C for 14 d from the live save (`tools/m4-heatwave.mjs`). Result: M3 grazer removal now gives +15 points of turf, and turf defence evolves away without grazers. M4 survival by thermal-tolerance third 26 / 56 / 64 %, peak bleaching 76 / 85 / 21 %, host mean tolerance 26.39 -> 27.21 °C. Verdict: M4 PASS; M3 PARTIAL (reversal run unfinished at the time).

**10. M2 mass-balance ledger.** Method: `tools/m2-mass.mjs`, N and P over every pool, drift per engine phase. Result: about 15 leaks found (respiration stoichiometry, hatching, egestion, gut on death, plant recruits, epiphytes, shedding, bacterial and nitrifier stoichiometry, copepods, pump/UV, sump exchange, deposit clamps). Internal drift 0.885 % per 2 d -> about 0. Verdict: BUG FOUND x15, fixed. The 100-day acceptance run was stopped as obsolete when the biology changed.

**11. Engine speed (V8 dictionary mode).** Result: the save loader left objects in dictionary mode; fixed with one canonical animal shape, struct-of-arrays perception, fast hypot. 29 -> ~80 d/h at 520 animals, bit-identical digest. Verdict: PASS.

**12. Crawler starvation.** Result: juvenile snails and urchins starved because crawlers could not climb rock and targeted unreachable food. Verdict: BUG FOUND, fixed.

**13. E1 eye-evolution test, first scoring rule.** Result: 14/15 PASS, but the criterion was too loose (drifted founder organs counted as new). Verdict: **FAIL (test design)**. Next: entry 14.

**14. E1 rerun with a functional-novelty rule.** Result: blind-light 4/5 (eyes invented from nothing); drifter 4/5 and pump 3/5 only formally (gas-exchange organs, stronger holdfasts); the pump chamber never evolves; controls 0/15. Verdict: PARTIAL (eyes PASS, pump FAIL).

**15. P3 spectral light and odour bins, P4 physical vision (shadow).** Result: all checks PASS, digest unchanged. Verdict: PASS.

**16. 30-day organ-switch trial (arm 0 old vs arm 1 organs).** Result: 525 vs 520 animals, 17 species each; swim, walk, vision, armour within 3 %; filter feeding 32 % lower with organs (0.115 vs 0.170). Verdict: **FAIL on filter feeding**. Next: entry 17.

**17. Filter-feeding drop.** Result: founder FILT-id bug (tunicate and bivalve filters vanished after reloads), plus gill-raker calibration. After the fix the tank filter mean was identical at switch-over (0.175 vs 0.174). Verdict: BUG FOUND, fixed; organ switch went live at day 2646 (commit 956d82b).

**18. Suspension-feeder clearance.** Result: dry-mass error made clearance 5.6x too high. Verdict: BUG FOUND, fixed (056476e).

**19. Microbial loop calibration.** Result: bacteria at 13-65 µM C against reef values of 0.2-2. Recalibrated (bacKs 10, bacMu 4.5); suspension feeders eat bacteria and detritus; trial stable, ledger closed. Verdict: BUG FOUND, fixed (4f11616).

**20. P5 gate trial (heritable legacy gate g = 0.1, distillation neurons).** Result: 20 days stable. Verdict: PASS, live (1a2ff4a).

**21. CTRNN correction.** Result: corrected to Beer 1995 form (membrane leak, exact integration, tau in seconds). p5-ctrnn-check PASS, including a CPG oscillator. Verdict: PASS (9415bc7).

**22. Engine crash loop after the RAM upgrade.** Result: V8 heap OOM loading a 271 MB tank at 1536 MB. Heap cap raised (Poyraz's OK). Then save size 267 -> 109 MB via copy-on-write genes (4.3k brooded eggs each held a full genome). Verdict: BUG FOUND, fixed.

**23. Population ceiling at 520.** Question: why did shrimp and worms hold ~85 % of animals? Result: the 520 cap discarded every hatchling while full, so recruitment was a lottery weighted by egg output. Cap 3000: the trial regulates by food at ~2000-2300. Verdict: BUG FOUND (artefact of the cap), fixed.

**24. P5 g=1 vs control gate trial.** Result: matched over 3 d (2990 vs 2992 animals); stopped early because the CPU hit 92 °C with 3 parallel trials. Verdict: PARTIAL (no difference; underpowered). Rule adopted: one background trial at a time.

**25. Rail classified shrimp as fish.** Result: an evolution result, not a bug: ~1700 of 2000 Lysmatella had lost antennae and ~540 had lost walking legs. Classifier now uses cuticle armour. Verdict: finding.

**26. Multi-thread engine benchmark at 3000 animals.** Result: W=1 12.7 d/h, W=3 13.8, W=5 12.1; flat profile. Verdict: FAIL (no worthwhile speed-up); the engine stays single-threaded.

**27. Live crash, days 2904-2920 (3000 -> 312).** Method: reproduced from pre-space-2903 with the old code and with stings/space off. Result: ecological, not code: mass starvation of a shrimp and worm cohort at the cap; ZOO ~1 µM C, chl ~0. Verdict: finding (the first food-limited bust).

## 2026-12-07

**28. Ectoparasite explosion (live).** Result: larval pool 2.1M at day 2997; Lysmatella 1190 -> 111. Cause: unlimited attachment per host. Fix: attachment sites scale with body surface, armour resists, MHC heterozygosity speeds rejection. Verdict: BUG FOUND, fixed live (cc47af1).

**29. bal1/bal2: balance code trial (evolving pathogens, soil Janzen-Connell, focus gene, buoyant eggs), 20 d from day-02970.** Result at day 15: a pathogen swept Lysmatella (1717 -> 294) and evenness rose (H 1.16 -> 1.53), but total animals fell 2988 -> 955 and births stopped around day 12. Verdict: **FAIL**, not shipped.

**30. A/B on deposit-feeder digestion (fresh carbon only vs graded).** Note: the first A/B was invalid because `importSnapshot` resets every parameter, so the overrides were wiped; rerun with the overrides applied after the load. Result: fresh-only starved deposit feeders (Petrocarcinus reserves 0.70 -> 0.33 vs 0.91 -> 0.65 in 3 d). Verdict: FAIL for fresh-only; replaced by graded digestion (refractory carbon at 12 %; Lopez & Levinton 1987).

**31. 14-day full-code diagnostic (birth stall).** Result: Petrocarcinus declines under both rules; its juveniles eat only detritus, at ~40 % of Lysmatella's intake. Verdict: finding (detritus competition).

**32. Filter-feeder size cut-off.** Result: contradicted its own mesh size and drove phytoplankton cell size to its 1 µm floor in 4 days. Verdict: BUG FOUND, fixed.

**33. Hypoxia deaths, first fix (o2Escape reflex, o2Forage).** Result: escape had been gated by the explore drive; foraging ignored O2 at the food. Little effect at first. Verdict: PARTIAL. Next: entries 35-36.

**34. Pathogen host jumps.** Result: used a genome distance that saturates between founders (a crab was as close as a coral to a shrimp). Rescaled by real divergence times (pathPhyloT 80 My). Verdict: BUG FOUND, fixed.

**35. bal3 (stopped at day 8).** Result: H 1.30 -> 1.23, top species 53 -> 49 %, but Petrocarcinus 108 -> 47 from the shrimp pathogen. Verdict: PARTIAL.

**36. bal4 (all fixes so far).** Result: still drifted to Lysmatella 69 % by day 12. Root causes: (1) hypoxia victims pinned in 3-6 cm anoxic pockets at the rock foot, because the O2 gradient was sampled 10 cm away (reading 0) and could point into sand; (2) the 2D grid sealed cave pockets (no lateral exchange). Fixes: body-scale, solid-aware gradient; zVent pocket ventilation. First zVent version (pairwise) drained the shared reference cell: **FAIL**, replaced by a row-pooled conservative exchange (relative error ~1e-9). Verdict: FAIL, then fixed.

**37. Predation gate.** Result: no predator could eat the dominant shrimp; the hard diet > 0.42 gate excluded gobies (0.40) and nereids (0.41). Replaced by a smooth predMin of 0.3; predator interference limited to rivals within strike range (it had cut nereid success to ~3 %). Verdict: BUG FOUND, fixed.

**38. bal5.** Superseded by bal6 with the same fixes plus the zVent revision. Verdict: ABANDONED (superseded).

**39. bal6 (all fixes).** Result over 12 d: commonest species 65 -> 56 %, hypoxia deaths -75 %, predation +55 %, no crash. Determinism W=1 = W=4. Verdict: **PASS**, live at day 3093.5 (422cf25).

**40. Live dashboard export crash.** Cause: the new phyESD series was missing from old analytics history. Verdict: BUG FOUND, fixed.

**41. Emergence queue emerge3 (E6 E5 E4 E3, 5 seeds, 150 d).** Result so far: E5 cleaning seed 1 PASS (55 cleaners vs 0 in control); E6 shelter seed 1 FAIL. Verdict: in progress.

**42. E2 communication and E8 territoriality smoke runs.** Result: E2 runs and records both conditions. E8's first smoke gave 40 176 contests in 0.4 d (no refractory period: the same pair fought every step), so a ~1.5 min refractory was added; rerun 11 046 contests, about 25 per resident-hour (damselfish field rates 10-60 chases/h). Verdict: FAIL, then PASS (tooling). Queued as halocline-emerge4.

**43. P8 life-history genes (batch, pld, settle).** Method: determinism W=1 vs W=4; 3-day trial from day-02970. Result: bit-identical (997279958380386.5); larvae drift and settle, 856 births, no crash. Verdict: PASS (6635a30).

**44. Super-individuals: mass balance and ceiling losses.** Method: `m2-mass` 1 d from day-02970 with maxFish 2400, super-individuals on vs off. First version: 91 merges, 18 super-agents, but 241 hatchlings still lost to the ceiling per day: **FAIL on losses** (clutches with no sibling agent). Added a fallback (a same-species juvenile nearby when full): 330 merges, 2640 animals in 2358 agents, losses 2/day. Ledger INTERNAL N 0.007 % on vs 0.006 % off; biota.step identical. Verdict: PASS, live (3d902ec).

**45. DEB invariants (Beverton-Holt).** Method: saved trial tank, catch curves. Result: Lmat/Linf 0.41 / 0.65 / 0.37, Z*Tmat 1.21 / 0.85 / 1.09 (Lysmatella, Nereidella, Halocora). Literature: 0.5-0.8 in fish (lower in caridean shrimp); Z*Tmat ~1-2. Verdict: PASS (low edge).

**46. Live epizootic, days 3095-3106.** Observation: waterborne pathogen field 0 -> 70 after the tank sat packed at the 3000 ceiling; animals 3000 -> ~1400; disease deaths mostly Nereidella (208 in 3 d), Lysmatella (73), Halocora (66). Not keeper-triggered. Verdict: finding (density-dependent epizootic); being watched for extinctions.

**47. Clonal fragmentation (colonies), 3-day test.** In progress.

**47 (update). Clonal fragmentation, 3-day test.** Stopped before a result: the CPU package hit 93 °C with the engine, the emergence queue and this test running together (breaks the one-trial rule). Verdict: ABANDONED (thermal), to be rerun when the CPU allows. Code in the working tree, not committed, not live.

**48. Live epizootic, day 3111 check.** Result: animals ~1000 (from 3000 at day 3096). Disease deaths fell from ~370 to ~57 per 3 days, but the pathogen field is still rising (68 -> 76). Lysmatella 598, Nereidella 207, Halocora 103, Petrocarcinus 24; sessile species also losing 1-3 each to disease from populations of 3-10. Verdict: finding; the epidemic is waning, and the small sessile populations are at extinction risk.

**49. Observatory 3: Lab view and Life-history panel.** Question: can the Observatory show the experiment record and the P8 life-history state? Method: `js/lab-export.js` (data/lab.json at every engine save: emergence curves test vs control per seed, verdicts from the new shared `tools/emerge/rules.mjs`, the parsed notebook), Life-history panel and counters in `js/dash-export.js`; headless Playwright screenshots of a test site built from the live tank. Result: first render had a stretched seed marker (the class `p` collided with the panel class `.p`), fixed by renaming; score.mjs output unchanged after the refactor (E5 1/1, E6 0/1). Deployed with an engine restart at day 3119.9 (backup `data/archive/tank-pre-observatory3-*.json`; the uncommitted clonal code was stashed during the restart so it did not go live). Verdict: PASS (e8e4308).

**50. Recruitment blackout during the epizootic, day 3121.** Question: why does the tank keep shrinking (1000 -> 571) while disease deaths fall? Method: `diagnose-breeding.mjs` plus scratch scripts on a copy of the live tank at day 3120.7, run on committed code (worktree at HEAD). Result: 101 spawnings in 2 simulated days, **0 births**; eggs 418 -> 466. Egg hazard is 0.04/d base + 0.02/d per pathogen unit; the waterborne field is at 73 units (it peaked at ~160; the Observatory's warning band is 0.5), giving 1.47/d, so survival through the 5.2-day development is 0.04 % against 81 % in clean water. Adults face the same per-unit exposure (pathBeta 0.02) and are infected within about a day, so the egg term is consistent with the adult one (linear-in-dose exposure, the standard exponential dose-response). The field is decaying (half-life ~3 d as hosts recover); recruitment should return to ~45 % egg survival once it falls below ~7 units, about 10 days. UV steriliser is off by design (wild-reef model). Verdict: finding (an emergent recruitment failure, not a bug); no intervention in the live tank. Next: watch the 3-7-animal species for extinction; consider exporting egg survival to the Observatory.

**51. Clonal fragmentation, 5-day test at the default rate.** Method: `clon.mjs` on the day-3121 tank copy, working-tree code, 5 days. Result: 0 ramets. Expected at the default rate: ~30 eligible colonies x 0.03 x 0.3 per day x 5 d = ~1.4, so P(0) = ~0.25. Verdict: PARTIAL (underpowered: the code path was not exercised). Next: entry 52.

**52. Clonal fragmentation, functional test.** Method: same tank, `PSET fragRate=3`, 2 days. Result: 41 sessile colonies (30 above fragMin, 36 with reserve over half); 35 ramets alive after 2 d, 9 lost for lack of space; acropora 6 -> 17, sponge 6 -> 12, zoanthid 5 -> 15, anemone 3 -> 8; ramets carry `genet`. Verdict: PASS.

**53. Clonal fragmentation, mass balance and determinism.** Method: `m2-mass.mjs` 2 d on the day-3121 tank with fragRate 3; `m1c-check.mjs day-02970` at W=1 and W=4. Result: INTERNAL N 0.258 (0.007 %), P 0.0159 (0.005 %), same as baseline; W=1 = W=4, state 210168135839918 (new golden, the new locus changes the stream). Verdict: PASS. Next: commit, then live with a backup.

**54. Live collapse, days 3118-3231, and its cause.** Question: why did the live tank fall from 712 animals (day 3118) to 79 (day 3220), with every evolved lineage lost and the keeper restocking founders (generation 0)? Method: engine log, dash series, `strload.mjs` on the day-3090/3100/3110 archives (committed code). Result: the waterborne pathogen field kept rising after the hosts were gone (PATH 141 at day 3137, 232 at 3162, 370 at 3199, 413 at 3218; sediment sulfide 0 -> 620 from carcasses). The day-3090 archive had 0 infections and PATH 0; day 3100 had 566 infected, **261 of them with the generic waterborne pathogen** and no strain. Only the UI outbreak button seeds that pathogen, but `updateCorpses` makes any carcass with `infected` shed it (`pathShed x M x 3`), and carcasses of hosts killed by the host-specific contact strains (balance work, entry 29 on) carried `infected = 1`. So the density-driven contact-strain epidemic at day 3095 converted its dead into a universal, host-unspecific waterborne pathogen: it infects every species, including 100-130 g corals that shed in proportion to mass, and kills eggs at 0.02/d per unit, which stopped recruitment (entry 50) and kept the field self-sustaining while the keeper's naive restocks fed it. Verdict: **BUG FOUND**. Entry 50's verdict ("finding, not a bug; no intervention") was wrong: the dose-response was consistent, but the source of the field was a bug. Entry 48's "waning" read was also wrong: the field was decaying between pulses, not ending. Fix: a carcass leaks the generic pathogen only if the host carried the generic pathogen (`infected && !strain`). Next: replay from day 3090 with the fix (entry 55), then decide the live tank.

**55. Fix verification and live restore.** Method: a 15-day replay from day-03090 with the fix was started but ran at ~2-3 d/h (3000 animals, CPU throttling at 95 °C) and was stopped after ~30 min (ABANDONED for time). The fix is verifiable by construction: at day 3090 PATH = 0 and no host carries the generic pathogen; after the fix the generic field's only sources are generic infections and the UI outbreak button, so it stays at exactly 0. Determinism W=1 = W=4, digest 210168135839918 (unchanged). Decision: restore the live tank to the day-03090 archive (pre-epidemic, evolved lineages intact, generation ~67) with the fix, and let the live engine answer the open question, whether the host-specific contact-strain epidemic alone crashes a 3000-animal tank. Collapsed tank kept as `data/archive/tank-collapsed-day3250-*.json`. Verdict: fix PASS (by construction + determinism); replay ABANDONED. Next: watch PATH (must stay 0), strain epidemic, births.

**56. M8 founder radiation, generation and body check.** Question: can the tank be founded with about 200 lineages whose differences are expressed in organ genes? Method: `js/evo/radiation.js` (behind `P.radiation`, default 0) generates relatives of each of the 17 templates: 30 % congeneric (5-20 My) / 70 % confamilial (20-80 My, new genus), size +-0.4 log10 (sd) with allometric life history (ageMat ~ M^0.25, senescence ~ M^-0.25, egg energy ~ M^0.2), niche, behaviour, life-history genes and colour morph redrawn around the template, body-builder parameters perturbed, plus a fixed per-lineage shift of every organ-gene parameter. `tools/m8-radiation.mjs` grows every lineage. First pass: all 202 bodies grew with finite capabilities, but 3 fanworm relatives turned mobile and 2 gained symbionts, and the +-1 log10 mass range made 2.4 kg brain corals. Fix: a relative must keep its clade's way of life (sessile/mobile, symbiotic or not; redrawn otherwise) and mass is limited to +-0.8. Second pass: 202 lineages, 156 genera, all bodies finite, way of life kept (the fanworm template itself straddles the sessile threshold, 0.48-0.56 across individuals, so individual draws can flip: pre-existing). founderKey now maps by full name (congeners share a genus); the keeper restocks only the 17 templates. Determinism with radiation off: digest 210168135839918 unchanged. Verdict: PASS (generation). Next: 20-day founding run (entry 57).

**57. M9 2.5D world: three coupled water sections (build and conservation).** Question: can the single x-y water slice become lagoon / crest / back reef sections without breaking mass balance or the existing tank? Profile first (day-3090 tank, 3000 animals): biota.step 74 %, biota.bioStep 25 %, the whole environment under 1 %, so several water slices cost almost nothing in CPU. Method (`P.sections`, default 1; design in docs/M9-PLAN.md): one Environment per section with its own terrain cross-section; per-section cell volume and surface areas; sump, pumps, heater, skimmer and refugium only in the back (equipment) section with the whole tank's turnover; neighbour sections exchange every scalar and momentum by lateral eddy diffusion (P.secKh = 3e-4 m2/s, pairwise equal-volume relaxation); the return jet reaches the crest at 0.7 and the lagoon at 0.4. Section rock comes from the 3D rock relief the renderer draws (front/back faces; a section is rock where the rock spans >= 40 % of its depth). Biota.envOf(z) routes every animal, egg, larva, plant, pellet, corpse and fragment; animals cross sections only through open water. First attempt placed the rock with a guessed +-0.15 m band: it put the rock in the back section while animals cling to the front face at z 0.35-0.45 (crest), so face-dwellers lived in a rockless section. Replaced by the 3D extent (lagoon 0 rock cells, crest 495, back reef 284). Second problem: the mass ledger showed env.pump +4.4 mmol N over 3 d with S = 3 (S = 1: 0.000); the return-jet mixing fraction q w / VC hits its 0.9 clamp with 1/3-volume cells, which breaks the exact closure. Fix: a pump sub-step cap for S > 1 (146 of 400 sub-steps at 600 s, full turnover kept). Results: exchange step error 0; S = 3 INTERNAL non-conservation over 3 d N 0.010 % / P 0.002 % (S = 1 0.009 % / 0.008 %); 0 animals inside rock; snapshot round trip rebuilds the section terrain from the seed; S = 1 digest 210168135839918 unchanged at every stage. At founding the sections already differ: flow 0.34 / 0.86 / 2.24 cm/s, coralline cover 2 / 21 / 19 %, plants only in lagoon and crest. Verdict: PASS (build, conservation). Next: 60-day habitat-structure acceptance (entry 58).

**58. M9 forcing cycles: lunar moonlight and storms.** Question: can the tank get the two natural forcings it lacked (moonlight was constant although corals already spawn by lunar phase; no physical disturbance) without breaking mass balance? Method (all off by default): `P.lunarLight` scales moonlight by (1 - cos 2 pi phase)/2 over 29.53 d, full at day 14.8, so spawning (nights 16-19) follows full moon. `P.stormEvery` (exponential intervals, `stormDur`): the jet surges `stormSurge` x in every section, `stormResusp` d^-1 of the labile sediment returns to the bed water as detritus (mmol-exact: SOC mmol m^-2 x bed area), and clonal colonies above the minimum size break at `stormBreak` x clonal d^-1 whether fed or not (breakage is the main source of coral fragments; Highsmith 1982); fragments reattach or die as in budding. A unit slip was caught before testing (deposits are mmol, not uM). Results, S = 3 fresh tank, storm every 2 d: a 17 h storm raised mean flow 0.82 -> 1.73 cm/s, detritus 29 -> 46 uM and kd 0.10 -> 0.21 m^-1, then decayed; no breakage yet (young colonies below fragMin). Ledger with storms every day and lunar light, 3 d: INTERNAL N 0.016 % / P 0.008 %, unattributed 0.000. S = 1 digest unchanged. Verdict: PASS (mechanics, conservation). Open: whether storm disturbance raises coexistence (intermediate disturbance) is a test for a long run.

## 2026-12-18

**59. P9 electroreception (ampullary organs), build and gating.** Question: can the last master-plan sense be added so that evolution, not a template, decides who has it, without changing the existing tank? Method: new organ input port ELE.field (slot 11, appended after MEC.touch so old port refs are unchanged), live only on an organ carrying both hair-cell (MEC) and jelly-gland (GLA) tissue and only with `P.electroOn` (default 0). Physics: every neighbour in the perception scan contributes a DC bioelectric dipole field E = (V0/a)(a/d)³, V0 = 100 µV at the body surface (Kalmijn 1974; Bedore & Kajiura 2013), a = 0.1 L; receptor threshold 5 nV/cm = 5e-7 V/m (Kalmijn 1982), scaled by patch area like the lateral line; reading log10(1 + E/Eth)/3. The field ignores light and camouflage. The worker pool carries the new reading (stride 40 -> 41). Tests: `tools/p9-electro-test.mjs` 9/9 PASS (surface field = V0/a; 1/d³ fall-off; a 2 cm prey is detectable at about 27 cm, the tens-of-centimetres range measured for sharks; off = no port; MEC without GLA = no port; slot order; patch area lowers threshold); golden digest 438972670397300 unchanged at W=1 and W=4 (2560 steps, 2,699 animals; worker stride 41), and again at W=1 after the E11 control code was added. Census of the golden tank: 0 of 2,701 agents have an ampulla-capable organ (20,472 organ genes; 2,803 carry MEC, 1,920 carry GLA, never the same organ; best min(MEC, GLA) 0.0001). One "organ gained a tissue" mutation (genome.js) can create it, so the sense is reachable but not present. Verdict: PASS (build, gating, determinism); open: whether ampullae arise and spread with `electroOn` = 1. Next: an evolution run with `electroOn` in a copy of the tank once the CPU is free; then an emergence-style test (electroreceptive predators vs control in the dark).

**60. M11 literature validation, first comparison.** Question: do the tank's whole-system rates fall in the ranges measured on real reefs? Method: `tools/m11-validate.mjs` on a copy of the golden snapshot (day 4120, 2,713 animals). First attempt (5 days) was killed by my own 50-minute `timeout` before it printed (the tool reports only at the end; the big tank ran at about 3 sim-days/hour beside the other jobs): ABANDONED, no data. Second attempt: 2.01 days, 2,497 s wall. Result: gross primary production 1.06 g C m⁻² d⁻¹ (range 1-20: PASS, at the sand/rubble end); net community production -2.54 g C m⁻² d⁻¹ (range -1 to 1: FAIL) and GPP:R 0.29 (0.7-1.3: FAIL), because animal respiration (1,166 mmol C over the window) is more than twice all photosynthesis (479 mmol C; plants 281, benthos 163, symbionts 35, phytoplankton 0) and the deficit is covered by the keeper's food; biogenic calcification 0.18 kg CaCO₃ m⁻² yr⁻¹ per planform (range 1-3: FAIL) with corals covering 2.1 % of the floor (216 colonies; animal calcification 0.06 per planform is about 2.9 per coral footprint, below the ~10 of continuous coral); living species 17 (target 150 after 2 sim-years: FAIL, a target for the radiation tank); mobile invertebrate P:B 9.4 yr⁻¹ and all-animal P:B 2.9 yr⁻¹ in range (INFO, ranges not verified); turf net P:B 0.02 d⁻¹, just below 0.03-0.3. Verdict: PARTIAL. The model behaves like a heavily stocked, fed aquarium, not a reef flat: heterotrophic, eutrophic (consistent with NO3 ~200 µM and phytoplankton at its floor), low coral cover. Next: test the stocking hypothesis (a run at half the animal ceiling should raise GPP:R), raise coral cover in the v3 tank, read the primary P:B papers before quoting them.
