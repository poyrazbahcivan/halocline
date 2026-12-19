# Making a JavaScript ecosystem 2.8x faster without changing a single bit of its output

*Draft blog post. About 1,000 words.*

Halocline simulates a reef tank: hundreds to thousands of animals, each with a genome, a body and a neural network,
swimming through a water column whose chemistry is computed cell by cell. One morning the headless engine managed
about 29 simulated days per hour with 520 animals. By that evening it ran 75 to 85, and every step of the simulation
was bit-for-bit identical to the slow version. Here is how, and why "identical" was the constraint that made it work.

## Rule zero: a digest, not a feeling

Before touching anything I pinned a snapshot of the tank and wrote `tools/m1c-check.mjs`: load the save, advance it a
fixed number of steps, hash every animal, water cell, plant, egg, pellet and the random-number state. A pure
optimisation must leave that hash unchanged. It turns "I think this is equivalent" into a yes or no, and it catches
the subtle ones (a reordered floating-point sum, a different `Math.hypot`).

## 1. The loaded tank ran in dictionary mode (2x on its own)

`node --cpu-prof` showed property access far hotter than it should be. The cause: the snapshot decoder rebuilt every
object key by key (`o[k] = v` in a loop). V8 gives objects a fast "hidden class" layout, but after about a dozen
keyed stores it gives up and switches the object to a hash-table "dictionary mode". A freshly created tank was fast; a
loaded tank, which is what the 24/7 engine always runs, was entirely slow. Building objects whole with
`Object.fromEntries` (including the parameter table `P`, read millions of times) doubled throughput by itself.

## 2. One hidden class for every animal

Animals gained fields over weeks of development, and some fields were only added to some animals (a parasite load,
a learned aversion). Each variation is a different hidden class, and a hot loop over mixed classes goes megamorphic.
`canonAnimal()` now gives every animal the same sorted key set, with late fields declared up front in `ANIMAL_EXTRA`
using values that mean "absent". Same behaviour, one shape.

## 3. Perception reads flat copies

Perception (who can I see, smell, feel) was about 28 % of the step. Instead of chasing object references for every
neighbour, each step now builds flat struct-of-arrays copies of neighbour positions, pellets and eggs, and the scan
reads contiguous numbers.

## 4. A faster `Math.hypot` that returns exactly the same numbers

`Math.hypot` is slow because it guards against overflow. Replacing it with `Math.sqrt(x*x + y*y)` would be faster and
would change the digest, because the results differ in the last bit. `js/fmath.js` implements V8's own algorithm
directly for two and three arguments: about 10x faster, identical output.

## 5. The small stuff

Shared `M^0.75` per animal-step, sessile animals skipping steering arithmetic, lazy readiness checks, inlined brain
activations. Each is a few percent; together they matter.

## What I took from it

- Measure the thing that actually runs (the loaded tank, not a fresh one).
- In JavaScript, object shape is performance. Build objects whole, keep shapes uniform.
- A bit-exact digest makes aggressive optimisation safe, and it made the work faster, because every change got an
  instant verdict.

*Halocline: hc.poyraz.us*
