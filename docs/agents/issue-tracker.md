# Issue tracker: Local Markdown

Issues and specs live as Markdown files in `.scratch/`.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`.
- Specs: `.scratch/<feature-slug>/spec.md`.
- Tickets: `.scratch/<feature-slug>/issues/<NN>-<slug>.md`,
  numbered from `01`, one file per ticket.
- Record triage state in a `Status:` line near the top.
  Use the role strings in `triage-labels.md`.
- Append conversation under `## Comments`.

## Publish and fetch

To publish, create the appropriate spec or ticket file, creating
directories as needed. To fetch, read the referenced file.
Resolve issue numbers within the relevant feature directory.

## Wayfinding operations

- Map: `.scratch/<effort>/map.md`, containing Notes,
  Decisions-so-far, and Fog.
- Children: `.scratch/<effort>/issues/NN-<slug>.md`.
  Record `Type: research`, `prototype`, `grilling`, or `task`.
- Blocking: `Blocked by: NN, NN`. A ticket is unblocked when
  every listed ticket has `Status: resolved`.
- Frontier: choose the first numbered open, unblocked,
  unclaimed ticket.
- Claim: save `Status: claimed` before working.
- Resolve: append the answer under `## Answer`, set
  `Status: resolved`, and append a gist and link to the map's
  Decisions-so-far.
