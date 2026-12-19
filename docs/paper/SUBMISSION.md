# Submitting the report (plan)

1. **arXiv** (cs.NE or q-bio.PE): needs an endorsement for a first submission; a CMU faculty contact (see
   press/faculty-emails.md) can endorse. Upload docs/paper/halocline.tex with data/ (pgfplots compiles on arXiv).
2. **ALIFE 2027** (the International Conference on Artificial Life): check the call when it opens (deadlines have
   typically fallen in early spring). Full papers are about 8 pages in their template; the report needs (a) finished
   five-seed results for at least 4 tests (still open), (b) a related-work section (done 2026-12-19), (c) a methods
   figure of the genome-to-body pipeline (done 2026-12-19, Fig. 1). Target: submit with E2 to E10 complete.
3. **Before either:** rerun `node tools/site-data.mjs && node tools/paper-data.mjs`, rebuild, reread every number
   against the notebook.

4. **Upload bundle:** `tools/arxiv-bundle.sh` writes docs/paper/halocline-arxiv.tar.gz and proves it compiles alone
   (2026-12-19: 13 files, 0 errors, 7 pages). Uploading needs Poyraz's arXiv account and an endorsement.
