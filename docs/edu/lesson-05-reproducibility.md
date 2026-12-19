# Lesson 5: Can you trust a simulation? Reproducibility and chaos (draft)

**Level:** high school physics, computer science or biology (nature of science); intro college computational
science. **Time:** one 50-minute period. **Needs:** browsers (Chrome or Edge give the cleanest result),
hc.poyraz.us/reproduce.html, lab notebook entry 67. **Standards:** NGSS science and engineering practices 2
(developing and using models), 5 (mathematics and computational thinking) and 7 (argument from evidence).

## Big idea
A scientific result must be reproducible. For a simulation, the strongest test is to run it again and get exactly the
same answer, and to know why it sometimes does not.

## Period (50 min)
1. **Hook (5 min).** "If you run the same computer program twice, do you always get the same answer?"
2. **Run it (12 min).** Pairs open the Reproduce page and press the button. While it runs, read the page: what is a
   digest, and why does one changed bit anywhere change it?
3. **Results (10 min).** Record: did your two runs match each other? Which reference did you match? If a run
   diverged, at which checkpoint, and how different were the animal counts after a day? Compare across the class's
   browsers.
4. **Why (13 min).** Read entry 67: two versions of the same JavaScript engine round functions such as e^x differently
   in the last of about 16 digits. Demonstrate sensitivity: in a spreadsheet, iterate x -> 3.9 x (1 - x) from 0.5
   and from 0.5000001 for 40 steps and plot both. Tiny differences grow until the runs share nothing but their
   statistics.
5. **Argue (10 min).** "The lab runs every experiment on one engine and reports results over five seeds. Explain how
   each of those two choices protects its conclusions." Write a claim, evidence, reasoning paragraph.

## Assessment
Results table (3), logistic-map plot with a correct sentence about divergence (3), CER paragraph (4).
