# JobFiller

A small Chrome extension that remembers your answers on job application forms and fills them in next time.

Career sites ask the same questions for every job. Fill in the form once, and on the next application you only answer what is new.

- **You stay in control.** The extension never clicks Next, Submit or Apply. You review the form and send it yourself.
- **It learns as you type.** There is no profile to set up and no account.
- **Your data stays on your computer.** The extension makes no network requests.

> **Early version.** It works on ordinary web forms and on Workday, Greenhouse, Rippling and Ashby applications. Always check the form before you submit it.

## Installation

The extension is not in the Chrome Web Store, so you load it from a folder. You need an up-to-date version of Chrome, or another Chromium browser such as Edge or Brave.

1. Download this repository: click **Code → Download ZIP** on GitHub and unzip it, or use `git clone`.
2. Open `chrome://extensions` in your browser.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.
5. Optional: click the puzzle icon in the toolbar and pin **JobFiller**.

Keep the folder where it is: the browser runs the extension from there, and moving it loses your saved answers. Reload any career site tabs that were already open.

**To update:** replace the files in the same folder (or run `git pull`), click the reload icon on the extension's card in `chrome://extensions`, then reload your open tabs.

## Usage

1. Open a job application and click the extension icon.
2. Turn the switch **on**. Chrome asks whether the extension may run on this site; choose **Allow**. The switch applies to the current site only and is remembered. If the form is embedded from another site, such as Greenhouse, Chrome asks for that one too. If a form gets no outlines, open the popup again: the switch shows off when access is missing.
3. Fill in the form as usual. Your answers are saved as you go.
4. Open the next application. Known answers are filled in for you, and you complete the rest.
5. Review everything, then click Next or Submit yourself.

### What the outlines mean

| Outline | Meaning |
| --- | --- |
| Green | Filled in from your saved answers |
| Orange | Needs your answer |
| Gray, dashed | Skipped on purpose, such as a resume upload or password |

A badge in the bottom-right corner shows the totals, for example `Filled 12 · 3 need you`. Click it to jump to the next orange field.

### Fixing a wrong answer

Change it in the form. Your latest edit replaces the saved answer. Fields that already have a value are never overwritten.

### Good to know

- **Agreement boxes are left for you** ("I agree", "I certify"), also when they are a dropdown or a Yes/No question. They get an orange outline on every form, so you can read the terms before accepting them. Marketing boxes and personal statements, such as veteran status or work authorization, are ticked only if you ticked the same one before.
- **Short answers are shared between sites.** Your name or email saved on one site is filled in on any other site you switch on. Long answers are reused only on the site where you wrote them.
- **Availability dates are filled with today's date.** If you enter a later date, it is reused until it passes. This applies to questions such as "Available to start" or "Earliest start date", not a plain "Start date", which often means a past job.
- **Signing dates** ("Date", "Today's date") are filled with today's date.
- **Slightly different wording is recognized**, such as "Surname" and "Last name". When the match is not certain, the field is left for you.
- **Greenhouse, Lever, Ashby and similar job boards** have a separate switch for each company.

## Privacy

- Answers are kept in your browser's local extension storage. They are **not encrypted**, so anyone with access to your browser profile could read them.
- Passwords are never saved. Fields labeled as social security number, date of birth, bank or card details are skipped too.
- It has access only to sites you switch on and allow in the browser's prompt. See the [privacy policy](PRIVACY.md).
- Removing the extension deletes all saved answers.

### See or delete your saved answers

1. Click the extension icon to open the popup.
2. Right-click inside the popup and choose **Inspect**.
3. Open the **Console** tab and run one of these commands.

Show every saved answer:

```js
console.table(await loadAnswers())
```

Delete everything, including which sites are switched on. This cannot be undone:

```js
await chrome.storage.local.clear()
```

## Current limitations

- There is no screen for saved answers and no backup. You can still [see or delete them](#see-or-delete-your-saved-answers).
- Resumes and other files must be attached by hand.
- Repeated fields, such as several "Company" boxes in work history, all get the same answer.
- Some less common custom dropdowns are not supported yet. You fill those in yourself, and they may not be outlined.

## Development

The extension is plain JavaScript (Manifest V3) with no dependencies and no build step. See [SPEC.md](SPEC.md) for the full design.

Unit tests (requires Node.js):

```sh
node --test tests/unit/*.test.js
```

End-to-end tests (requires Python 3):

```sh
python3 -m venv .venv
.venv/bin/pip install pytest playwright
.venv/bin/playwright install chromium
.venv/bin/pytest -v tests/e2e
```

If a form is not filled correctly, please open an issue with the site, the question's wording and what happened. Leave out your personal answers.

## Support

JobFiller is free. If it saves you time, you can [buy me a coffee](https://buymeacoffee.com/kostyatitov). Tips unlock nothing.

## License

[MIT](LICENSE)
