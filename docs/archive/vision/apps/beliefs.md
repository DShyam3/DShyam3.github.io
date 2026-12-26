# Beliefs (`/beliefs`)

**Access:** Private (admin-only RLS + 2FA; redirects signed-out visitors to Home)  
**Tier:** Private Operator Tool

## Purpose
A private operating manual of your principles, mental models, and convictions—built to capture *what you believe right now*, *why*, and *how your mind changed over time*.

## Already Built
- Admin-only, RLS-enforced private collection of personal beliefs.

## What Completes It
- **Conviction Level & Revision History:** Rate how strongly you hold a belief (e.g. *Exploring / Working Hypothesis / High Conviction*) and keep dated revisions when you update it—so you can actually see your thinking evolve over years.
- **Linked Evidence:** Attach specific `Books`, `Articles`, or `Thoughts` that shaped or challenged a belief.
- **Periodic Review Prompt:** A calm *"Revisit 3 older beliefs"* prompt (e.g. quarterly) asking whether each still holds, needs a tweak, or should be retired.

## Cross-App Connections
- **Books + Articles + Thoughts → Beliefs (private):** One-way private citations (`entity_links` with `visibility = 'private'`) so public items never leak that they are cited in Beliefs.

## Privacy & AI Boundary
- Strictly private at the database level.
- Never sent to external APIs or external embedding services; any future semantic search over Beliefs must run locally on-device.

## Inspiration
- **Ray Dalio’s *Principles*** — structured personal decision rules.
- **Obsidian / Logseq** — linked evergreen thinking with revision history.
- **Sublime.app** — calm personal curation of ideas worth returning to.
