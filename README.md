# FOL Maintenance (v1.1.0)

A web app for the SMT Die Attach maintenance team. It runs on **GitHub Pages** and keeps its data in a
**Google Sheet** through a small **Google Apps Script** web app.

```
Name entry  →  Module choice  →  Wafer Adapter Inventory Checking
                               →  SMT Compactor Spare Parts Listing
                               →  PM Checklist (under construction, not clickable)
Settings (from every page): version, connection status, how-to for each module, compactor layout,
                               activity log + CSV download, log out
```

> **The name login is not security.** It records who did what. Anyone who opens the app can type any
> name. Read [Security and access](#7-security-and-access) before you share the link.

---

## 1. What is in this folder

| Path | What it is |
|---|---|
| `index.html` | The app page GitHub Pages serves. |
| `assets/js/config.js` | **The one file you edit to connect the app**: web app URL, app name, version. |
| `assets/js/schema.js` | Labels, help text and list columns shown on screen. |
| `assets/js/app.js` | Login, module choice page, header, router, shared helpers. |
| `assets/js/wafer.js` | Wafer Adapter Inventory Checking. |
| `assets/js/spares.js` | SMT Compactor Spare Parts Listing. |
| `assets/js/settings.js` | Settings, connection check, activity log and CSV export. |
| `assets/js/api.js` | Talks to the Apps Script web app; runs demo mode. |
| `assets/js/mock-sheets.js` | In-browser stand-in for Google Sheets, used only by demo mode and tests. |
| `assets/css/app.css` | The design system (colours, spacing, buttons, tables, chips). Tokens at the top. |
| `apps-script/Code.gs` | The backend. Paste it into the Google Sheet's Apps Script editor. |
| `apps-script/appsscript.json` | Optional Apps Script manifest (time zone, V8, web app settings). |
| `CHANGELOG.md` | Version history. |

The database workbook **`FOL_Maintenance_Database.xlsx` is delivered separately and must not be committed**
to GitHub: it holds the full spare parts listing. `.gitignore` already blocks `*.xlsx` and `*.csv`.

---

## 2. Where the data formats come from

**Wafer Adapter** — the SMT-DA Wafer Adapter tracker format built from *SMT Wafer Adapter Data (March)*:

- Machines and ID letters: **MCM-12 = C**, **DATACON Evo 2200 = D**, **MCM MEGA-G = M**. The user types the
  number only; the letter is added.
- Master list: **159 adapters** — MCM-12: 104 (C1–C112 without C84, C92, C97, C103, C106–C108, C110),
  DATACON: 30 (D1–D30), MEGA-G: 25 (M1–M25).
- Fields per check: Wafer Adaptor ID, Size (6" / 8"), Expanding Type (Screw / Clamper / Others), Condition
  (**Good - In Use**, **Wear and Tear**, **Under PM**) with reason ticks, Remarks, date/time, checked by.
- The original Excel column **Condition Check** is still written: In Use / Quarantined / Under PM. The
  **Remarks** text is composed the same way as the phone app: `Good`, `W&T - Quarantined (Bent inner ring)`,
  `PM - Missing screw`, plus `| your note`.

**SMT Compactor** — *COMPACTOR PART LISTING - SMT*: **988 parts**, racks 1–12, levels A–E, boxes 1–4,
compartments i–iv. Columns: Location, Rack, Level, Box, Compartment, MC Model, Description, Part No, Qty, Unit,
Reorder At, Availability, Remarks, plus the source sheet and row of every item.

Both were taken from the earlier SMT apps that were converted from those Excel files (same part IDs
P0001–P0988 as the Android and Google Sheets editions). Notes carried over from that conversion:
835 of 988 items had no quantity (shown as *Not counted*); one quantity of −2 (sheet 8C, row 19) was
ignored; two cells covering several items are marked "verify" in Remarks. **Please spot-check a few racks
against the current Excel file before go-live.**

"Variance" for wafer adapters: each adapter is a single serialised item, so the app does not count
quantities. It compares the **expected** adapters (active ones in the list) with the adapters **checked**
in the period, and shows **Not yet checked = Expected − Checked** per machine, plus how many are Good,
Wear and Tear or Under PM. The period is **monthly** by default (AppConfig `checkPeriod`).

---

## 3. Try it on your PC first (no Google account needed)

The app must be opened through a web address, not by double-clicking the file.

```bash
cd fol-maintenance
python -m http.server 8000        # Windows: py -m http.server 8000
```

Open <http://localhost:8000>, type your name, then choose **Try demo mode** on a module page (or in
Settings). Demo mode runs the real `Code.gs` in the browser on the adapter master list and six parts marked
**EXAMPLE**. Nothing is saved; reloading resets it.

