# Chrome Web Store listing

Texts to paste into the Chrome Web Store developer dashboard.

**Category:** Productivity (Workflow & Planning)
**Language:** English
**Visibility:** Unlisted first
**Privacy policy:** https://github.com/kostyati/jobfiller/blob/main/PRIVACY.md

## Description

Stop typing the same answers into every job application.

JobFiller remembers what you enter on application forms and fills it in on the next one. You check the form and submit it yourself.

How it works
1. Open a job application and switch the extension on for that site.
2. Fill in the form as usual. Your answers are remembered.
3. On the next application, known answers are filled in and marked green. Questions that still need you are marked orange.

Good to know
- It never clicks Next, Submit or Apply.
- It never replaces something already entered in a field.
- It never accepts terms for you. Agreement boxes such as "I agree" are outlined, so you can read and tick them yourself.
- It skips passwords, social security numbers, dates of birth, and bank and card details.
- It runs only on sites you switch on.
- Your answers stay on your computer. No account, no servers, no tracking.

Free and open source: https://github.com/kostyati/jobfiller

## Single purpose

Remembers the user's answers on job application forms and fills them in on later applications.

## Why each permission is needed

- **storage:** keeps the user's answers and the per-site switch on the user's computer.
- **unlimitedStorage:** lets long answers, such as cover letter texts, be kept without hitting the storage limit.
- **activeTab:** lets the popup show which site is open and find a form embedded in it.
- **scripting:** loads the form filler on the sites the user has allowed.
- **Optional access to websites:** job applications are hosted on thousands of company domains, so they cannot be listed in advance. Access is requested for one site at a time, when the user switches the extension on there.

**Remote code:** none.

## Data use

Declare: personally identifiable information, health information (answers to disability questions), and website content (form questions and answers). Everything is stored locally and never sent anywhere, but Google requires declaring [data that stays on the user's computer](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) too. Confirm all three Limited Use statements.

## Pictures

In `docs/store/`, made from a sample form with made-up data. To make them again after a design change: `.venv/bin/python docs/store/make_images.py`.

- Screenshots, 1280x800: `screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png`
- Small promotional tile: `promo-440x280.png`
- Store icon, 128x128: `icons/icon128.png`
