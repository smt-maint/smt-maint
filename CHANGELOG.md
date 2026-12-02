# Changelog

## 1.2.0 — 2 Dec 2026

- Access list: only people listed in the new **Users** tab (Login, Name, Active, Remarks) can log in, load data
  or save. The login screen asks for a staff no. or username; records are signed with the Name from the tab.
- Every request is checked against the Users tab, so setting Active to FALSE locks someone out on their next
  action. Failed logins are logged; more than 20 a minute pauses logins for a minute.
- AppConfig `allowedNames` removed (replaced by the Users tab).

## 1.1.0 — 28 Nov 2026

- Module page: card descriptions removed.
- Wafer adapters: size and expanding type are asked once per adapter, then shown with **Edit details**
  (`wa.updateDetails`, logged). The "When and who" section is gone; date, time and name are saved automatically
  and shown in Latest checks, Inventory and history.
- Wafer adapters: **Send to vendor** tab — waiting to be sent → at vendor → received back (recorded as Good - In
  Use), with undo at each step, carry-over between months and a count badge. New sheet tab `VendorTracking`.
- Compactor: rack map like the SMT Compactor Listing app (end panels → levels and boxes → box panel), Locate from
  search, Add part here. Racks numbered 12 → 1 by default.
- Settings: Modules row and "Options read from the sheet" removed; **How to use** for each module; **Compactor
  layout** (rack/level/box order, add/edit/remove boxes). New sheet tab `CompactorLayout`, AppConfig keys
  `rackOrder`, `levelOrder`, `boxOrder`.

## 1.0.0 — 28 Nov 2026

First release.

- Name entry, module choice page, Settings with version, connection check and activity log (filter + CSV).
- Wafer Adapter Inventory Checking: record checks (MCM-12 C, DATACON Evo 2200 D, MCM MEGA-G M), re-checks,
  monthly coverage per machine, adapter history, add adapters, mark inactive/restore, CSV downloads.
- SMT Compactor Spare Parts Listing: 988 parts, rack/level/model/availability filters, part-number and
  location search, add/edit with conflict check, archive/restore, low-stock highlight, CSV download.
- PM Checklist shown as under construction.
- Google Apps Script backend with server-side validation, append-only check history, change log, name list
  and save limit. Demo mode runs the same backend in the browser on example data.