---

## 4. Set it up

### Step 0 — Check with IT first (5 minutes, saves trouble)

- Ask whether company data may be kept in a **Google Sheet**, and which Google account should own it
  (a company Google Workspace account is best; avoid a personal Gmail for company data).
- If the company uses Google Workspace, ask whether web apps may be deployed with access **"Anyone"**.
  The GitHub Pages version needs that setting (see [Security and access](#7-security-and-access)).

### Step 1 — Create the Google Sheet

1. Upload **`FOL_Maintenance_Database.xlsx`** to Google Drive.
2. Right-click it › **Open with › Google Sheets**, then **File › Save as Google Sheets**. Use the new
   Google Sheet from now on (you can delete the uploaded .xlsx from Drive).
3. **File › Settings › Time zone**: choose **(GMT+08:00) Kuala Lumpur**. Save.
4. Keep the sheet **private** (Share: only the people who maintain it). The app does not need the sheet
   shared with users; the web app writes to it as you.

The sheet has these tabs (row 1 headers must stay as they are; you may add your own columns on the right):

| Tab | Holds | Rule |
|---|---|---|
| `WaferAdapters` | Adapter master list: Adapter ID, Machine, Prefix, Number, Size, Expanding Type, Active, Remarks, Added/Updated by and at | Mark inactive, don't delete |
| `InventoryChecks` | One row per physical check: Check ID, date/time, Period, Machine, Wafer Adaptor ID, Size, Expanding Type, Condition, Condition Check, Reasons, Note, Remarks, Checked By, Recorded At, Re-check Of | **Append-only history** |
| `SpareParts` | The 988-part compactor listing + Active, Source, Last Updated, Updated By | Archive, don't delete |
| `VendorTracking` | Wear and Tear adapters sent to the vendor: Vendor ID, Wafer Adaptor ID, Machine, W&T Check ID, Defects, Date Sent, Sent By, Status (At vendor / Received / Cancelled), Date Received, Received By, Received Check ID, Remarks | Written by the app |
| `CompactorLayout` | Boxes of every rack level: Rack, Level, Box, Compartments (122 boxes from the listing) | Edit in the app: Settings › Compactor layout |
| `ActivityLog` | Timestamp, Display Name, Action, Module, Record Ref, Outcome, Details | Written by the app |
| `AppConfig` | Key / Value / Description settings the app reads | Edit the Value column |
| `Read me` | Short notes | Ignored by the app |

### Step 2 — Add the backend script

1. In the Google Sheet: **Extensions › Apps Script**.
2. Delete the sample code in `Code.gs`, paste the whole of **`apps-script/Code.gs`**, press **Save** (💾).
3. In the function list at the top choose **`setupSheets`**, press **Run**. Google asks for permission:
   **Review permissions › your account › Advanced › Go to … (unsafe) › Allow**. ("Unsafe" only means the
   script is your own and not reviewed by Google.)
4. Back in the sheet, a dialog lists what was checked. It is safe to run again any time; it never deletes data.
   A **FOL Maintenance** menu also appears in the sheet (reload the sheet if not).

Optional: Project Settings › tick **Show "appsscript.json"** and paste `apps-script/appsscript.json`. This
sets the script time zone to Kuala Lumpur. The deployment dialog in step 3 decides the access settings.

### Step 3 — Deploy the web app

1. In the Apps Script editor: **Deploy › New deployment**.
2. ⚙ **Select type › Web app**.
3. Description: `FOL Maintenance 1.1.0`. **Execute as: Me**. **Who has access: Anyone**.
4. **Deploy**, then copy the **Web app URL**. It looks like
   `https://script.google.com/macros/s/AKfy…/exec`.
5. Test it: paste the URL into a browser tab. You should see text starting with `{"ok":true,"backendVersion":"1.1.0"`.

### Step 4 — Publish the app on GitHub Pages

1. Create a repository on GitHub, for example `fol-maintenance`, and upload everything in this folder
   **except** the database workbook (`.gitignore` blocks it if you use Git).
   Note: GitHub Pages on a free account needs a **public** repository. The code, the adapter ID list and the
   web app URL are then visible to anyone who finds the repository; the spare parts listing and all records
   stay in your private sheet.
2. Open `assets/js/config.js` on GitHub (✏ edit) and paste your URL:
   ```js
   webAppUrl: 'https://script.google.com/macros/s/AKfy…/exec',
   ```
   Commit the change.
3. Repository **Settings › Pages › Build and deployment**: Source **Deploy from a branch**, Branch **main**,
   folder **/ (root)**, **Save**.
4. After 1–2 minutes the site is at `https://<your-user>.github.io/fol-maintenance/`.

### Step 5 — Check the connection

Open the site, enter your name, go to **Settings**. **Connection to the Google Sheet** should say
**Connected**, show the spreadsheet name, backend version 1.1.0, time zone Asia/Kuala_Lumpur and every tab
**OK**. If not, the page lists what to check.

---

## 5. Day-to-day use

**Wafer adapters › Check**: choose the machine, type the number (or pick from *not yet checked*), choose the
condition (+ reasons for Wear and Tear / Under PM), optional remarks, **Save check**. The date, time and the
logged-in name are saved automatically and shown in *Latest checks*, the Inventory list and each adapter's history.
**Size and expanding type are asked only at an adapter's first check**; after that they are shown as details,
with **Edit details** if they change (the change is logged). An adapter already checked this period is blocked
unless **Record as a re-check** is ticked (e.g. after repair); both checks stay in the history and the newer one counts.

**Wafer adapters › Send to vendor** (same flow as the Android wafer app): an adapter checked as **Wear and
Tear** is quarantined and appears under *Waiting to be sent* (the tab shows a red count).
**Mark as sent to vendor** → it moves to *At vendor*, and its W&T remark gets `- Sent to vendor 28 Nov 2026`.
**Received back** → it is recorded in the current month as **Good - In Use** with the remark
`Good - Received from vendor 3 Dec 2026 (was W&T: Bent inner ring)`, and the W&T remark gets
`- Received back 3 Dec 2026`. Each step has **Undo**. Adapters still waiting or at the vendor carry over to the
next month. While an adapter is at the vendor, new checks of it are blocked.

**Wafer adapters › Inventory**: coverage per machine (checked / not yet checked / at vendor), period selector
(past months stay available), search and filters, CSV of the list or of the period's checks. Tap an adapter
for its details, full history, **Record a check**, or **Mark inactive** (scrapped/lost, with a reason) /
**Restore**. **Adapters**: add new adapters (`113, 115-118`).

**Spare parts › Racks** (same idea as the SMT Compactor Listing app): the 12 racks are shown as compactor end
panels, numbered **12 → 1** by default, with a red/amber dot when a rack has out-of-stock / low-stock parts.
Tap a rack to see its levels and boxes, then tap a box to see its parts by compartment; **Add part here** fills
in the location. **Search**: part number, description, MC model or a location like `7D-2`; part numbers match
without spaces or dashes (`73 00389` finds `73-00389`); **Locate** opens the rack, flashes the box and
highlights the part. Tap a part to change quantity (− / +), availability, location or details. **Add part**
warns if the part number is already stored elsewhere. **Archive** hides a part without deleting it. If someone
else saved the same part after you opened it, your save is refused and the latest values are shown.

**Settings › Compactor layout**: rack numbering (12 → 1 or 1 → 12), level A at the top or bottom, box order,
and the boxes and compartments of each rack level (add a box, change its compartments, remove an empty box).
These are shared by everyone and every change is logged.

**Settings › Activity log**: filter by date, name, module, action and outcome; **Download shown (CSV)** or
**Download full log (CSV)**. Saves that never reached the sheet (no network) are kept on that device and
listed as *this device only*.

---

## 6. Configuration

| What | Where | Needs a new deployment? |
|---|---|---|
| Web app URL, app name, subtitle, version, demo on/off, request timeout | `assets/js/config.js` | Commit to GitHub only |
| Rack numbering, level order, box order; boxes and compartments of each level | App: **Settings › Compactor layout** (saved in AppConfig and CompactorLayout) | No |
| Check period (month/week), machines + ID letters, sizes, expanding types, Wear and Tear and PM reasons, availability options, units, number of racks, level letters, box numbers, compartment names, low-stock highlight on/off, name list, save limit | Sheet tab **AppConfig** (Value column) | No — press Refresh in the app |
| Screen labels, help text | `assets/js/schema.js` | Commit to GitHub only |
| Sheet column names, validation rules, remark wording, condition list | `apps-script/Code.gs` (`TABS`, `CONDITIONS`, `validatePart_`, `composeRemarks_`) | Yes — see "Updating" |
| Colours, fonts, spacing | `assets/css/app.css` (top) | Commit to GitHub only |

**Low-stock highlighting** is on by default and only applies to parts with a **Reorder At** value: the part
is highlighted when Qty ≤ Reorder At. No part has a Reorder At value yet, so nothing is highlighted until
you set one. When Qty is set to 0 the form suggests *Out of stock*; when a count above 0 is entered on an
*Out of stock* or *Not counted* part it suggests *Available*. The user can change either.

### Updating and versioning

- Version numbers follow **MAJOR.MINOR.PATCH** (now 1.1.0). Change `version` in `config.js` and
  `BACKEND_VERSION` in `Code.gs` together, and add a line to `CHANGELOG.md`. Settings shows both versions and
  warns if they differ.
- **Frontend change**: commit to GitHub; Pages republishes in a minute or two (users may need to reload).
- **Backend change**: paste the new `Code.gs`, Save, then **Deploy › Manage deployments › ✏ Edit ›
  Version: New version › Deploy**. The URL stays the same. (A *New deployment* would create a new URL.)
- **Upgrading a sheet set up with 1.0.0**: paste the 1.1.0 `Code.gs`, run **FOL Maintenance › Set up / check
  tabs** (it adds `VendorTracking`, `CompactorLayout` — filled from the boxes in SpareParts — and the new
  AppConfig keys), then deploy a new version as above and update the files on GitHub.

---

## 7. Security and access

**What the name login is.** A label. It is stored with every check and change and in the ActivityLog. It
does not prove who the person is, and anyone can type any name.

**Why the web app is set to "Anyone".** A page on github.io can only call the Apps Script web app across
sites if the web app accepts requests without a Google sign-in. So the web app URL works like an unlisted
public address: anyone who has it (it is visible in `config.js` in a public repository) can send the same
requests the app sends. There is **no password or secret in the browser code**, on purpose: anything in a
public page can be read.

**What limits the damage in this version**

- The script runs as you and only touches its own tabs. The sheet itself stays private.
- Every input is validated again on the server (lengths, allowed options, number ranges, dates not in the
  future); text starting with `=` is stored as text, and CSV downloads neutralise formula-like cells.
- Checks are **append-only** (one exception: **Undo received** removes the Good - In Use row the app added on
  receipt, and logs it); parts and adapters are **archived, never deleted**; every change is logged with
  before → after values; Google Sheets **version history** (File › Version history) can restore anything.
- **Save limit**: AppConfig `maxWritesPerMinute` (default 60) caps saves per minute for the whole app and per
  name.
- **Name list**: put the team's names in AppConfig `allowedNames` (e.g. `Danial|Aiman|Hafiz`) to refuse
  saves from any other name. This stops mistakes and casual misuse, not a determined person who knows a name.
- Keep the repository link and web app URL inside the team. If the URL leaks, create a new deployment
  (new URL), archive the old one (Deploy › Manage deployments › Archive) and update `config.js`.

**Safer setup (recommended if IT allows it).** Restrict who can save to signed-in company accounts: deploy the
web app with **Who has access: Anyone within [your organisation]** and serve the page from Google itself
(Apps Script `HtmlService`) instead of GitHub Pages, so every request carries the user's real Google
identity. This is not built into v1.1.0 because it cannot be combined with GitHub Pages; the backend is
already separated so it can be added without redesign. Ask if you want that edition.

---

## 8. Known limitations

- Name entry is identification only (see section 7).
- Needs a network connection to save. If the sheet cannot be reached, nothing is saved and the user is told;
  there is no offline queue yet.
- Apps Script answers in about 1–3 s per save and has daily quotas (ample for a team of this size).
  Very heavy use (tens of thousands of log rows) will slow the log view; the full log stays in the sheet.
- Display order and layout changes in Settings apply to everyone; anyone who can open the app can change them
  (each change is logged).
- GitHub Pages on a free plan requires a public repository (section 4, step 4).
- PM Checklist is a placeholder until its checklist content is provided.

## 9. What was tested

- Backend: `Code.gs` run in Node against an in-memory copy of the database workbook — 96 checks covering
  validation, details asked once / edited, duplicate and re-check rules, conflict detection, the full
  send-to-vendor flow with every undo, archive/restore, compactor layout add/edit/remove, display order,
  name list, save limit, log filters, missing-tab guidance and weekly periods.
- App: Chromium end to end at phone (390 × 844) and desktop (1280 × 900) size against a local stand-in for
  the web app running the same `Code.gs`, using `text/plain` POSTs with no CORS preflight — 221 checks:
  login, module page, check flow with details and re-check, vendor send/receive/undo, inventory, rack map,
  box panel, search and Locate, part edit/add/archive, conflicts, Settings instructions and layout, CSV
  downloads, log filters, network failure, log out, no horizontal scrolling. Demo mode tested separately.
- **Not tested against a real Google account** — do step 5 after deploying.
