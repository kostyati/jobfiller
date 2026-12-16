// Dropdowns and dates that are not native form fields:
//   'list'   a button or other element that opens a listbox
//   'choice' a radio button or checkbox built from another element
//   'prompt' a search box that adds the chosen options as tags
//   'date'   one month/day/year box of a split date
//   'combo'  a text box that filters a list (Greenhouse, react-select and similar)
// Opening a list and clicking an option in it are the only clicks made here.

const PROMPT_BOX = '[data-automation-id="multiSelectContainer"], [data-uxi-widget-type="multiselect"]';
const DATE_BOX = '[data-automation-id="dateInputWrapper"]';
const FIELD_BOX = '[data-automation-id^="formField"]';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, timeout) {
  const end = Date.now() + timeout;
  for (;;) {
    const result = check();
    if (result || Date.now() > end) return result;
    await wait(50);
  }
}

function widgetKind(el) {
  if (['SELECT', 'TEXTAREA'].includes(el.tagName)) return null;
  if (el.tagName !== 'INPUT') return isChoice(el) ? 'choice' : 'list';
  if (el.closest(PROMPT_BOX)) return 'prompt';
  if (/^dateSection/.test(el.dataset.automationId || '')) return 'date';
  // Boxes that open a calendar or another dialog are not dropdowns.
  if (isCombobox(el) && TEXT_TYPES.includes(el.type) && !dateFormat(el.placeholder) &&
    !['dialog', 'grid', 'tree'].includes(el.getAttribute('aria-haspopup'))) return 'combo';
  return null;
}

// react-select shows the choice next to its text box; other comboboxes put it in the box itself.
const reactSelectValue = (el) => el.closest('[class*="value-container"], [class*="ValueContainer"]');

// Text box -> full text of the option picked last. Some dropdowns then show only a part of
// it: Greenhouse turns "Canada +1" into "+1", which could be several countries.
const pickedOptions = new WeakMap();

function notePickedOption(event) {
  const box = document.activeElement;
  if (!box || widgetKind(box) !== 'combo') return;
  const option = event.type === 'pointerdown'
    ? visibleOptions().find((o) => o.contains(event.target))
    : ['Enter', 'Tab'].includes(event.key) && document.getElementById(box.getAttribute('aria-activedescendant'));
  if (option) pickedOptions.set(box, collapse(optionText(option)));
}

const isDialCode = (text) => /^\+\d{1,4}$/.test(text);

// Part of the widget that is actually visible; the inputs themselves can be tiny or transparent.
const widgetBox = (el) =>
  el.closest(PROMPT_BOX) || el.closest(DATE_BOX) || reactSelectValue(el)?.parentElement || el;

// A button without type="button" would submit its form, so it is never clicked.
const isSafeToClick = (el) =>
  (el.tagName !== 'BUTTON' || el.type === 'button' || !el.form) && !el.closest('a[href], header, nav, [role=navigation], [role=menu]');

// "month", "day" or "year" for one box of a split date.
const datePart = (el) =>
  /month|day|year/i.exec(`${el.dataset.automationId} ${el.getAttribute('aria-label')}`)?.[0].toLowerCase();

const dateParts = (el) => [...(el.closest(DATE_BOX)?.querySelectorAll('input') || [el])];

function widgetLabel(el, kind) {
  const box = el.closest(FIELD_BOX);
  const boxLabel = box?.querySelector('legend, label');
  const question =
    (boxLabel && textOf(boxLabel)) || groupLabel(groupAround([el], (c) => c === el));
  if (kind === 'date') {
    return `${cleanLabel(question || precedingText(widgetBox(el)))}: ${datePart(el) || 'date'}`;
  }
  // aria-label comes last: Workday puts the current value in it ("Select One Required").
  return ownLabelText(el) || question || labelledBy(el) || precedingText(widgetBox(el)) || ariaLabel(el);
}

const tagText = (tag) => collapse(tag.getAttribute('title')) || collapse(tag.textContent);

