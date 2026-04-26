# ssgen Cross-Workbench Brain Dump Plan

Last updated: 2026-04-26

Status legend: `[ ]` not started, `[~]` in progress, `[x]` complete, `[!]` blocked or needs follow-up.

## Request Capture Checklist

### Shared Settings, Status, and Notifications

- [x] Add a shared studio settings/status layer used by both sprite generation and parallax.
- [ ] Keep settings for existing runs across sprite and parallax work areas.
- [x] Add a lower-left info box in the left menu/rail area for both workbenches.
- [x] Synchronize the lower-left info box across parallax and sprite workbenches.
- [x] Show what is currently running and what has completed in the shared info box.
- [x] Show parallax generation status while the user is working in sprites.
- [x] Show sprite generation status while the user is working in parallax.
- [x] Add pulsing lower-left completion notifications for generation results.
- [x] Let completion/status items click back to the originating workbench or session state.
- [x] Animate completion popups from lower left to center while growing/fading in.
- [x] Keep completion popups centered for the existing display duration.
- [x] Animate completion popups back toward lower left while fading out.
- [~] Persist enough run/session metadata locally for switching between workbenches.

### Settings

- [ ] Make the settings menu the same format/config across parallax and sprites.
- [ ] Use the sprite settings version as the source of truth.
- [ ] Ensure settings clearly apply to both workbenches and persist across switching.
- [ ] Share models, keys, preferences, cache path, and export/save path settings.
- [x] Use the enhanced sprite provider/model/key controls in parallax.
- [x] Include provider key tests in parallax settings.
- [x] Move the settings cog button to the far right of the top bar in both areas.
- [x] Remove visible `Settings` text from the settings button and keep only a cog icon.
- [ ] Review sprite cache/export settings and wire applicable parallax functions to them.
- [x] Remove the prompt generation flow / Flow tab from Settings.

### Character Candidates and Background Removal

- [x] Candidate gallery must show all selected visual styles, including more than six.
- [x] Candidate gallery should update each selected style as generation completes.
- [x] Make the candidate preview lightbox roughly 3x larger.
- [x] Add a hover magnifier lens to the candidate preview image with about 10x zoom.
- [x] Improve local background-removal cleanup quality around edges.
- [x] Remove edge leftovers and make intended background pixels transparent.

### Sprite Sheet Selection, Extraction, and Preview

- [x] Preserve selections after `Cutout selected` so `Extract frames` can reuse them.
- [x] Add `Select all idle` next to the other select-all buttons.
- [x] Make extraction run an initial alignment pass similar to final export alignment.
- [ ] Keep additional tweak controls below extracted frames after initial alignment.
- [ ] Keep `Lock In!` between previous and next sheet controls.
- [ ] Ensure `Lock In!` saves/approves animation setup and tweaks for that sequence.
- [x] Fix west-direction animation preview so west frames are flipped correctly.
- [x] Make the top-right generate CTA advance to the next missing action.
- [x] Avoid full repeats of already completed walk sheets when later actions are missing.

### Regeneration and Prompt Consistency

- [x] Make regen reason buttons toggleable and highlighted when selected.
- [x] Clicking a selected regen reason removes its text from the guidance prompt.
- [x] Allow multiple regen reasons to apply additively.
- [x] Add tooltips with a short explanation and the full injected prompt.
- [x] Review prompts for frame-to-frame armor/detail consistency.
- [x] Improve direction consistency in sprite prompts.
- [x] Avoid wording that implies every frame should redesign character details.

### Idle Variants

- [~] Add support for multiple idle animations: `idle00`, optional `idle01`, `idle02`, etc.
- [x] Use `idle00` as the base idle.
- [x] After 10-30 seconds of base idle, randomly play an available idle variant for a few loops.
- [x] Return to `idle00` after the variant loops.
- [x] Add generated idle variants to a random selection pool.

### Sandbox Controls

- [x] Remove excess whitespace between the play area and controls.
- [x] Snap controls to the bottom of the play pane as the pane changes size.
- [x] Split Tweaks into compact horizontal groups.
- [x] Group walk/jump/attack playback scale sliders with one slider color.
- [x] Group map scale and player scale with a second slider color.
- [x] Group shadow controls with a third slider color.
- [x] Keep tweak groups compact and horizontally space-filling.
- [x] Reduce the background tone slider size.
- [x] Move background tone to the right of swatches/custom color picker.
- [x] Move Day, select background, upload background, and clear image above the color picker.
- [x] Change day/night labels to `Daytime On` and `Nighttime On`.
- [x] Use appropriate highlight colors for day and night.
- [x] Allow Map Scale up to `5.00x`.
- [x] Allow Player Scale up to `5.00x`.

## Phase Plan

1. [x] Create this living tracker and wire shared status primitives.
2. [x] Unify Settings tabs/controls and top-bar settings placement.
3. [x] Implement shared lower-left activity/status UI and completion animation.
4. [~] Implement sprite candidate, selection, extraction, regen, prompt, and idle updates.
5. [x] Implement parallax settings integration and sandbox layout/control polish.
6. [x] Run build/typecheck, restart port 3003, and browser-smoke `/` plus `/parallax`.

## Verification Checklist

- [x] `npm run build`
- [x] `npm exec tsc -- --noEmit`
- [x] `http://127.0.0.1:3003/` returns HTTP 200
- [x] `http://127.0.0.1:3003/parallax` returns HTTP 200
- [~] Browser-smoke sprite settings, shared status box, candidate gallery, cutout/extract flow, and sandbox controls.
- [~] Browser-smoke parallax settings, shared status box, completion click-through, and generation controls.
