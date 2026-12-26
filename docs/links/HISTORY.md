# Links history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### Dead-link check: state per link, owner-only results, three failures before a flag — 2026-11-26

Four decisions, each with its reason:

1. **Link health is state, not events.** One row per link in `link_checks`, not rows in the change feed. A dead link is a condition to fix, not something that happened; an event per failed night would repeat the same news until someone acts. The change feed stays for announcements (8.D).

2. **Results are owner-only, in their own table, not columns on `links`.** `links` is public. Public results would let anyone who controls a linked site's redirect, with DNS rebinding, read whether an internal address answered. Visitors have no use for the results either. `link_checks` is readable through `is_admin()` only, with no anon grant.

3. **A link fails after 3 failed checks in a row, and 401, 403, 429 and Cloudflare challenges count as working.** One bad morning is not a dead link. A site that refuses robots is still there, so those answers are working. Accepted cost, both ways: a CDN that answers 403 for a deleted page (CloudFront in front of S3) is never flagged; a bot wall that answers a bare 503 (Amazon) is flagged.

4. **Staleness is judged per link.** A link not checked for two days is reported, and a never-checked link counts from the day it was added. A run that reaches only part of the list still shows, and silence is never reported as health: a check that has stopped reads "Link check stalled".

Closure: shipped in commits `1467d995` (table and cron migration), `7c35d266` (links-check function and SSRF guard), `274e3bef` (owner Links button) and `6b16f6a6` (docs) on `origin/main`. The function is deployed and the migration applied to hosted Supabase, recorded as version `20261126123059`. The first manual run checked all 7 links and none failed. The first scheduled run (2026-11-27 04:40 UTC) and an owner-signed-in check of the live Links view are not yet verified.

### Links fill from the pasted page: server-side read, shared address rules, the owner's text wins — 2026-11-26

Four decisions, each with its reason:

1. **The page is read server-side, by an owner-only function, and it reuses the dead-link check's redirect loop and address rules.** A browser cannot read another site's page because of CORS, so the read cannot happen in the form. The redirect loop and the outbound address guard moved into `_shared/public-fetch.ts` and `_shared/public-address.ts`, so the two functions cannot drift apart on what counts as a private address.

2. **The name and description are rules over the page's own tags, with no model.** A home page gives its declared site name, because its title is often a tagline. Other pages give their title with the site name taken off. A figure or label a reader might trust must be reproducible, so a rule is used rather than a generated summary. Parsing is one forward pass with capped values, so a hostile page cannot make the read slow.

3. **A fill writes only empty fields or its own earlier values, and its values follow the URL.** Nothing the owner typed is ever overwritten, because the fill is not allowed to write a field it did not put there. A name is never left describing a page the form no longer points at: a new page replaces the fill's values, and a failed read clears them.

4. **The preview image (og:image) is not built.** Links have no image column and no place on the card to show one. Adding both is a schema change and a card redesign, and neither is needed for the fill to be useful.

Closure: shipped in commits 4a1555dc, e712976b, b45e5509 and 4a26f7bb on main; `links-metadata` deployed and `links-check` redeployed to hosted Supabase. A paste on the live site while signed in, a real clipboard paste and a real phone are not yet verified.

---

### Links fixes: a moved link keeps the owner's icon, and mailto links are not checked — 2026-12-26

Two decisions, each with its reason:

1. **When a link's address moves to another site, only that site's own icon is replaced.** An icon counts as the site's own when it is its favicon or a picture hosted on that site (`link-icon-field.ts`). An uploaded icon, or one from anywhere else, is kept, because the owner may have chosen it. Accepted cost: an old site's logo served from an unrelated CDN stays after the move.

2. **`mailto:` links are not checked.** There is no page to open, so `links-check` records a neutral row for them (`skippedRow`) and they never read as failing or overdue. Every other non-web address is still checked and flagged, and the address rules are unchanged.

Closure: not shipped. The work is on branch `claude/fix-links-bugs`, not merged into `main`; the `links-check` function is not deployed.
