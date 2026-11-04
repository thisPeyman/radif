# Domain docs

## Layout

This repo uses a single context:
- `GLOSSARY.md` at the repository root.
- `docs/adr/` for architectural decisions.

## Reading rules

Follow AGENTS.md's focused reading policy. When exploring a domain,
read GLOSSARY.md if present and ADRs relevant to the work.

If these files do not exist, proceed silently. Do not suggest
creating them upfront. The domain-modeling skill creates them
lazily as terminology and decisions are resolved.

## Vocabulary and decisions

Use glossary terms in issue titles, proposals, hypotheses, and
test names. Avoid synonyms the glossary explicitly excludes.

If a concept is missing, reconsider whether it belongs; note real
gaps for domain-modeling.

Explicitly flag proposals that contradict an existing ADR,
identifying the ADR and explaining why it should be reconsidered.
