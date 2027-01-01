# Releases

## 0.2.2

- Fixed a case where undoing and reapplying a label rule could expose part of a manually covered value or include a skipped image. If you used this sequence in 0.2.1, inspect your old exports before sharing them.
- Added multiple hand-drawn covers per image, a visible export exclusion on edited cards and a **Review & export** button beside the applied result.
- Restored selected and excluded matches on Undo in Find & replace. Switching tools keeps the two sample sessions separate.
- Load readable screenshots when another file is corrupt and show the names of files left out.
- Improved keyboard focus and warnings for small labels, invalid counts and very small selections.

## 0.2.1

- Added a live demo, links back to the project and a feedback form for the built-in sample. No screenshot or rule is attached to feedback.

## 0.2.0

- Added reusable public-label rules with a second, offset cover box. Rules can travel between batches and be checked offline from a script.
- Added review warnings for missing, clipped, uncertain or excess labels, manual correction and explicit file exclusion.
- Added a scaled text and icon search for screenshots, a grouped review of resized candidates and an opt-in second pass on empty images.
- Added an offline checker, fictional input and output PNGs, a reusable sample rule, integration tests and a repeatable zoom benchmark.

## 0.1.0

- Initial single-file screenshot editor, recording search, optional CLI and synthetic test suite.
