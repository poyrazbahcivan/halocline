# Halocline open dataset (snapshot of 2026-12-19)

Census, water chemistry, lineage traits and the full lab record of the real Halocline tank, an evolving reef ecosystem
simulated from physics, chemistry and genomes (hc.poyraz.us). Regenerate with `node tools/dataset-export.mjs`.

## Files
| File | Rows | Content |
|---|---|---|
| census.csv | 360 | agents per lineage at each census, day 3034 to 4157 |
| chemistry.csv | 479 | water chemistry and community totals over the same period |
| lineages.csv | 17 | traits of each living lineage at the last save |
| lab-notebook.csv | 71 | all 70 lab notebook entries, failures included (rows with is_update = 1 are later updates to an entry) |
| tests.csv | 9 | the preregistered emergence tests and their current verdicts |
| founding.csv | 267 | M8 founding experiments with 202 lineages: daily animals, lineages alive and dissolved O2 under each founding rule, including the one that went extinct (lab notebook 63-66; blank where not logged: the first rule's run logged every 5 days without O2) |

Lineage ids: 1 = Halocora prima; 2 = Psammogobius fulvus; 3 = Lucidraco ferox; 4 = Petrocarcinus rubens; 5 = Lysmatella pellucida; 7 = Nereidella flammea; 8 = Actinella viridis; 9 = Diadematella nigra; 10 = Acroporella ramosa; 11 = Platygyrella cerebra; 12 = Spongiella aurantia; 13 = Sabellina pavonia; 14 = Sarcophytella lobata; 15 = Palythoella viridis; 16 = Phallusiella mamillata; 17 = Pteriella margarita; 18 = Cerithella fusca (restocked).

## Chemistry columns
| Column | Meaning | Unit |
|---|---|---|
| T | Temperature | °C |
| S | Salinity | psu |
| O2 | Dissolved O₂ | µM |
| O2sat | O₂ saturation | % |
| pH | pH (total scale) |  |
| TA | Total alkalinity | µeq/kg |
| DIC | DIC | µmol/kg |
| pCO2 | pCO₂ | µatm |
| omega | Ω aragonite |  |
| NH4 | Total ammonia | µM |
| NH3 | Un-ionised NH₃ | µM |
| NO2 | Nitrite | µM |
| NO3 | Nitrate | µM |
| PO4 | Phosphate | µM |
| chl | Chlorophyll-a | mg/m³ |
| DOC | DOC | µM |
| DET | Detritus POC | µM |
| ZOO | Zooplankton | µM C |
| BAC | Bacterioplankton | µM C |
| PATH | Pathogen load | units |
| bedO2 | O₂ at the bed | µM |
| minO2 | Minimum O₂ | µM |
| bedPAR | PAR at the bed | µmol/m²/s |
| RPD | Redox discontinuity | m |
| SOC | Sediment org. C | mmol/m² |
| H2S | Sediment sulfide | mmol/m² |
| kd | Mean Kd(PAR) | 1/m |
| plantC | Macrophyte biomass | mol C |
| fishN | Fish abundance | ind. |
| fishB | Fish biomass | g |
| eggs | Eggs in tank |  |
| sumpAOB | Sump AOB biomass | µM C |
| TN | System total N | µM |
| TP | System total P | µM |
| phyESD | Phytoplankton cell size (evolving) | µm |

## Datasheet (after Gebru et al., "Datasheets for Datasets")
- **Motivation.** To let others study long-run eco-evolutionary dynamics in a mass-conserving simulated reef, and to
  check the claims made about Halocline.
- **Composition.** Simulation output only: no people, no personal data. Agents are simulated animals; large
  populations are represented by super-individuals, so `alive_members` (represented animals) exceeds `agents`.
- **Collection.** Written by the engine's observatory export at each save; the census thins older records, so the
  detailed census starts at day 3034. A collapse branch (days 3,118 to 3,220 of a discarded timeline) is
  absent because the tank was restored from its last healthy save (notebook entries 54 and 55).
- **Known issues.** Phytoplankton sits at its numerical floor (chl near 0) because filter feeding exceeds growth at
  this stocking; nitrate is eutrophic. Both are model outcomes, not data errors.
- **Uses.** Time-series analysis, community ecology metrics, teaching. Not a substitute for field data.
- **License.** CC BY-NC 4.0 (noncommercial use with credit). Credit "Halocline, Poyraz Bahcivan".
