# Conserving nitrogen to 0.006 %: a mass ledger for a simulated ocean

*Draft blog post. About 900 words.*

Most ecosystem simulations quietly create and destroy matter. A fish dies and vanishes; food appears from nowhere; a
population floor props up a species that should have gone extinct. Each shortcut seems harmless, but together they
make it impossible to trust what the system tells you: is that algal bloom ecology, or a leak?

Halocline keeps a ledger.

## The rule

Nitrogen and phosphorus change only at real boundaries: feeding, water changes, keeper stocking, refugium harvest,
the protein skimmer, burial in sediment, denitrification and nitrogen fixation. Every internal process (eating,
excretion, death, decay, nitrification, photosynthesis, egg laying) must move N and P between pools without creating
or destroying any.

`tools/m2-mass.mjs` sums N and P over every pool (water, sump, sediment, microbes, benthos, plants including
epiphytes, animals, eggs, corpses, pellets, pending deposits) and prints the change caused by each phase of the
engine. The `INTERNAL non-conservation` line must stay at zero. In a recent 3-day audit with three coupled habitats
and nutrient pulses it was 0.006 % for nitrogen and under 0.001 % for phosphorus.

## The habits that keep it closed

- Tissue, detritus and plankton are Redfield (C:N:P 106:16:1); bacteria have their own ratios. When something
  converts between stoichiometries, the difference is released or taken up as ammonium and phosphate.
- Anything that dies, is egested or excreted goes to dissolved organic carbon, detritus, ammonium or phosphate.
  Never nowhere.
- Shortfalls are carried as debt, not clamped. A clamp is a silent source.
- No population floor may create biomass.
- A new process ships only after it passes the ledger.

## What the ledger caught

After corals with symbionts went live, nitrate in the tank rose from 3 to 177 µM and phosphate from 0.3 to 24 µM. It
looked like a plausible eutrophication story. The ledger said otherwise: symbionts were fixing carbon without
drawing phosphate, and other terms were mis-booked. The fix was accounting, not tuning. Later a suspension-feeder
clearance rate turned out to use wet instead of dry mass, filtering 5.6x too fast; the literature value (Riisgård)
is per dry gram.

The lesson generalises beyond simulations: if you cannot account for every unit, you cannot tell a discovery from a
bug.

*Halocline: hc.poyraz.us*
