# JobFiller (Chrome Extension)

## What it is
A minimal Chrome extension that remembers the user's answers on job application forms and fills them in next time. The user always drives: they navigate and click Next/Submit themselves. When switched ON for a site, the extension fills fields it knows, highlights fields it doesn't, and learns from whatever the user types.

Full design: see `SPEC.md`.

## Tech stack
- Chrome Extension, **Manifest V3**
- **Plain JavaScript**, no framework, **no build step** (must work with "Load unpacked" straight from the repo)
- Storage: `chrome.storage.local` only (with `unlimitedStorage` permission). No servers, no network calls, no external services.
- Tests: unit tests for pure logic (label extraction, normalization, matching) + end-to-end tests with **Playwright (Python, pytest)** loading the unpacked extension against local HTML fixture forms.

## Core rules (never break these)
- **Never click Next, Submit, Apply, or any other button that navigates or sends something.** The extension may only open dropdowns, pick options, tick checkboxes and radio buttons, and press Yes/No answer buttons. The user does a final review and submits.
- **Record every answer the user gives.** Anything they click, select, mark or type as an answer must be saved, whatever the control is made of, except the sensitive fields below, signing dates and agreement boxes. A missed answer is a bug: add a fixture and support the control.
- **Never overwrite a field that already has a value.** Fill empty fields only.
- **Never store passwords** (`type=password`) or fields labeled SSN / social security / date of birth / bank / card. Skip them entirely.
- **Agreement boxes** ("I agree", "I certify"), also as a dropdown or Yes/No question, are never answered or saved, only outlined: the user must read and accept them on every form. Marketing boxes and personal facts (veteran, citizenship, age...) are ticked only if the user ticked the same one before.
- **Long answers** (text areas) are filled only on the site where they were written.
- **Skip file uploads** in MVP. Highlight them so the user attaches the resume manually.
- **All data stays local.** No fetch/XHR to any remote host.
- **Differently worded questions** match only by the strict rules in `matcher.js` (same words, or a listed phrasing). No similarity scores: a missed field is better than a wrong answer.
- **Latest user edit wins.** If the user changes a value the extension filled, the stored answer is updated, so a wrong answer never repeats.
- **Minimal UI.** Do not add buttons, settings, or screens that are not in SPEC.md. When in doubt, leave it out.
- The ON/OFF switch is **per site**. Where it is OFF, content scripts do nothing at all (no scanning, no highlighting, no saving).

## Conventions
- Keep pure logic (label extraction, key building, matching) in `src/lib/` as plain functions so it is easy to unit test.
- Content scripts are listed in order in `src/lib/loader.js` and share scope (no ES modules in content scripts, no bundler).
- Site access is asked per site when the user switches it ON (`optional_host_permissions`). Never add fixed `host_permissions` or `content_scripts` matches.
- Set input values with the native value setter + dispatch `input` and `change` events, so React/Angular-controlled forms register the value.
- Use `async/await` with `chrome.storage.local`.
- Small files, clear names, comments only where behavior is non-obvious.
- Every bug fix in matching or filling gets a fixture form in `tests/e2e/fixtures/` that reproduces it.

## Project structure
```
manifest.json
src/
  background.js # loads the content scripts on sites the user has allowed
  lib/          # storage.js, labels.js (normalize + classify), matcher.js, dates.js (availability dates), loader.js (loads the content scripts; shared by background and popup)
  content/      # fields.js (find, label, read, write), widgets.js (Workday and react-select dropdowns, search boxes, split dates), badge.js, content.js (fill, outline, learn, observe)
  popup/        # popup.html/js/css: ON/OFF toggle for the site, answer counter
icons/
tests/
  unit/
  e2e/
    fixtures/   # fake job application forms (plain HTML, React-style, multi-step)
```

## Releases
- The Chrome Web Store copy is built from `main`. Status and update steps: SPEC.md section 9.
- Do not change the version in `manifest.json` until the next store upload is planned.
- Store claims (`docs/store-listing.md`, `PRIVACY.md`, README) must stay true for the code: if a change affects what is stored, accessed or promised, update them in the same commit.
- The repo is public: fixtures, store pictures and examples use made-up people and companies, never details from the user's screenshots.

## Troubleshooting
- Switch ON but nothing happens on the page: Chrome may not have started the background script (seen with a full disk). Opening the popup loads the scripts again (`ensureLoaded` in `src/lib/loader.js`). Check `chrome://extensions` for errors and the free disk space.

## Commands
- Load: chrome://extensions → Developer mode → Load unpacked → select repo root
- Store package: `zip -r jobfiller.zip manifest.json src icons` (raise the version in `manifest.json` first; `*.zip` is git-ignored)
- Store pictures: `.venv/bin/python docs/store/make_images.py`
- Unit tests: `node --test tests/unit/*.test.js`
- E2E tests: `.venv/bin/pytest -v tests/e2e` (setup: `python3 -m venv .venv && .venv/bin/pip install pytest playwright && .venv/bin/playwright install chromium`)
