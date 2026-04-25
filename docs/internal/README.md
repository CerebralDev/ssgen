# Internal Workflow Notes

This fork is the canonical private working repo for the migrated `sprite-sheet-creator` work.

## Current Branching Approach

- Keep `master` aligned with the clean fork baseline unless a deliberate release or merge is happening.
- Do active work on short-lived feature branches from `master` or from a stacked migration branch when a series of related changes needs to stay reviewable.
- Prefer `codex/<topic>` branch names for local migration or implementation work.

## Commit Hygiene Rules

- Keep commits scoped to one concern: prompt plumbing, UX, cache/tooling, isometric flow, docs.
- Separate no-behavior refactors and compatibility fixes from feature work when practical.
- Avoid formatting churn unless the functional diff genuinely needs it.
- Before committing, sanity-check that the staged diff would still make sense as a standalone PR chunk.

## Validation Routine

Use this sequence after meaningful changes:

1. `npm run build`
2. `npm exec tsc -- --noEmit`

If `tsc --noEmit` fails because `.next/types` is stale, rerun it after `npm run build` completes.

## Private-Only Tooling

These pieces are useful for internal workflow but may not be strong upstream candidates without discussion:

- local generated-image cache management
- configurable cache directory on the local machine
- shell-open cache directory behavior
- server-memory runtime provider keys entered through Settings

Treat those as optional or separable if upstream contribution becomes realistic.

## Suggested Next-Work Discipline

- Use the new clean history as the source of truth; do not continue feature work in the old dirty clone.
- When a change touches `app/page.tsx`, think in behavior slices first and file boundaries second.
- If a future feature becomes tangled across the page, API routes, and sandbox components, land the smallest coherent vertical slice rather than mixing unrelated follow-up cleanup into the same commit.
