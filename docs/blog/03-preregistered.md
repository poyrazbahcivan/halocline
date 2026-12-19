# Preregistering experiments on a fake ocean

*Draft blog post. About 800 words.*

It is easy to watch an evolution simulation and see what you hoped to see. Fish swimming together? Schooling
evolved! Bright toxic animals? Warning colours! Without a control, these are anecdotes.

## The protocol

Every claim in Halocline is a test with four parts, written before the run:

1. **A statistic.** For schooling: the share of prey with three or more schoolmates.
2. **A control that removes the cause.** For schooling: all predators removed.
3. **Seeds.** The same evolved tank is forked into treatment and control under five random seeds.
4. **A verdict rule.** Pass if at least three of five seeds pass and the control does not.

The suite has ten tests: communication, schooling, warning colours, cleaning symbiosis, shelter in stinging hosts,
alarm signals, territoriality, parental care, sensory drive (does water colour steer body colour?) and
electroreception (does a sense of electric fields spread when it carries information?). Each runs 150
simulated days.

## Early results, honestly

Cleaning passed its first seed decisively (55 animals had cleaned others in the treatment, 0 in the no-parasite
control). Warning colours and shelter failed their first seeds. The rest are running. Failures stay in the lab
notebook next to the passes: 59 entries so far, including 8 failed experiments and 15 bugs found and fixed.

## Why bother

Because the failures are informative (a failed aposematism test says something about predator learning in the
model), and because a system that publishes its failures is one whose successes you can believe.

*Halocline: hc.poyraz.us*
