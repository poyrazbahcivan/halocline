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

**The experiment (E11), and its first design failing.** The first version waited for the mutation to appear on its
own. After 40 simulated days neither arm had a single carrier, and the arithmetic said why: the gain fires about once
per 10,000 gametes, so a 150-day run expects less than one. A test that cannot answer its question is a design bug,
so it went in the notebook as abandoned and was redesigned before any real result existed. Now both arms start from
the same seeded minority: 15 % of the animals that have a lateral line get the jelly canal and one wired input. In the
test arm the organ reads the real field. In the control each animal is fed another animal's reading: same cost, no
information. If carriers end up more common in the test arm, the sense spread because it was useful.
