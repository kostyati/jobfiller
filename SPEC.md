# JobFiller — Design Spec

## 1. Problem
Applying to 10 jobs on the same company career site means filling out the same form 10 times. ~5 minutes each. The questions are 95% identical between job 1 and job 2.

## 2. Solution in one sentence
A Chrome extension that remembers what you typed on a career site and fills it in for you on the next application, so you only answer what's new and click Next.

## 3. Design principles
- **Simple tool for a simple job.** One switch. No setup wizard, no profile form, no accounts.
- **The user drives.** The extension never navigates, never clicks Next/Submit, never sends anything.
- **Learn by watching.** There is no separate "record" step. While the extension is ON, whatever the user clicks, selects, marks or types as an answer **must be recorded**, whatever the control is made of. An answer that is not recorded is a bug. The only exceptions are passwords, SSN, date of birth, bank and card details, signing dates, files, and fields with nothing that tells what is asked.
- **Local and private.** Everything lives in `chrome.storage.local` on the user's machine.

---

## 4. How it works (user flow)

### First application on a site (learning)
1. User installs the extension and turns it **ON** for the site (popup toggle).
2. User opens job 1 on `careers.acme.com` and clicks Apply.
3. Form loads. The extension knows nothing yet, so every field gets an **orange outline** ("you fill this").
4. User fills the form as usual. Each answer is saved the moment the field changes.
5. User clicks Next. Next page, same thing. User clicks Submit.

### Second application on the same site (autofill)
1. User opens job 2 on `careers.acme.com` and clicks Apply.
2. The extension recognizes the fields (same labels) and **fills them instantly**. Filled fields get a **green outline**.
3. A new question appears that wasn't on job 1 → **orange outline**. User answers it → saved.
4. User reviews and clicks Next / Submit.

Target: ~5 minutes per application → ~1 minute.

### Correcting a mistake
- User changes a green (auto-filled) value on the page → the new value replaces the stored answer. Latest edit always wins.

> Note: "record mode" and "autofill mode" were merged into one ON state on purpose. Recording is just autofill on a page where nothing is known yet. One switch instead of two.

---

## 5. UI (the entire UI)

### Popup (toolbar icon)
```
┌──────────────────────────┐
│ JobFiller           [ON] │
│ careers.acme.com         │
│ 23 answers saved         │
│ ☕ Buy me a coffee        │
└──────────────────────────┘
```
- ON/OFF toggle for the current site (remembered). Everywhere else the extension does nothing.
- On shared job boards (Greenhouse, Lever, Ashby...) each company counts as its own site
- Current site + number of saved answers for it
- One small Buy me a coffee link at the bottom. No other prompts or reminders, and nothing on application pages.

### On the page
- **Green outline** = filled from memory
- **Orange outline** = unknown, needs you
- **Gray dashed outline** = skipped on purpose (file upload, password)
- **Small badge**, bottom-right corner: `Filled 12 · 3 need you`. Clicking it scrolls to the next orange field. Hidden when the extension is OFF or the page has no form fields.

That's it. No other screens.

---

## 6. Field recognition

### Which elements
- MVP: native `input` (text, email, tel, url, number, date), `textarea`, `select`, radio groups, checkboxes.
- Skipped: `password`, `hidden`, `file` (highlighted gray), sensitive labels (SSN, social security, date of birth, bank, card number).
- Workday controls: button dropdowns, search boxes that add tags, and split month/day/year dates. The extension opens the list and picks the saved option; if the option is missing it closes the list and leaves the field orange.
- Dropdowns with a filter box (Greenhouse, react-select and similar): learned and filled. The extension opens the list, searches for the saved answer if it is not shown, and picks it. If there is no such option, the box is cleared and stays orange. A country shown only as its dialing code ("+1") is saved by the name of the option picked.
- Radio buttons, checkboxes and dropdowns built from other elements (Rippling, Radix, MUI and similar) are recognized by their accessibility roles, learned and filled like native ones. Hidden native radio buttons count if their text is visible.
- Questions answered with a pair of Yes and No buttons (Ashby) work like radio buttons.
- Dropdowns without any such role: not recognized yet.
- Text-like inputs (text, email, tel, url, number) share the type `text`, so "Email" matches across sites.
- Ignored: search boxes, and invisible text inputs (possible bot traps).
- "Date" / "Today's date" / signature date: filled with today's date, never remembered.
- Availability dates ("Available to start", "Earliest start date"): filled with today's date, or with the user's own date while it is still ahead. One date is shared by all sites and written in each field's format (from its type, or a hint such as `MM/DD/YYYY`). On Workday all boxes of a date are typed digit by digit in one go, because Workday rejects a date that is left half entered; a date with an unknown part is not filled, and one the page rejects is taken out again. If the user clears it, it stays empty on that site. A plain "Start date" is a normal question, because in work history it means a past job.

