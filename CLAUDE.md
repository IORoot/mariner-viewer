# mariner-viewer

A single-script, read-only viewer for Mariner diagrams. Design spec: `docs/superpowers/specs/2026-12-23-mariner-viewer-design.md`.

## Agent skills

### Issue tracker

GitHub Issues (`IORoot/mariner-viewer`, via `gh`); specs in `docs/superpowers/specs/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) as GitHub labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at repo root. See `docs/agents/domain.md`.

## Changelog

A change that a user would notice adds one line to the `Unreleased` section of `CHANGELOG.md` in the same pull request, under `New features`, `Bug fixes` or `Changes`. For internal work, put `Changelog: none` on a line of its own in a commit message; otherwise CI lists the commit messages. To release: `node ../mariner/scripts/changelog.mjs release 0.2.0 "<one short sentence>"` in the commit that bumps the version.
