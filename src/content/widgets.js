// Workday-style controls that are not native form fields:
//   'list'   a button that opens a listbox
//   'prompt' a search box that adds the chosen options as tags
//   'date'   one month/day/year box of a split date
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
  if (el.tagName === 'BUTTON') return 'list';
  if (el.tagName !== 'INPUT') return null;
  if (el.closest(PROMPT_BOX)) return 'prompt';
  if (/^dateSection/.test(el.dataset.automationId || '')) return 'date';
  return null;
}

// Part of the widget that is actually visible; the inputs themselves can be tiny or transparent.
const widgetBox = (el) => el.closest(PROMPT_BOX) || el.closest(DATE_BOX) || el;

// A button without type="button" would submit its form, so it is never treated as a dropdown.
const isSafeListButton = (el) =>
  (el.type === 'button' || !el.form) && !el.closest('header, nav, [role=navigation], [role=menu]');

function widgetLabel(el, kind) {
  const box = el.closest(FIELD_BOX);
  const boxLabel = box?.querySelector('legend, label');
  const question =
    (boxLabel && textOf(boxLabel)) || groupLabel(groupAround([el], (c) => c === el));
  if (kind === 'date') {
    const part = /month|day|year/i.exec(`${el.dataset.automationId} ${el.getAttribute('aria-label')}`);
    return `${cleanLabel(question || precedingText(widgetBox(el)))}: ${part ? part[0] : 'date'}`;
  }
  // aria-label comes last: Workday puts the current value in it ("Select One Required").
  return ownLabelText(el) || question || precedingText(widgetBox(el)) || ariaLabel(el);
}

const tagText = (tag) => collapse(tag.getAttribute('title')) || collapse(tag.textContent);

// Several tags are kept as one answer, one per line.
function readWidget(el, kind) {
  if (kind === 'date') return el.value;
  if (kind === 'prompt') {
    const tags = el.closest(PROMPT_BOX).querySelectorAll('[data-automation-id="selectedItem"]');
    return [...tags].map(tagText).filter(Boolean).join('\n');
  }
  const text = collapse(el.textContent);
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
  [...document.querySelectorAll('[role=option]')].filter(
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

async function writeWidget(el, kind, value) {
  if (kind === 'list') return chooseFromList(el, value);
  if (kind === 'date') {
    el.focus({ preventScroll: true });
    setText(el, value);
    el.blur();
    return true;
  }
  let all = true;
  for (const item of value.split('\n')) all = (await chooseFromPrompt(el, item)) && all;
  return all;
}
