# I checked my simulated reef against real reefs. It's an aquarium. (draft)

Halocline conserves every atom of nitrogen and phosphorus, so it can be held to the numbers reef scientists measure:
how much carbon a square metre fixes in a day, how much limestone it lays down in a year, whether it makes more than
it burns. Tonight I ran that comparison for the first time (`tools/m11-validate.mjs`, two simulated days, every flux
divided by the floor area seen from above, the way field papers do it).

| Quantity | Halocline | Real reefs | Verdict |
|---|---|---|---|
| Gross primary production | 1.06 g C m⁻² d⁻¹ | 1-20 (sand flats ~1-2.5, reef flats 6-8) | in range, sand-flat end |
| Production : respiration | 0.29 | ~1 on reef flats | fail |
| Calcification | 0.18 kg CaCO₃ m⁻² yr⁻¹ | 1-3 | fail |
| Living species | 17 | the target is 150 | fail (for now) |

**What it means.** The animals breathe out more than twice the carbon everything green takes in. The difference comes
from the keeper's food. That is not a reef flat; it is a well-stocked home aquarium, which is what the tank was set up
to be, and it explains two things I had already seen: nitrate at about 200 µM and phytoplankton grazed to its floor.
The limestone number is low because corals cover only 2 % of the floor; per square metre of coral it is about
2.9 kg a year, in the right order of magnitude for patchy coral.

**Why I'm publishing a fail.** The point of conserving mass was to make the model checkable. A check that can only
pass isn't a check. The next tank gets about 200 founding lineages and more coral cover, and the feeding regime gets
its own experiment. The numbers will go into the notebook either way.
