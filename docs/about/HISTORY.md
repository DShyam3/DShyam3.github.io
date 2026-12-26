# About history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### About viewport composition — 2026-10-08

About keeps scrolling inside cards. A simultaneous multi-card composition needs
both width and height, so it is reserved for viewports at least 1280 × 700.
Smaller or shorter viewports select one card with a section switcher, preserving
reading space instead of shrinking every pane. At heights of 600px or less,
the selected card scrolls as a whole so its heading and controls cannot crowd
out its content. This closes the responsive composition decision for About;
Library remains planned.
