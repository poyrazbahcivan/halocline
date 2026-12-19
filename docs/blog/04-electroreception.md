# Adding a sixth sense without giving it to anyone (draft)

Sharks find flatfish buried in sand by the electric field the flatfish's muscles and gills leak into the water. The
field is tiny, about 100 microvolts at the body surface, and falls with the cube of distance, but the ampullae of
Lorenzini respond to 5 nanovolts per centimetre (Kalmijn, 1971 and 1982). That is the most sensitive electric sense
known.

Halocline already had eyes, noses, a lateral line and touch, each grown from tissues rather than handed out.
Electroreception was the last sense on the plan. The rule for every feature is the same: write the physics, give
evolution a way to reach it, give nobody the answer.

**The physics.** Every animal in the scan of a neighbour contributes a dipole field E = (V0/a)(a/d)³, with V0 = 100 µV
and a the body radius. An organ senses it only if it carries both mechanosensory hair cells (tissue MEC) and a
jelly-filled canal (tissue GLA), which is what an ampulla is. A bigger receptor patch averages more hair cells and
has a lower threshold, exactly as the lateral line already did. The reading ignores light, murk and camouflage.
Run the numbers and a 2 cm prey becomes detectable at about 27 cm: the tens of centimetres measured for sharks fall out
of the formula.

**Off by default, and proven off.** The new input is slot 11, appended after the touch input so no existing brain
wiring changes meaning. With the option off, no animal has the port, and the golden test (2,560 steps of a 2,700-agent
tank, hashed) gives the same digest to the last bit.

**Nobody has it yet.** In the real tank, 2,803 organ genes carry hair cells and 1,920 carry gland tissue, and not one
organ carries both. One "organ gained a tissue" mutation can make the first ampulla. Whether it spreads is a question
for an experiment, not for me.

**The experiment (E11).** Test: electroreception on. Control: the same organs, the same cost, but each animal is fed
another animal's reading, so the sense carries no information. If ampullae wired into brains spread in the test and not
in the control, the sense evolved because it was useful. If not, it goes in the notebook as a fail, like the others.