// Several tags are kept as one answer, one per line.
function readWidget(el, kind) {
  if (kind === 'date') return el.value;
  if (kind === 'prompt') {
    const tags = el.closest(PROMPT_BOX).querySelectorAll('[data-automation-id="selectedItem"]');
    return [...tags].map(tagText).filter(Boolean).join('\n');
  }
  if (kind === 'combo') {
    const box = reactSelectValue(el);
    if (!box) return collapse(el.value);
    const tags = [...box.querySelectorAll('[class*="multi-value__label"]')];
    const chosen = tags.length ? tags
      : [...box.querySelectorAll('[class*="single-value"], [class*="singleValue"], [class*="multiValue"]')];
    const shown = chosen.map((n) => collapse(n.textContent)).filter(Boolean).join('\n');
    const picked = pickedOptions.get(el);
    return isDialCode(shown) && picked?.endsWith(shown) ? withoutDialCode(picked) : shown;
  }
  if (el.hasAttribute('data-placeholder')) return '';
  const text = collapse(el.textContent.replace(/\u200b/g, ''));
  return PLACEHOLDER_OPTION.test(text) ? '' : text;
}

// Same events, in the same order, as a real click.
function press(el) {
  const options = { bubbles: true, cancelable: true, composed: true, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', options));
  el.dispatchEvent(new MouseEvent('mousedown', options));
  el.dispatchEvent(new PointerEvent('pointerup', options));
  el.dispatchEvent(new MouseEvent('mouseup', options));
  el.click();
}

function pressKey(el, key, keyCode) {
  const options = { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', options));
  el.dispatchEvent(new KeyboardEvent('keyup', options));
}

function setText(el, text) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  // The prototype setter bypasses React's own value tracking, so React sees a change.
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

const optionText = (option) =>
  option.querySelector('[data-automation-label]')?.dataset.automationLabel || option.textContent;

const visibleOptions = () =>
  [...document.querySelectorAll('[role=option], [id^="react-select-"][id*="-option-"]')].filter(
    (o) => isShown(o) && !o.querySelector('a[href]') && !o.closest('a[href]') &&
      !o.closest('[data-automation-id="selectedItemList"]') &&
      !o.querySelector('[data-automation-id="selectedItem"]')
  );

// ignore: options already on screen before opening, which belong to something else.
function matchingOption(el, value, ignore) {
  const list = document.getElementById(el.getAttribute('aria-controls') || el.getAttribute('aria-owns'));
  const options = visibleOptions().filter((o) => (list ? list.contains(o) : !ignore.has(o)));
  return options[findOption(options.map(optionText), value)];
}

async function chooseFromList(el, value) {
  // A list that is still closing swallows the click on the next dropdown.
  await waitFor(() => !visibleOptions().length, 1500);
  const before = new Set(visibleOptions());
  const opened = () => visibleOptions().some((o) => !before.has(o));
  press(el);
  if (!(await waitFor(opened, 1000)) && el.getAttribute('aria-expanded') !== 'true') press(el);
  const option = await waitFor(() => matchingOption(el, value, before), 1500);
  if (option) {
    press(option);
    // Workday may replace the button after a choice, so look the current one up by id.
    const current = () => (el.isConnected ? el : el.id && document.getElementById(el.id));
    const isChosen = () => {
      const button = current();
      return button && findOption([readWidget(button, 'list')], value) === 0;
    };
    if (await waitFor(isChosen, 1500)) return true;
  }
  pressKey(el, 'Escape', 27);
  await wait(50);
  if (el.getAttribute('aria-expanded') === 'true') press(el);
  return false;
}

async function chooseFromPrompt(el, value) {
  const isChosen = () => findOption(readWidget(el, 'prompt').split('\n'), value) >= 0;
  const before = new Set(visibleOptions());
  const find = () => isChosen() || matchingOption(el, value, before);

  el.focus({ preventScroll: true });
  press(el);
  let found = await waitFor(find, 700);
  if (!found) {
    // Searching also reaches options nested inside categories.
    setText(el, value);
    pressKey(el, 'Enter', 13);
    found = await waitFor(find, 3000);
  }
  // Workday picks a single search result by itself; pressing it again would undo that.
  if (found instanceof Element && !isChosen()) press(found);
  const done = await waitFor(isChosen, 1500);
  if (el.value) setText(el, '');
  pressKey(el, 'Escape', 27);
  el.blur();
  return Boolean(done);
}

async function chooseFromCombo(el, value) {
  const isReactSelect = Boolean(reactSelectValue(el));
  const isOpen = () => el.getAttribute('aria-expanded') === 'true';
  const before = new Set(visibleOptions());
  const find = () => matchingOption(el, value, before);

  el.focus({ preventScroll: true });
  await wait(50);
  if (!isOpen()) press(widgetBox(el)); // some lists already open on focus
  let option = await waitFor(find, 700);
  if (!option && !el.readOnly) {
    // Long lists (schools, cities) show the option only after a search.
    setText(el, value);
    option = await waitFor(find, 4000);
  }
  let done = false;
  if (option) {
    const old = isReactSelect ? readWidget(el, 'combo') : null;
    pickedOptions.set(el, collapse(optionText(option)));
    option.click();
    done = await waitFor(() => (isReactSelect
      ? readWidget(el, 'combo') !== old
      : findOption([el.value], value) === 0), 1000);
  }
  // Text without a chosen option would look like an answer.
  if (!done && el.value && !el.readOnly) setText(el, '');
  if (isOpen()) pressKey(el, 'Escape', 27);
  el.blur();
  return Boolean(done);
}

// Types a number digit by digit, with a leading zero: Workday then moves on to the next box
// by itself and does not pull the focus back.
async function typeNumber(el, number) {
  enter(el);
  let typed = '';
  for (const key of String(number).padStart(2, '0')) {
    typed += key;
    const keyCode = key.charCodeAt(0);
    const options = { key, code: `Digit${key}`, keyCode, which: keyCode, bubbles: true, cancelable: true };
    // As with a real key, the text goes in only if the page does not handle the key itself.
    if (el.dispatchEvent(new KeyboardEvent('keydown', options))) setText(el, typed);
    el.dispatchEvent(new KeyboardEvent('keyup', options));
    await wait(30);
  }
  await wait(70);
}

async function clearNumber(el) {
  if (!el.value) return;
  enter(el);
  pressKey(el, 'Backspace', 8);
  if (el.value) setText(el, '');
  await wait(70);
}

function enter(el) {
  el.focus({ preventScroll: true });
  // In a background window the browser sends no focus events.
  if (!document.hasFocus()) el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  el.select();
}

function leave(el) {
  const hadFocus = document.hasFocus() && document.activeElement === el;
  el.blur();
  if (!hadFocus) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

const hasDateError = (el) => /invalid date/i.test(el.closest(FIELD_BOX)?.textContent || '');

// Fills all boxes of one date: numbers = { year, month, day }, as far as the date has them.
// Workday checks the date as soon as the focus leaves it, rejects a half-entered one and then
// mixes up its boxes. So the focus goes straight from box to box and leaves only at the end.
// A date the page did not accept is taken out again.
async function writeSplitDate(el, numbers) {
  const box = el.closest(DATE_BOX);
  const id = el.id;
  // The page may rebuild the boxes while they are being filled.
  const parts = () => {
    const current = box?.isConnected ? box : document.getElementById(id)?.closest(DATE_BOX);
    return current ? [...current.querySelectorAll('input')].filter((e) => datePart(e)) : [];
  };
  const count = parts().length;
  const typed = () => parts().length === count && parts().every((e) => Number(e.value) === numbers[datePart(e)]);
  const eachPart = async (action) => {
    for (let i = 0; i < count; i++) if (parts()[i]) await action(parts()[i]);
    const last = parts().find((e) => e === document.activeElement) || parts().at(-1);
    if (last) leave(last);
  };
  if (!count || parts().some((e) => !numbers[datePart(e)])) return false;

  await eachPart((part) => typeNumber(part, numbers[datePart(part)]));
  await wait(150); // the page checks the date now
  if (await waitFor(() => typed() && !hasDateError(parts()[0]), 2000)) return true;
  await eachPart(clearNumber);
  return false;
}

async function writeWidget(el, kind, value) {
  if (kind === 'list') return chooseFromList(el, value);
  let all = true;
  const choose = kind === 'combo' ? chooseFromCombo : chooseFromPrompt;
  for (const item of value.split('\n')) all = (await choose(el, item)) && all;
  return all;
}
