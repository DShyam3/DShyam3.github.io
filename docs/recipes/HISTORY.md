# Recipes history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### Recipe import does not wait for the quantity shape — 2026-12-08

Why: The recipe import was parked as "after the quantity shape is settled", because the serving scaler needs ingredients as `{amount, unit, item}` and a naive import might have stored prose that would later need re-entering.

Decision: schema.org `recipeIngredient` is free text, so parsing amounts at import or later is the same parser over the same strings. Import therefore stores each line verbatim and does not wait; the quantity decision stays open and is unchanged. The import reuses `links-metadata` (owner-only, every hop through the `fetchPublic` SSRF guard) rather than adding a function.

Closure: Shipped in `28b6243e`, 2026-12-08; `links-metadata` v5 and `item-image` v6 deployed (both boot and refuse a non-owner). Read against seven real recipe pages; not yet used in the live form, which is owner-only.

### A pin's place is worked out, not stored — 2027-01-01

Decision: a recipe's pin is found from its country and town each time the map opens. Only the country and the typed region or city are saved.

Reason: one saved copy of the place means a better city list applies to every recipe at once, and nothing stored can go stale against the atlas.
