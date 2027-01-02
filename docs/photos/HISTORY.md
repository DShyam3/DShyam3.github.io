# Photos history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

**Camera details are removed in the browser, by an allowlist per format — 2026-12-26.**

An original is public, and a phone writes the place, date and device into it.
No stored file had any when this was found. The details are now removed before upload. For each format
the code keeps only the parts it needs to draw the picture, so the download
keeps its full quality. A file that cannot be followed to its parts is refused
rather than stored. Redrawing the picture would have made the download lossy.
HEIC is blanked in place, because a HEIC finds its parts by byte offset, and
blanking keeps every offset where it was. The work is done in the browser and
not in a server function because only the owner uploads, and an original can be
50 MB.

**Camera and date sit in their own table, not on `photos` — 2026-12-26.**

`photos` is readable by everyone, so private values in its columns would be
public. The camera and date are kept in `photo_camera_details`, which only the
owner can read. The lens, aperture, shutter and ISO are not kept.

**A HEIC the browser cannot decode is refused, not stored — 2026-12-26.**

A HEIC was stored with no copy when the browser could not decode it, and the
photo then opened blank outside Safari. Such a file is now refused with a
message that says to add it from an iPhone or Safari, or save it as a JPEG. A
decoder library was not added: it is a large download, and the owner adds photos
from an iPhone, which reads HEIC itself.

**The display copy of a JPEG or HEIC is a JPEG — 2026-12-26.**

Safari cannot encode WebP, and a PNG of a photo is several MB. A JPEG copy
opens on every browser and stays small.

**Visitors may read a photo's camera, lens and settings, never its date — 2027-01-02.**

This changes part of the 2026-12-26 decision, which kept the camera private and did not keep the lens, aperture, shutter
or ISO. They say how a picture was made and nothing about where or when, so they show under it (PHO-F2). The date taken
stays with the owner: visitors are given the other columns one by one, and only for a file whose photo is on the wall.
Photos uploaded before this have no details, because the published original no longer holds any.