### Agreements
- "I agree / certify / acknowledge..." boxes are never ticked or saved, even if the user ticked the same one before. The same goes for dropdowns and Yes/No questions that ask for agreement, by their question or by an "I agree" answer. They get an orange outline, so the user reads and accepts the terms on every form.
- Marketing boxes (emails, texts, talent community) are ticked only if the user ticked the same one before.
- Personal facts ("I certify that I am a veteran / 18 / authorized to work") are never assumed; they follow the user's earlier answer.
- If the user unticks a box, that is remembered.
- The user reviews everything before clicking Submit.

### Label extraction (first match wins)
1. `<label for="id">`
2. Wrapping `<label>`
3. `aria-labelledby` / `aria-label`
4. `<fieldset><legend>` (radio groups, checkbox groups)
5. Nearby preceding text
6. `placeholder`
7. `name` / `id` attribute

### Field key
`normalize(label) + "|" + fieldType`
- normalize = lowercase, trim, collapse spaces, strip `*`, `(required)`, trailing `:`.
- Example: `"First Name *"` (text) → `first name|text`

### Matching order
1. **Same site** (hostname) + same key → fill.
2. **Any other site** + same key → fill (green), latest answer first. Covers name/email/phone across companies for free. Not for long answers (text areas, or over 100 characters) or fields known only by `name`/`id`.
3. Same meaning, different wording → fill. Strict rules only: same words apart from filler, a listed synonym ("Surname" = "Last name"), or a listed question pattern (US work authorization, sponsorship, age 18, how did you hear). Dropdown, radio and text answers can fill each other.
4. No match → orange.

For `select` and radio groups, store the **option text** (e.g. "Yes", "LinkedIn"), not the internal value. Fill only if an option with that text exists, or exactly one equivalent option ("United States" = "United States of America", "Yes" = "Yes, I am"); otherwise orange.

### Embedded forms
Forms inside an iframe follow the switch of the site in the address bar, and their answers are saved under that site.

### Multi-step forms / single-page apps
Many career sites change steps without changing the URL. A `MutationObserver` rescans when new fields appear and fills them.

### Filling safely
- Fill only empty fields.
- Use the native value setter + dispatch `input` and `change` events (required for React/Angular forms).
- Small delay between fields (~50–150 ms) so dependent fields (e.g. State after Country) have time to load.

---

## 7. Storage

`chrome.storage.local`, permission `unlimitedStorage`. Expected size: well under 1 MB even after hundreds of applications.

One entry per site switch and per answer, so tabs saving at the same time cannot overwrite each other.

```json
{
  "site/acme.wd5.myworkdayjobs.com": { "enabled": true },
  "answer/acme.wd5.myworkdayjobs.com/first name|text": {
    "site": "acme.wd5.myworkdayjobs.com",
    "key": "first name|text",
    "label": "First Name",
    "type": "text",
    "value": "Alex",
    "weak": false,
    "updatedAt": "2026-12-15T10:52:00Z"
  }
}
```

`weak` = the label came from `name`/`id`. An empty `value` = the user cleared it; do not fill.

