# My 200-lineage reef suffocated in a day (draft)

The plan for the next Halocline tank was diversity: instead of 17 founding lineages, 202, each a generated relative
of one of the 17 body templates, with its own size, niche, colours and organ genes. The bodies all grew. Then I
founded the tank and watched it die.

**What happened.** Every relative was stocked as at least four adults. That put 1,482 animals and 38.5 kg of living
tissue into a tank built for about 3.9 kg: nearly ten times a normal stocking, with adult corals up to 2 kg each.
Mean dissolved oxygen fell from about 200 to 87 µM in the first day, with dead zones at zero. Hypoxia killed 140
animals on day 1 and 322 on day 2; their bodies fed bacteria that used up more oxygen; ammonia rose to 490 µM. Nothing
was born for five days. By day 15 the tank was empty.

**Nothing was wrong with the biology.** That's how a real aquarium dies when someone stocks it in a day. The
simulation did exactly what the chemistry says. The bug was mine: the founding rule.

**The fix, tested three ways (same seed each time):**

| Founding | Day 20 lineages (of 202) | Day 20 oxygen | Notes |
|---|---|---|---|
| 4+ adults per relative | 0 (extinct by day 15) | anoxic | 9.9x normal biomass |
| 2 juveniles per relative | 95 | 164 µM | stable |
| 6 juveniles per relative | 93 | 108 µM, falling | slow replay of the crash as the juveniles grew |
| 2 juveniles, predators a week later | **109** | 175 µM | now the default |

Relatives now settle as juveniles at 5 % of adult mass, like larvae settling on a new reef, and predatory relatives
arrive a week after everyone else, the way aquarists stock a new tank. Half the lineages still disappear in the first
three weeks, mostly juveniles eaten or stung. That's the next problem, and it's in the notebook as one.
