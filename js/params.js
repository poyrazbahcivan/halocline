// Environmental and model parameter registry.
// Every entry is live-tunable from the Parameters panel. Units are SI or the
// conventional oceanographic unit (µM = µmol L-1 = mmol m-3).
// [key, group, label, unit, default, min, max, step, description]

const R = [
  // ---------------------------------------------------------------- Time
  ['chrono', 'Time & numerics', 'Biological time ratio', 'bio s / s', 720, 60, 2880, 10, 'Seconds of physiology, ecology and chemistry integrated per second of behaviour. Time-scale separation: locomotion runs in real time, metabolism and population processes on the accelerated clock. 720 means one simulated day per 120 s of behaviour.'],
  ['strikeKernel', 'Life history', 'Strike outcome from the interaction kernel', 'on/off', 1, 0, 1, 1, 'P6: capture probability from escape physics, gape fit (spines), confusion, armour vs crushing and chemical defence (js/evo/interact.js). Off: the earlier lumped formula.'],
  ['strikeK', 'Life history', 'Strike kernel calibration', 'x', 0.42, 0.05, 2, 0.01, 'Single constant matching the kernel\'s mean strike success to the earlier formula at the switch (tools/p6-shadow.mjs, 132 strikes, 2026-12-06).'],
  ['gateForce', 'Genetics & evolution', 'Legacy-gate override (experiment)', 'g', -1, -1, 1, 0.05, 'Experiments only: -1 uses each animal\'s inherited gate gene; 0..1 forces the share of steering done by the evolved physical controller for every organ-genome animal (P5 acceptance test).'],
  ['brainFrac', 'Physiology', 'Brain share of standard metabolism', 'fraction', 0.025, 0, 0.3, 0.005, 'Energy a lineage\'s founding brain uses, as a fraction of standard metabolic rate (teleosts ~2-3 %; Nilsson 1996). Larger or more active evolved brains cost proportionally more (organ genomes).'],
  ['maxFish', 'Time & numerics', 'Computational population ceiling', 'ind.', 3000, 120, 5000, 10, 'Hard cap kept only as a safety valve. At 520 (until 2026-12-06) the full tank discarded every hatchling while full, so births became a lottery won by the most fecund brooders (shrimp, polychaetes) and fish persisted only by restocking. Lifted, the copy grew 520 -> 2352 in 12 days and the live tank reached 3000: food alone does not regulate it; predation was broken until 2026-12-06 (fixed).'],
  ['kTurb', 'Time & numerics', 'Turbulent diffusivity', 'm² s⁻¹', 1.5e-3, 5e-5, 8e-3, 5e-5, 'Effective eddy diffusivity for dissolved and suspended scalars, applied on the biological clock. Sets how fast gradients (night-time hypoxia near the bed, thermal plumes) are erased.'],

  // ---------------------------------------------------------------- Hydrodynamics
  ['pumpOn', 'Hydrodynamics', 'Circulation pump', 'on/off', 1, 0, 1, 1, 'Return pump of the sump. Drives the surface jet that ventilates the tank and feeds the filter.'],
  ['pumpVel', 'Hydrodynamics', 'Jet outlet velocity', 'm s⁻¹', 0.24, 0, 0.7, 0.01, 'Velocity imposed at the return nozzle (momentum source in the Navier–Stokes solver).'],
  ['pumpAngle', 'Hydrodynamics', 'Jet angle', 'deg', -9, -45, 20, 1, 'Nozzle elevation. Negative values aim downward into the water column.'],
  ['airRate', 'Hydrodynamics', 'Airstone gas flow', 'L min⁻¹', 0.9, 0, 4, 0.05, 'Air injected at the diffuser. Drives a bubble plume (buoyant upwelling) and bubble–water gas transfer.'],
  ['nuEddy', 'Hydrodynamics', 'Eddy viscosity', 'm² s⁻¹', 3e-4, 1e-6, 5e-3, 1e-5, 'Turbulent momentum diffusivity of the resolved flow (sub-grid closure).'],
  ['vortConf', 'Hydrodynamics', 'Vorticity confinement', '–', 0.35, 0, 2, 0.05, 'Re-injects small-scale vorticity lost to numerical dissipation of the semi-Lagrangian scheme (Fedkiw et al. 2001).'],
  ['alphaT', 'Hydrodynamics', 'Thermal expansion coefficient', 'K⁻¹', 2.97e-4, 0, 6e-4, 1e-5, 'Linear equation of state, α in ρ = ρ₀[1 − α(T − T₀) + β(S − S₀)]. Seawater at 25 °C, 35 psu ≈ 3.0×10⁻⁴.'],
  ['betaS', 'Hydrodynamics', 'Haline contraction coefficient', 'psu⁻¹', 7.5e-4, 0, 1.5e-3, 1e-5, 'Linear equation of state, β. Evaporation-concentrated surface water sinks.'],
  ['filterTurnover', 'Hydrodynamics', 'Sump turnover', 'tank vol h⁻¹', 3, 0, 15, 0.25, 'Flow through the external filter, in tank volumes per hour.'],
  ['filterVol', 'Hydrodynamics', 'Sump volume', 'm³', 0.12, 0.02, 0.5, 0.01, 'Water volume of the filter compartment (well-mixed reactor).'],
  ['mediaArea', 'Hydrodynamics', 'Biomedia specific surface', 'm² m⁻³', 900, 0, 3000, 25, 'Colonisable area of the bio-media. Sets the nitrifier carrying capacity of the filter.'],
  ['wallBiofilm', 'Hydrodynamics', 'Wall / rock colonisable fraction', '–', 0.7, 0, 2, 0.05, 'Relative biofilm capacity of glass, rock and sand interfaces inside the tank.'],

  // ---------------------------------------------------------------- Thermal
  ['heaterOn', 'Thermal', 'Heater', 'on/off', 1, 0, 1, 1, 'Thermostatic immersion heater.'],
  ['heaterSet', 'Thermal', 'Heater set-point', '°C', 25.5, 15, 32, 0.1, 'Thermostat target measured at the sensor next to the heater.'],
  ['heaterW', 'Thermal', 'Heater power', 'W', 500, 0, 3000, 25, 'Electrical power while switched on (100 % converted to heat).'],
  ['heaterHyst', 'Thermal', 'Thermostat hysteresis', 'K', 0.25, 0.05, 2, 0.05, 'Dead band of the bang-bang controller.'],
  ['roomT', 'Thermal', 'Room temperature (mean)', '°C', 21.5, 5, 38, 0.5, 'Mean air temperature around the tank.'],
  ['roomSwing', 'Thermal', 'Room diel amplitude', 'K', 2.5, 0, 12, 0.25, 'Half-amplitude of the sinusoidal daily air temperature cycle (peak 15:00).'],
  ['glassU', 'Thermal', 'Glass heat-transfer coefficient', 'W m⁻² K⁻¹', 4, 0.5, 15, 0.1, 'Overall U-value of the glass walls (convective films + glass conduction).'],
  ['lampW', 'Thermal', 'Lamp electrical power', 'W', 400, 0, 1500, 10, 'Luminaire power while lit.'],
  ['lampHeat', 'Thermal', 'Lamp heat fraction', '–', 0.35, 0, 1, 0.01, 'Fraction of lamp power absorbed by the water column as heat.'],
  ['evapRate', 'Thermal', 'Evaporation rate', 'mm d⁻¹', 3, 0, 15, 0.1, 'Surface evaporation at 25 °C water, scaled by the water–air temperature difference. Removes latent heat (2.45 MJ kg⁻¹) and concentrates salts.'],
  ['ato', 'Thermal', 'Automatic top-off', 'on/off', 1, 0, 1, 1, 'Replaces evaporated water with fresh water. Off: salinity creeps upward.'],
  ['chillerOn', 'Thermal', 'Chiller', 'on/off', 1, 0, 1, 1, 'Thermostatic chiller on the sump return.'],
  ['chillerSet', 'Thermal', 'Chiller set-point', '°C', 27.5, 18, 34, 0.1, 'Chiller switches on above this temperature.'],
  ['chillerW', 'Thermal', 'Chiller capacity', 'W', 500, 0, 2000, 25, 'Heat removal rate while running.'],

  // ---------------------------------------------------------------- Light & optics
  ['lampPAR', 'Light & optics', 'Surface PAR at noon', 'µmol m⁻² s⁻¹', 650, 0, 2000, 10, 'Photosynthetically active photon flux just below the surface at full intensity.'],
  ['photoperiod', 'Light & optics', 'Photoperiod', 'h', 10, 0, 24, 0.25, 'Hours from start of sunrise ramp to end of sunset ramp.'],
  ['lightsOn', 'Light & optics', 'Lights-on time', 'h', 9, 0, 23.75, 0.25, 'Clock time at which the sunrise ramp starts.'],
  ['ramp', 'Light & optics', 'Sunrise / sunset ramp', 'h', 1.5, 0, 5, 0.25, 'Duration of the cosine ramps.'],
  ['refugPAR', 'Light & optics', 'Refugium PAR', 'µmol m⁻² s⁻¹', 160, 0, 600, 5, 'Light over the sump refugium, run on a reverse photoperiod (stabilises night pH, breeds copepods out of reach of fish).'],
  ['refugN', 'Light & optics', 'Refugium macroalgal N export', 'mmol N d⁻¹', 8, 0, 60, 0.5, 'Maximum DIN uptake of harvested Chaetomorpha in the lit refugium (Monod, half-saturation 2 µM; N:P 25). Removes nutrients from the system.'],
  ['refugCope', 'Zooplankton', 'Refugium copepod capacity', 'mmol C', 220, 0, 2000, 10, 'Carrying capacity of benthic harpacticoid copepods on the refugium algae; their nauplii seed the display tank.'],
  ['moonPAR', 'Light & optics', 'Moonlight PAR', 'µmol m⁻² s⁻¹', 0.4, 0, 5, 0.05, 'Night actinic light. Lets visual predators hunt at night.'],
  ['kWater', 'Light & optics', 'Pure-water PAR attenuation', 'm⁻¹', 0.035, 0, 0.5, 0.005, 'Kd of particle-free seawater over 400–700 nm.'],
  ['kChl', 'Light & optics', 'Chlorophyll-specific attenuation', 'm² mg⁻¹', 0.016, 0, 0.06, 0.001, 'Kd contribution per mg Chl-a m⁻³ (self-shading of blooms).'],
  ['kCDOM', 'Light & optics', 'CDOM attenuation per DOC', 'm⁻¹ µM⁻¹', 0.0012, 0, 0.01, 0.0001, 'Coloured dissolved organic matter (gelbstoff) absorption, per µM DOC.'],
  ['kDet', 'Light & optics', 'Particulate attenuation', 'm⁻¹ µM⁻¹', 0.0015, 0, 0.01, 0.0001, 'Detritus and bacterial turbidity, per µM organic carbon.'],
  ['kCanopy', 'Light & optics', 'Canopy extinction coefficient', 'm² m⁻²', 0.7, 0, 2, 0.05, 'Light extinction per unit leaf-area index of macrophyte canopies (Monsi–Saeki).'],
  ['lampCCT', 'Light & optics', 'Lamp colour temperature', 'K', 12000, 4000, 20000, 250, 'Correlated colour temperature of the luminaire. Changes the rendered spectrum.'],

  // ---------------------------------------------------------------- Gas & carbonate
  ['pCO2atm', 'Gas exchange & carbonate', 'Room-air pCO₂', 'µatm', 420, 180, 3000, 10, 'Partial pressure of CO₂ in the air above the tank. Indoor air often exceeds 800 µatm.'],
  ['kPiston', 'Gas exchange & carbonate', 'Gas transfer velocity', 'm d⁻¹', 3.5, 0, 20, 0.1, 'Air–water piston velocity at a calm surface (Liss & Merlivat regime).'],
  ['agitation', 'Gas exchange & carbonate', 'Surface agitation gain', 's m⁻¹', 18, 0, 60, 1, 'Enhancement of the piston velocity per m s⁻¹ of surface current.'],
  ['bubbleKLa', 'Gas exchange & carbonate', 'Bubble transfer coefficient', 'h⁻¹ (L min⁻¹)⁻¹', 2.5, 0, 10, 0.1, 'Volumetric mass-transfer coefficient inside the bubble plume per unit air flow.'],
  ['salSet', 'Gas exchange & carbonate', 'Make-up salinity', 'psu', 35, 20, 42, 0.1, 'Salinity of fresh salt mix used for water changes and the initial fill.'],
  ['taInit', 'Gas exchange & carbonate', 'Make-up total alkalinity', 'µeq kg⁻¹', 2400, 1200, 3600, 10, 'TA of fresh salt mix.'],
  ['dicInit', 'Gas exchange & carbonate', 'Make-up DIC', 'µmol kg⁻¹', 2080, 1000, 3200, 10, 'Dissolved inorganic carbon of fresh salt mix.'],
  ['alkDose', 'Gas exchange & carbonate', 'Alkalinity dosing', 'µeq kg⁻¹ d⁻¹', 40, 0, 200, 1, 'Continuous bicarbonate dosing (raises TA and DIC 1:1).'],
  ['calcif', 'Gas exchange & carbonate', 'Benthic calcification', 'mmol m⁻² d⁻¹', 4, 0, 40, 0.5, 'CaCO₃ precipitation by coralline algae on rock, scaled by Ω_arag − 1. Removes 2 TA : 1 DIC.'],

  // ---------------------------------------------------------------- Nitrogen & phosphorus
  ['aobMu', 'Nitrogen & phosphorus', 'AOB max growth', 'd⁻¹', 0.85, 0, 3, 0.01, 'Ammonia-oxidising bacteria (Nitrosomonas-like) maximum specific growth at 20 °C.'],
  ['aobKsN', 'Nitrogen & phosphorus', 'AOB half-saturation NH₄⁺', 'µM', 30, 1, 200, 1, 'Monod constant for total ammonia.'],
  ['aobKsO', 'Nitrogen & phosphorus', 'AOB half-saturation O₂', 'µM', 12, 1, 100, 1, 'Monod constant for oxygen.'],
  ['aobYield', 'Nitrogen & phosphorus', 'AOB yield', 'mol C mol⁻¹ N', 0.08, 0.01, 0.3, 0.005, 'Biomass carbon fixed per mol NH₄⁺ oxidised.'],
  ['nobMu', 'Nitrogen & phosphorus', 'NOB max growth', 'd⁻¹', 0.75, 0, 3, 0.01, 'Nitrite-oxidising bacteria (Nitrobacter/Nitrospira-like) maximum growth at 20 °C.'],
  ['nobKsN', 'Nitrogen & phosphorus', 'NOB half-saturation NO₂⁻', 'µM', 25, 1, 200, 1, 'Monod constant for nitrite.'],
  ['nobKsO', 'Nitrogen & phosphorus', 'NOB half-saturation O₂', 'µM', 25, 1, 100, 1, 'Monod constant for oxygen.'],
  ['nobYield', 'Nitrogen & phosphorus', 'NOB yield', 'mol C mol⁻¹ N', 0.03, 0.005, 0.2, 0.005, 'Biomass carbon fixed per mol NO₂⁻ oxidised.'],
  ['nitrDecay', 'Nitrogen & phosphorus', 'Nitrifier decay', 'd⁻¹', 0.04, 0, 0.5, 0.005, 'Endogenous decay of nitrifier biomass.'],
  ['nitrTheta', 'Nitrogen & phosphorus', 'Nitrifier temperature coefficient θ', '–', 1.072, 1, 1.15, 0.001, 'Rate multiplier per °C (θ^(T−20)).'],
  ['denitV', 'Nitrogen & phosphorus', 'Sediment denitrification velocity', 'm d⁻¹', 0.08, 0, 0.5, 0.01, 'Nitrate transfer velocity into the anoxic sediment layer (coastal sands 0.02-0.2 m/d).'],
  ['denitMax', 'Nitrogen & phosphorus', 'Sediment denitrification capacity', 'd⁻¹', 0.6, 0, 3, 0.05, 'First-order NO₃⁻ reduction coefficient in anoxic sediment, inhibited by O₂.'],
  ['denitKiO', 'Nitrogen & phosphorus', 'Denitrification O₂ inhibition', 'µM', 15, 1, 100, 1, 'Non-competitive inhibition constant for oxygen.'],
  ['poAdsorb', 'Nitrogen & phosphorus', 'PO₄³⁻ sorption to sediment', 'd⁻¹', 0.03, 0, 0.5, 0.005, 'Sorption to Fe-oxyhydroxides and carbonate surfaces under oxic conditions.'],
  ['pRelease', 'Nitrogen & phosphorus', 'Anoxic P release', 'd⁻¹', 0.08, 0, 1, 0.005, 'Desorption of the sediment P pool when the bed turns anoxic (internal loading).'],

  // ---------------------------------------------------------------- Microbial loop
  ['bacMu', 'Microbial loop', 'Heterotroph max uptake', 'd⁻¹', 4.5, 0, 10, 0.1, 'Maximum DOC uptake per unit bacterial carbon at 20 °C.'],
  ['bacKs', 'Microbial loop', 'Heterotroph half-saturation DOC', 'µM', 10, 1, 300, 1, 'Monod constant for labile DOC.'],
  ['bacBGE', 'Microbial loop', 'Bacterial growth efficiency', '–', 0.3, 0.05, 0.7, 0.01, 'Fraction of assimilated DOC converted to biomass; the rest is respired.'],
  ['bacMort', 'Microbial loop', 'Bacterial mortality (viral lysis)', 'd⁻¹', 0.25, 0, 2, 0.01, 'Lysis returns biomass to DOC and detritus.'],
  ['hydrolysis', 'Microbial loop', 'Detritus hydrolysis', 'd⁻¹', 0.2, 0, 2, 0.01, 'Extracellular-enzyme conversion of particulate to dissolved organic carbon.'],
  ['detSink', 'Microbial loop', 'Detritus settling velocity', 'm d⁻¹', 25, 0, 200, 1, 'Stokes settling of faecal pellets and aggregates.'],
  ['sedDecay', 'Microbial loop', 'Sediment mineralisation', 'd⁻¹', 0.06, 0, 0.5, 0.005, 'First-order decay of sediment organic carbon at 20 °C (oxidant cascade O₂ → NO₃⁻ → SO₄²⁻).'],
  ['sedBurial', 'Microbial loop', 'Refractory burial', 'd⁻¹', 0.004, 0, 0.05, 0.001, 'Permanent burial of sediment organic matter (with its N and P).'],
  ['dSed', 'Microbial loop', 'Sediment O₂ diffusivity', 'm² s⁻¹', 1e-9, 1e-10, 1e-8, 1e-10, 'Effective molecular diffusivity of O₂ in pore water (tortuosity-corrected). Sets the oxygen penetration depth.'],
  ['bioturb', 'Microbial loop', 'Bioirrigation factor', '–', 6, 1, 30, 0.5, 'Ratio of the visible redox discontinuity depth to the diffusive O₂ penetration depth.'],
  ['sulfOx', 'Microbial loop', 'Sulfide oxidation rate', 'd⁻¹', 4, 0, 20, 0.1, 'Chemolithotrophic and abiotic re-oxidation of sulfide at the oxic interface.'],

  // ---------------------------------------------------------------- Phytoplankton
  ['phyMu', 'Phytoplankton', 'Max growth at 20 °C', 'd⁻¹', 1.6, 0, 4, 0.05, 'Maximum specific growth rate.'],
  ['eppley', 'Phytoplankton', 'Eppley temperature factor', '°C⁻¹', 1.066, 1, 1.12, 0.001, 'μmax(T) = μ₂₀ · 1.066^(T−20) (Eppley 1972).'],
  ['phyAlpha', 'Phytoplankton', 'Initial P–I slope α', 'd⁻¹ (µmol m⁻² s⁻¹)⁻¹', 0.022, 0.001, 0.1, 0.001, 'Light-limited slope of the Platt (1980) photosynthesis–irradiance curve.'],
  ['phyBeta', 'Phytoplankton', 'Photoinhibition β', 'd⁻¹ (µmol m⁻² s⁻¹)⁻¹', 4e-4, 0, 0.004, 1e-4, 'Photoinhibition parameter of the Platt curve.'],
  ['phyKsN', 'Phytoplankton', 'Half-saturation DIN', 'µM', 0.8, 0.05, 10, 0.05, 'Monod constant for NH₄⁺ + NO₃⁻ (Liebig minimum with P).'],
  ['phyKsP', 'Phytoplankton', 'Half-saturation PO₄³⁻', 'µM', 0.06, 0.005, 1, 0.005, 'Monod constant for phosphate.'],
  ['phyResp', 'Phytoplankton', 'Basal respiration', 'd⁻¹', 0.06, 0, 0.5, 0.005, 'Maintenance respiration.'],
  ['phyMort', 'Phytoplankton', 'Non-grazing mortality', 'd⁻¹', 0.06, 0, 0.5, 0.005, 'Lysis and senescence to detritus.'],
  ['phySink', 'Phytoplankton', 'Sinking velocity', 'm d⁻¹', 0.2, 0, 10, 0.1, 'Passive settling of cells.'],
  ['chlC', 'Phytoplankton', 'Chl : C ratio', 'g g⁻¹', 0.02, 0.005, 0.06, 0.001, 'Used to convert carbon biomass to chlorophyll for optics.'],

  // ---------------------------------------------------------------- Macrophytes
  ['macMu', 'Macrophytes', 'Max growth', 'd⁻¹', 0.4, 0, 0.5, 0.005, 'Maximum relative growth of seagrass and macroalgae at 20 °C.'],
  ['macIk', 'Macrophytes', 'Light saturation Iₖ', 'µmol m⁻² s⁻¹', 180, 10, 800, 5, 'Onset of light saturation (tanh P–I curve, Jassby & Platt 1976).'],
  ['macKsN', 'Macrophytes', 'Half-saturation DIN', 'µM', 3, 0.1, 30, 0.1, 'Monod constant for inorganic nitrogen.'],
  ['macKsP', 'Macrophytes', 'Half-saturation PO₄³⁻', 'µM', 0.2, 0.01, 3, 0.01, 'Monod constant for phosphate.'],
  ['macResp', 'Macrophytes', 'Respiration', 'd⁻¹', 0.015, 0, 0.2, 0.001, 'Maintenance respiration of shoots.'],
  ['macLoss', 'Macrophytes', 'Leaf turnover', 'd⁻¹', 0.012, 0, 0.1, 0.001, 'Senescent leaf loss to detritus.'],
  ['macSpread', 'Macrophytes', 'Clonal recruitment', 'd⁻¹', 0.35, 0, 2, 0.01, 'Rhizome / holdfast recruitment probability per shoot at full condition.'],
  ['plantMut', 'Macrophytes', 'Trait mutation', 'sd', 0.04, 0, 0.2, 0.005, 'Standard deviation of new heritable variation per generation in each plant trait (0..1 scale).'],
  ['plantSex', 'Macrophytes', 'Sexual recruitment', 'fraction', 0.15, 0, 1, 0.01, 'Share of recruits that come from seeds or spores (outcrossed) instead of clonal spread.'],
  ['macEpi', 'Macrophytes', 'Epiphyte loading', '–', 1, 0, 4, 0.05, 'Strength of epiphytic algal fouling under high nutrients; shades leaves.'],

  // ---------------------------------------------------------------- Zooplankton
  ['zooG', 'Zooplankton', 'Max grazing', 'd⁻¹', 1.4, 0, 5, 0.05, 'Maximum specific ingestion of copepods at 20 °C.'],
  ['zooKs', 'Zooplankton', 'Half-saturation prey', 'µM C', 6, 0.5, 40, 0.5, 'Holling type III half-saturation (sigmoid functional response).'],
  ['zooAE', 'Zooplankton', 'Assimilation efficiency', '–', 0.7, 0.2, 0.95, 0.01, 'Fraction of ingestion assimilated; the rest becomes faecal pellets.'],
  ['zooNGE', 'Zooplankton', 'Net growth efficiency', '–', 0.45, 0.1, 0.8, 0.01, 'Fraction of assimilation converted to biomass.'],
  ['zooMort', 'Zooplankton', 'Quadratic mortality', '(µM C)⁻¹ d⁻¹', 0.02, 0, 0.2, 0.002, 'Density-dependent closure term.'],
  ['zooDVM', 'Zooplankton', 'Diel vertical migration', '–', 0.6, 0, 1, 0.05, 'Strength of light-avoidance migration (down by day, up at night).'],
  ['zooShear', 'Zooplankton', 'Pump-shear mortality', 'per pass', 0.03, 0, 0.5, 0.005, 'Fraction of copepods in sump water killed by the return pump per pass; adults largely avoid surface overflows, so the effective loss is small.'],
  ['zooPrefBac', 'Zooplankton', 'Preference for bacteria', '–', 0.4, 0, 1, 0.05, 'Relative preference for bacterioplankton versus phytoplankton.'],

  // ---------------------------------------------------------------- Benthos (turf, coralline algae, cyanobacterial mats)
  ['turfMu', 'Benthos', 'Turf max growth', 'd⁻¹', 1.0, 0, 3, 0.05, 'Maximum specific growth of filamentous algal turf at 20 °C (turfs turn over in days; Carpenter 1986).'],
  ['turfMax', 'Benthos', 'Turf standing-crop capacity', 'mmol C m⁻²', 600, 50, 3000, 10, 'Biomass at which turf fills its space (logistic ceiling).'],
  ['turfKsN', 'Benthos', 'Turf half-saturation DIN', 'µM', 1.0, 0.05, 10, 0.05, 'Monod constant for NH₄⁺ + NO₃⁻.'],
  ['turfKsP', 'Benthos', 'Turf half-saturation PO₄', 'µM', 0.08, 0.005, 1, 0.005, 'Monod constant for phosphate.'],
  ['turfIk', 'Benthos', 'Turf light half-saturation', 'µmol m⁻² s⁻¹', 150, 10, 800, 5, 'Hyperbolic P–I.'],
  ['turfResp', 'Benthos', 'Turf respiration', 'd⁻¹', 0.03, 0, 0.5, 0.005, 'Basal (maintenance) respiration of turf and mats at 20 °C; algal basal respiration is a few % of biomass per day, most respiration is tied to growth (already net in the growth rate).'],
  ['turfSlough', 'Benthos', 'Sloughing', 'd⁻¹', 0.02, 0, 0.5, 0.005, 'Loss of filaments and mat to detritus (fragmentation; grazing is separate).'],
  ['turfVd', 'Benthos', 'Defence trait variance', '–', 0.4, 0, 3, 0.05, 'Heritable variance of turf chemical defence; speed of adaptive change (Norberg et al. 2001).'],
  ['matMu', 'Benthos', 'Cyanobacterial mat growth', 'd⁻¹', 0.45, 0, 2, 0.05, 'Max growth of N-fixing benthic cyanobacteria (P- and light-limited, not N-limited).'],
  ['ccaMu', 'Benthos', 'Coralline lateral growth', 'd⁻¹', 0.03, 0, 0.3, 0.005, 'Lateral spread of crustose coralline algae into free space.'],
  ['ccaCalc', 'Benthos', 'Coralline calcification', 'mmol CaCO₃ m⁻² d⁻¹', 40, 0, 200, 1, 'At full cover and saturating light (≈ 1.5 kg CaCO₃ m⁻² yr⁻¹; Chisholm 2000).'],
  // ---------------------------------------------------------------- Forcing
  ['heatEvery', 'Forcing', 'Marine heatwave interval', 'days', 150, 0, 1000, 5, 'Mean days between heatwaves (0 = none). The thermostat targets drift up by the amplitude for the duration; bleaching and thermal selection follow.'],
  ['heatAmp', 'Forcing', 'Heatwave amplitude', '°C', 2.2, 0, 6, 0.1, 'Mean temperature rise during a heatwave.'],
  ['heatDur', 'Forcing', 'Heatwave duration', 'days', 14, 1, 60, 1, 'Mean duration.'],
  // ---------------------------------------------------------------- Photosymbiosis
  ['symbRate', 'Photosymbiosis', 'Symbiont translocation at saturation', 'J d⁻¹ g⁻¾ per unit', 60, 0, 300, 1, 'Energy symbionts pass to the host per unit of symbiont capacity (tentacle area × density) per g^¾ of host at saturating light. Symbiotic cnidarians receive most of their daily energy this way (Muscatine 1990).'],
  ['symbIk', 'Photosymbiosis', 'Symbiont light saturation', 'µmol m⁻² s⁻¹', 200, 20, 800, 5, 'Half-saturation irradiance of symbiont photosynthesis (hyperbolic P–I).'],
  // ---------------------------------------------------------------- Fish physiology
  ['b0', 'Fish physiology', 'SMR normalisation', 'mg O₂ h⁻¹', 0.35, 0.05, 1.5, 0.01, 'Standard metabolic rate of a 1 g fish at 20 °C. Scaled by M^¾ and the Boltzmann–Arrhenius factor (metabolic theory of ecology).'],
  ['Ea', 'Fish physiology', 'Activation energy', 'eV', 0.63, 0.2, 1.2, 0.01, 'E in exp(−E/kT); Gillooly et al. (2001) report ≈ 0.65 eV.'],
  ['swimEff', 'Fish physiology', 'Propulsive × muscle efficiency', '–', 0.18, 0.05, 0.5, 0.01, 'Mechanical power = ½ρC_DSU³ / η.'],
  ['dragCd', 'Fish physiology', 'Friction drag coefficient', '–', 0.012, 0.003, 0.05, 0.001, 'Wetted-area drag coefficient for a streamlined body; modified by body depth.'],
  ['cmax', 'Fish physiology', 'Max ration coefficient', 'g g⁻¾ d⁻¹', 0.2, 0.02, 0.4, 0.005, 'Maximum daily ingestion (wet-mass equivalent) = cmax · M^¾.'],
  ['aePlant', 'Fish physiology', 'Assimilation of plant tissue', '–', 0.45, 0.1, 0.9, 0.01, 'For a pure herbivore gut; declines with carnivory.'],
  ['aeAnimal', 'Fish physiology', 'Assimilation of animal tissue', '–', 0.85, 0.3, 0.98, 0.01, 'For a pure carnivore gut; declines with herbivory.'],
  ['aeDet', 'Fish physiology', 'Assimilation of detritus', '–', 0.22, 0.05, 0.6, 0.01, 'Deposit feeding on sediment organic matter.'],
  ['juvIntake', 'Fish physiology', 'Juvenile intake scope', '×', 2.5, 1, 5, 0.1, 'Mass-specific ingestion capacity of small juveniles relative to the adult allometry, tapering to 1× at a quarter of asymptotic mass (ontogenetic scope for growth).'],
  ['sda', 'Fish physiology', 'Specific dynamic action', '–', 0.14, 0, 0.4, 0.01, 'Fraction of assimilated energy spent on digestion and biosynthesis.'],
  ['eDens', 'Fish physiology', 'Tissue energy density', 'J g⁻¹', 4600, 2500, 8000, 50, 'Energy per gram wet mass.'],
  ['oxyCal', 'Fish physiology', 'Oxycalorific coefficient', 'J mg⁻¹ O₂', 13.6, 12, 15, 0.1, 'Energy released per mg O₂ consumed (Elliott & Davison 1975).'],
  ['nh3Tox', 'Fish physiology', 'Chronic NH₃ threshold', 'µM NH₃', 1.5, 0.1, 20, 0.1, 'Un-ionised ammonia above which gill damage accrues.'],
  ['nh3Lethal', 'Fish physiology', 'Acute NH₃ level', 'µM NH₃', 40, 5, 200, 1, 'Concentration at which damage reaches its maximum rate.'],
  ['no2Tox', 'Fish physiology', 'Nitrite threshold', 'µM', 400, 20, 2000, 10, 'Methaemoglobinaemia threshold (high in seawater because Cl⁻ competes for uptake).'],
  ['h2sTox', 'Fish physiology', 'Sulfide toxicity', '–', 1, 0, 5, 0.05, 'Scaling of damage from sulfide leaking out of an anoxic bed.'],
  ['o2Lethal', 'Fish physiology', 'Lethal O₂', 'µM', 22, 5, 80, 1, 'Below this all fish take maximal hypoxic damage; above P_crit none.'],
  ['visionBase', 'Fish physiology', 'Visual range in clear light', 'm', 0.5, 0.1, 1.5, 0.01, 'Reaction distance in clear water at full light for the reference eye.'],
  ['swimMax', 'Fish physiology', 'Burst speed', 'BL s⁻¹', 5, 1, 12, 0.1, 'Maximum swimming speed in body lengths per second at T_opt.'],
  ['reserveMax', 'Fish physiology', 'Reserve capacity', 'fraction', 0.35, 0.1, 0.8, 0.01, 'Maximum energy reserve relative to structural energy (lipid storage).'],

  // ---------------------------------------------------------------- Life history
  ['eggDD', 'Life history', 'Embryonic degree-days', '°C d', 70, 10, 300, 1, 'Thermal sum to hatching above the developmental zero.'],
  ['eggT0', 'Life history', 'Developmental zero', '°C', 12, 0, 20, 0.5, 'Temperature below which embryos do not develop.'],
  ['gompA', 'Life history', 'Gompertz baseline hazard', 'd⁻¹', 0.0015, 0, 0.05, 0.0005, 'Initial mortality rate in h(t) = A·e^(Bt).'],
  ['gompB', 'Life history', 'Gompertz ageing rate', 'd⁻¹', 0.045, 0, 0.3, 0.001, 'Rate of actuarial senescence (scaled by each genome).'],
  ['spawnInterval', 'Life history', 'Minimum inter-spawn interval', 'd', 2.5, 0.5, 15, 0.1, 'Ovarian recovery time between clutches.'],
  ['strikeP', 'Life history', 'Predator strike success', '–', 0.2, 0.02, 0.9, 0.01, 'Baseline probability that a strike captures the prey, scaled by relative speed, light and rock refuge (field piscivores succeed in roughly 5–40 % of strikes).'],
  ['predInterf', 'Life history', 'Predator interference', 'per neighbour', 0.5, 0, 3, 0.05, 'Beddington–DeAngelis interference: each conspecific in view divides strike success by (1 + c·n), so crowded predators hunt less efficiently.'],
  ['mateCueR', 'Life history', 'Courtship cue range', 'm', 1.6, 0, 3.5, 0.05, 'Distance over which ready fish detect ready conspecifics of the opposite sex by chemical and acoustic courtship cues when none is in sight.'],
  ['matMinFrac', 'Life history', 'Minimum maturation size', 'fraction of M∞', 0.03, 0.01, 0.18, 0.005, 'Probabilistic maturation reaction norm (Heino et al. 2002): past the genetic age at maturity the size threshold falls from 18 % of asymptotic mass toward this floor, so slow growers mature later and smaller.'],
  ['sizeMort', 'Life history', 'Size-dependent mortality', 'g^¼ d⁻¹', 0.004, 0, 0.2, 0.002, 'Background hazard ∝ M^−¼ (Peterson & Wroblewski 1984), set low because predation is simulated explicitly.'],
  ['maxClutch', 'Life history', 'Maximum clutch', 'eggs', 60, 5, 300, 1, 'Ovarian capacity per spawning bout.'],

  // ---------------------------------------------------------------- Genetics & evolution
  ['muQ', 'Genetics & evolution', 'Mutation rate, quantitative loci', 'locus⁻¹ gamete⁻¹', 0.012, 0, 0.1, 0.001, 'Per-locus probability of a new allele per meiosis. Accelerated ~10³× relative to vertebrates so evolution is visible.'],
  ['muN', 'Genetics & evolution', 'Mutation rate, neural loci', 'locus⁻¹ gamete⁻¹', 0.02, 0, 0.15, 0.001, 'For the synaptic-weight loci of the behavioural network.'],
  ['muS', 'Genetics & evolution', 'Microsatellite mutation rate', 'locus⁻¹ gamete⁻¹', 0.006, 0, 0.05, 0.001, 'Stepwise-mutation-model loci, selectively neutral (molecular clock).'],
  ['mutSD', 'Genetics & evolution', 'Mutational effect size', 'fraction of range', 0.05, 0.005, 0.3, 0.005, 'Standard deviation of a new allele relative to the locus range.'],
  ['bigMut', 'Genetics & evolution', 'Large-effect mutation share', '–', 0.02, 0, 0.3, 0.005, 'Fraction of mutations drawn from a 6× wider distribution (heavy-tailed DFE).'],
  ['mapLen', 'Genetics & evolution', 'Map length per chromosome', 'Morgan', 0.8, 0, 3, 0.05, 'Expected crossovers per chromosome per meiosis (Poisson, no interference).'],
  ['devNoise', 'Genetics & evolution', 'Developmental noise σ_E', 'fraction of range', 0.03, 0, 0.2, 0.005, 'Micro-environmental variance in trait expression. Sets heritability below 1.'],
  ['hybridD50', 'Genetics & evolution', 'Hybrid inviability D₅₀', 'RMS distance', 0.26, 0.05, 1, 0.01, 'Genetic distance at which half of hybrid embryos fail (Dobzhansky–Muller incompatibilities).'],
  ['speciesSplit', 'Genetics & evolution', 'Speciation threshold', 'RMS distance', 0.15, 0.04, 0.6, 0.01, 'Centroid separation of two genotypic clusters needed to recognise a new species.'],
  ['organGenomes', 'Genetics & evolution', 'Organ genomes (tissues)', '', 0, 0, 1, 1, 'Master plan P2: bodies grow organs from 12 tissues and growth recipes (1) instead of the 11 named part kinds (0). Switched once by organism.migrateTank; never switch back on a running tank.'],
  ['devMut', 'Genetics & evolution', 'Body-plan mutation rate', '×', 1, 0, 5, 0.05, 'Multiplier on all developmental-genome mutation rates (module duplication, homeotic change, Hox shifts, neural topology).'],
  ['devDistW', 'Genetics & evolution', 'Body-plan weight in hybrid inviability', '–', 0.25, 0, 2, 0.01, 'How much divergence in body plan and brain wiring adds to the genetic distance that makes hybrids inviable.'],
  ['assort', 'Genetics & evolution', 'Mate-choice strength', '–', 1, 0, 4, 0.05, 'Global scaling of female preference (sexual selection).'],
  ['immigration', 'Genetics & evolution', 'Stocking rate', 'ind. d⁻¹', 0, 0, 5, 0.1, 'Wild-type immigrants added per day (gene flow).'],

  // ---------------------------------------------------------------- Disease
  ['pathShed', 'Disease', 'Pathogen shedding', 'units g⁻¹ d⁻¹', 1, 0, 10, 0.1, 'Release of infective particles by infected hosts.'],
  ['pathDecay', 'Disease', 'Pathogen decay', 'd⁻¹', 1.5, 0, 10, 0.05, 'Loss of infectivity in the water.'],
  ['parOn', 'Disease', 'Ectoparasites', 'on/off', 1, 0, 1, 1, 'Gnathiid-like blood-feeding ectoparasites: a benthic larval pool attacks hosts (mostly at night); cleaners can remove them (P6).'],
  ['parAttack', 'Disease', 'Parasite attack rate', 'host⁻¹ larva⁻¹ d⁻¹', 2e-3, 0, 0.01, 1e-5, 'Attachments per larva per day per 25 cm² of host surface (scaled by L²).'],
  ['parFeedDays', 'Disease', 'Parasite meal length', 'd', 1, 0.2, 5, 0.1, 'Days a parasite stays attached before dropping off (gnathiid larvae feed for hours to a day; Grutter 1999).'],
  ['parFec', 'Disease', 'Larvae per fed parasite', 'larvae', 2, 0, 10, 0.1, 'Net larvae returned to the pool per parasite that completes a meal.'],
  ['parMort', 'Disease', 'Larval mortality', 'd⁻¹', 0.5, 0.01, 5, 0.01, 'Death rate of unattached larvae.'],
  ['parImm', 'Disease', 'Larval immigration', 'larvae d⁻¹', 5, 0, 200, 1, 'Larvae arriving with live rock and water changes.'],
  ['eggBL', 'Disease', 'Egg boundary layer (P7)', '', 1, 0, 1, 1, 'Dense clutches in still water lose O2; current or a fanning animal renews it.'],
  ['eggU50', 'Disease', 'Egg flow half-saturation', 'm s⁻¹', 0.002, 0.0002, 0.02, 0.0002, 'Water speed over a clutch that halves its O2 deficit.'],
  ['secK', 'Disease', 'Secretion rate', '×SMR', 0.05, 0, 0.5, 0.01, 'Odour released at full gland secretion, as a fraction of resting metabolism (P7 chemical signals).'],
  ['dispCost', 'Disease', 'Display cost', '×SMR', 0.05, 0, 0.5, 0.01, 'Extra metabolic rate at full chromatophore display (P7 dynamic colour).'],
  ['spaceOn', 'Disease', 'Space competition (P6)', '', 1, 0, 1, 1, 'Sessile animals shade shorter neighbours, sting touching ones, and larvae avoid occupied rock.'],
  ['aversionOn', 'Disease', 'Learned aversion (P6)', '', 1, 0, 1, 1, 'Predators poisoned by a prey learn to avoid its colour (control switch for emergence test E4).'],
  ['stingOn', 'Disease', 'Stinging hosts (P6)', '', 1, 0, 1, 1, 'Sessile animals with stinging organs fire at any non-tolerated animal inside their reach.'],
  ['stingDmg', 'Disease', 'Sting dose', '', 0.08, 0, 0.5, 0.005, 'Health lost per discharge of a full-strength stinger (∝ sting²) on a 3 cm unarmoured animal; smaller animals suffer more.'],
  ['stingRefr', 'Disease', 'Discharge interval', 'd', 0.02, 0.002, 0.2, 0.002, 'A toucher is stung again only after this long in contact: fired nematocysts are spent and replaced.'],
  ['stingTol', 'Disease', 'Mucus tolerance window', '', 0.04, 0, 0.3, 0.005, 'A host does not sting a toucher whose mucus signature lies this close to its own (Mebs 2009).'],
  ['parSites', 'Disease', 'Attachment sites', 'per 25 cm²', 6, 0.5, 50, 0.5, 'Most parasites a host can carry per 25 cm² of soft surface; armour removes up to 90% (Grutter 1999: tens of gnathiids on a 20 cm wrasse). Without it (until 2026-12-07) the pool reached 2 million and a 2 cm worm carried 450.'],
  ['parDrain', 'Disease', 'Blood drain per parasite', 'J d⁻¹', 1.5, 0, 10, 0.1, 'Energy each attached parasite takes from its host per day.'],
  ['pathBeta', 'Disease', 'Transmission coefficient', 'unit⁻¹ d⁻¹', 0.02, 0, 0.3, 0.002, 'Infection hazard per unit pathogen concentration.'],
  ['pathVir', 'Disease', 'Virulence', 'health d⁻¹', 0.22, 0, 2, 0.01, 'Damage rate of an infected host.'],
  ['pathRecover', 'Disease', 'Recovery rate', 'd⁻¹', 0.12, 0, 1, 0.01, 'Clearance rate; recovered hosts are temporarily immune.'],
  ['mhcAdv', 'Disease', 'MHC heterozygote advantage', '–', 0.5, 0, 1, 0.05, 'Resistance gained by carrying two different MHC alleles; rare alleles also protect (negative frequency dependence).'],
  ['uvOn', 'Disease', 'UV steriliser', 'on/off', 0, 0, 1, 1, 'UV-C lamp on the sump return.'],
  ['uvKill', 'Disease', 'UV kill per pass', '–', 0.9, 0, 1, 0.01, 'Fraction of pathogens inactivated per pass (half that for bacterio- and phytoplankton, so UV also clears green water).'],

  // ---------------------------------------------------------------- Husbandry
  ['feedOn', 'Husbandry', 'Feeding', 'on/off', 1, 0, 1, 1, 'Scheduled pellet feeding by the keeper.'],
  ['feedGrams', 'Husbandry', 'Daily ration', 'g d⁻¹ dry', 1.8, 0, 30, 0.1, 'Dry pellet mass added per day (18 kJ g⁻¹).'],
  ['feedTimes', 'Husbandry', 'Feedings per day', 'd⁻¹', 2, 1, 6, 1, 'Ration is split evenly between feedings starting at 10:00.'],
  ['feedProtein', 'Husbandry', 'Pellet protein', 'fraction', 0.52, 0.1, 0.7, 0.01, 'Sets the N released when pellets decay or are excreted.'],
  ['feedP', 'Husbandry', 'Pellet phosphorus', 'fraction', 0.012, 0.001, 0.04, 0.001, 'P content of pellets (dry mass).'],
  ['skimOn', 'Husbandry', 'Protein skimmer', 'on/off', 1, 0, 1, 1, 'Foam fractionation in the sump.'],
  ['skimEff', 'Husbandry', 'Skimmer efficiency', 'per pass', 0.006, 0, 0.2, 0.001, 'Fraction of DOC and detritus removed from sump water per pass (plankton at 15 % of that). Also aerates the sump.'],
  ['wcAuto', 'Husbandry', 'Scheduled water changes', 'on/off', 1, 0, 1, 1, 'Automatic partial water changes.'],
  ['wcPct', 'Husbandry', 'Water change volume', '%', 10, 0, 50, 1, 'Percent of system volume replaced per change.'],
  ['wcNO3', 'Husbandry', 'Nitrate action level', 'µM', 40, 5, 500, 5, 'Above this the keeper adds 20 % changes every 2 days (about 2.5 mg/L NO₃).'],
  ['wcPO4', 'Husbandry', 'Phosphate action level', 'µM', 1.5, 0.1, 20, 0.1, 'Above this the keeper adds 20 % changes every 2 days.'],
  ['wcInterval', 'Husbandry', 'Water change interval', 'd', 7, 1, 30, 1, 'Days between scheduled changes.'],
];