- Saved on field `change` (and `blur` for text).
- When the user clicks Next / Continue / Save / Submit, remaining filled-in answers on the page are saved too (for example from the site's resume autofill). Not checkboxes, and not labels that appear more than once on the page.
- Uninstalling the extension, or moving its folder when loaded unpacked, deletes this data. There is no backup; it is learned again on the next application.
- Saved answers can be viewed and deleted with Chrome's developer tools (see README).
- Not encrypted → never store passwords or sensitive IDs.

---

## 8. Permissions
- `storage`, `unlimitedStorage`
- `activeTab` (lets the popup see which site you are on)
- `scripting` (loads the form scripts on allowed sites, see `src/background.js`; opening the popup repeats this if Chrome failed to start it)
- Site access is optional and asked per site, when the user switches it ON. The same question covers large frames from other sites, because many companies embed their job board's form. Until then no code runs on any page.
- If access is refused or missing, the switch shows OFF.
- Switching OFF stops everything on the site at once; the access itself can be removed in Chrome's extension settings.
- After an update, the new version takes over in pages that are already open, so a form being filled in keeps recording.
- No remote hosts, no `fetch`.

---

## 8a. Bot detection
Design choice: the user drives (navigation, Apply, Next, Submit, CAPTCHAs), the extension only fills fields. This removes most bot signals:
- Real Chrome, real profile, real cookies. No `navigator.webdriver` flag, no headless fingerprint.
- All navigation and clicks are real human events.
- CAPTCHAs are solved by the user.
- Same behavior class as Chrome autofill and password managers, which sites accept.

Remaining low risks and mitigations:
- **Synthetic events** (`isTrusted = false` on dispatched input/change). Rarely checked on career sites. If a filled value doesn't stick (the site clears it), mark the field orange so the user types it.
- **Fill speed.** Whole page filled in ~1 s. Keep the 50–150 ms delay between fields. The user's own scrolling, clicking and reviewing provides human signals.
- **Visible DOM changes.** Outlines and badge are visible to page scripts. Use neutral class names and remove all markers when the extension is OFF.
- **Volume.** Dozens of applications per day on one site can look like spam to the ATS itself (not a bot check). Apply only to relevant roles.

## 9. Distribution
- MVP: GitHub repo → user downloads → `chrome://extensions` → Developer mode → **Load unpacked**.
- Chrome Web Store: 0.8.2 submitted for review on 2026-12-17, unlisted, published automatically once it passes. Public after a few weeks of real use. Listing texts, permission reasons and data declarations are in `docs/store-listing.md`, the pictures in `docs/store/` (`make_images.py` remakes them), the privacy policy is `PRIVACY.md`.
- Updates: raise the version in `manifest.json`, build the zip, upload it in the dashboard. Chrome updates installed copies by itself. Do not upload while a review is running unless something is badly broken: collect fixes for the next version.
- A store copy has its own storage, so answers saved by an unpacked copy do not carry over. Move them by hand before removing the unpacked copy (no export feature, see "Later, if needed").
- Free. Support only through the Buy me a coffee link (popup, README, `.github/FUNDING.yml`). Tips unlock nothing. A paid "smart fill" is only an idea from the marketing plan, not decided: it would conflict with the no-network and strict-matching rules.
- Works in Chrome, Edge, Brave (all Chromium).

---

## 10. Out of scope (MVP)
- Clicking Next/Submit, navigation, job search
- Resume upload (user attaches manually)
- Multiple profiles / role-specific answers
- Cloud sync, accounts
- AI answers

## 11. Known risks
- **Workday custom widgets.** Workday uses button-based dropdowns and custom date pickers, not native `select`. Supported through `src/content/widgets.js`, which depends on Workday's current page structure and may need updates when it changes.
- **Repeated labels.** Work history repeats "Company", "Job title"... Every copy gets the same last answer. Deferred until it causes trouble.
- **Same label, different meaning.** e.g. "Why are you interested in this role?" — a per-job answer. Filled only on the same site; the user edits it (green → user edits → saved). Phase 2: "don't remember this field" option.
- **Weird labels.** Some sites have no usable labels. Fallback is `name`/`id`, which usually stays stable between jobs on the same site.

---

## 12. Build order (MVP)
1. [done] Manifest, icons, storage, popup with per-site toggle
2. [done] Label, matching and classification logic + unit tests
3. [done] Learn, fill, outlines, badge, multi-step and embedded forms + E2E tests
4. [done] First trial on real career sites and Workday applications
5. [done, confirmed on a real Workday application] Workday dropdowns and date pickers
6. [ongoing] The user applies with it and reports misses; each one becomes a fixture
7. [in review] Chrome Web Store release, see section 9

## Later, if needed
- **Saved answers page** (list, search, edit, delete, export / import). Left out on purpose: the form itself shows every answer before submitting, and fixing it there updates the saved one.
- Smaller option first: two popup links, **Export / Import** and **Delete all answers**.
- Reconsider if answers get lost, when moving to another computer, or if other users ask.

## Phase 2
- "Don't remember this field" per field
- Optional resume attach from a stored file

## Phase 3
- AI: suggest answers for new questions from saved answers + resume, user confirms
