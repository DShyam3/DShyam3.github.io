# Inventory history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### EDC uses inventory as its source of truth — 2026-09-28

EDC is one curated view of existing inventory rows, selected through `is_edc`.
The editor searches the full inventory and changes membership; the showcase
groups selected items by their inventory category. Separate compartment and
picker modes were removed because choosing what to carry does not require a
second inventory structure. EDC is the inventory landing view and has no
ownership facet: that facet could hide selected items. Active loadouts with
history remain future work.

### Prices live in an owner-only table — 2026-12-26

INV-D1 (prices are private) is kept by a second table, `inventory_private`, beside
`inventory_items`. An access rule decides whole rows, so one public table cannot
hide a price column from visitors and still show them the item. The private
columns move out of the row instead.

The owner's full specs and description text is kept in that table, beside a
public copy with the line prices taken out, rather than parsing each price into
its own row. Nothing typed is lost, and the form stays one text box. Parsing
would have meant a structure the owner did not ask for, and a form that rebuilds
their text from it.

One database function, `save_inventory_item`, writes both tables in one call.
Saved separately, a failure between the two could leave visitors reading old
text, or leave a price with no item to belong to. Together, or not at all.

Nothing private is saved to the device. A copy kept there would outlive sign-out
on a shared phone or laptop, so offline the owner sees no prices and cannot edit.

Free writing is flagged, not edited. An amount left in the owner's own sentences,
rather than in brackets at the end of a line, is not moved by a guess. The form
refuses it with a message saying where to put it, and the migration that drops
the public price column warns with the item ids so the owner decides.

### Inventory is a product catalogue — 2026-12-26

The owner chose the catalogue look: each thing alone on plain ground, its name
under a thin rule, and everything else opens with it. Specs open with the item
rather than standing on the card, because few items have specs. There is one
card for every category, EDC included, because two card styles showed the same
thing two ways. A title no longer goes straight to the shop, because every item
now opens, and the shop link sits in the opened item.