export const PARAMS = R.map(([key, group, label, unit, def, min, max, step, desc]) =>
  ({ key, group, label, unit, def, min, max, step, desc, bool: unit === 'on/off' }));

// Built with Object.fromEntries so V8 keeps it in fast (hidden-class) mode: filling it key by key with P[k] = v
// pushes an object past V8's keyed-store limit (~12 properties) into slow dictionary mode, and the engine reads P
// in every hot loop. Values may change at run time; the key set must not.
export const P = Object.fromEntries(PARAMS.map(p => [p.key, p.def]));
export function resetParams() { for (const p of PARAMS) P[p.key] = p.def; }
resetParams();

export const PARAM_GROUPS = [...new Set(PARAMS.map(p => p.group))];

export const PRESETS = [
  { id: 'reference', name: 'Reference reef', desc: 'Default husbandry: stable chemistry, moderate feeding.', set: {} },
  { id: 'eutrophic', name: 'Eutrophication', desc: 'Overfeeding, no skimmer, no water changes, weak flow. Expect blooms, turbidity and night hypoxia.', set: { feedGrams: 12, skimOn: 0, wcAuto: 0, pumpVel: 0.08, airRate: 0, filterTurnover: 1 } },
  { id: 'heatwave', name: 'Heatwave', desc: 'Hot room and failed chiller. Thermal selection on T_opt.', set: { roomT: 31, roomSwing: 4, chillerOn: 0, heaterSet: 24 } },
  { id: 'stagnant', name: 'Pump failure', desc: 'Circulation and aeration off. Stratification and bed anoxia.', set: { pumpOn: 0, airRate: 0, filterTurnover: 0 } },
  { id: 'acid', name: 'Acidification', desc: 'Room air at 1500 µatm CO₂ and no alkalinity dosing.', set: { pCO2atm: 1500, alkDose: 0 } },
  { id: 'oligo', name: 'No feeding', desc: 'Keeper stops feeding. The food web must run on light alone.', set: { feedOn: 0 } },
  { id: 'sprint', name: 'Evolution sprint', desc: 'Raised mutation and recombination for fast adaptive radiation.', set: { muQ: 0.03, muN: 0.04, mutSD: 0.08, mapLen: 1.5 } },
  { id: 'plague', name: 'Epizootic', desc: 'UV off, high virulence and transmission. Watch MHC diversity.', set: { uvOn: 0, pathBeta: 0.08, pathVir: 0.5 } },
];
