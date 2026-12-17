// Finding form fields on the page, and reading and setting their values.
// A field is { type, els, el, label, weak, required, agreement, skip, custom, widget, start, today, format }.
// start: asks when the user can start, and takes a date written in `format`. today: a signing date.
// Radio buttons with the same name are one field; every other control is its own field.

const TEXT_TYPES = ['text', 'email', 'tel', 'url', 'number'];
// Besides native fields: radios, checkboxes and dropdowns built from other elements. The native
// inputs hidden inside those are left out, so nothing is counted twice.
const CONTROLS = [
  'input:not([type=hidden]):not([role=radio] *):not([role=checkbox] *)', 'textarea', 'select',
  '[role=radio]:not(input)', '[role=checkbox]:not(input)',
  '[role=combobox]:not(input, select, textarea, :has(input:not([type=hidden])))',
  'button[aria-haspopup=listbox]', 'button[aria-pressed]',
].join(', ');

const isNative = (el) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);

// A question answered with a pair of Yes and No buttons (Ashby). Other toggle buttons are not answers.
const isYesNo = (el) =>
  [...el.parentElement.querySelectorAll(':scope > button[aria-pressed]')]
    .map((b) => collapse(b.textContent).toLowerCase()).sort().join() === 'no,yes';

function fieldType(el) {
  if (!isNative(el)) {
    if (!isSafeToClick(el)) return null;
    if (el.matches('button[aria-pressed]')) return isYesNo(el) ? 'radio' : null;
    return widgetKind(el) === 'choice' ? el.getAttribute('role') : 'select';
  }
  // Custom dropdowns share the type of native ones, so their answers match each other.
  if (['prompt', 'combo'].includes(widgetKind(el))) return 'select';
  if (el.tagName === 'TEXTAREA') return 'textarea';
  if (el.tagName === 'SELECT') return 'select';
  // Text-like inputs share one type, so "Email" matches whether a site uses text or email.
  if (TEXT_TYPES.includes(el.type)) return 'text';
  return ['date', 'month', 'time', 'datetime-local', 'radio', 'checkbox', 'file', 'password'].includes(el.type) ? el.type : null;
}

// Text inputs that drive a custom dropdown: typed text is a filter, not the answer.
const isCombobox = (el) =>
  el.tagName === 'INPUT' &&
  (el.getAttribute('role') === 'combobox' ||
    el.hasAttribute('aria-haspopup') ||
    ['list', 'both'].includes(el.getAttribute('aria-autocomplete')));

function isShown(el) {
  if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const box = el.getBoundingClientRect();
  return box.width > 1 && box.height > 1 && box.right + scrollX > 0 && box.bottom + scrollY > 0;
}

// Styled radios, checkboxes and file inputs are often invisible behind a visible label.
// Invisible text inputs are ignored: they may be bot traps.
function isUsable(el, type) {
  if (el.disabled || el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || (el.readOnly && widgetKind(el) !== 'combo')) return false;
  if (el.closest('[role=listbox]') && !el.closest(PROMPT_BOX)) return false;
  // Workday keeps a hidden text input next to each dropdown button.
  if (el.tagName === 'INPUT' && el.parentElement?.querySelector(':scope > button[aria-haspopup=listbox]')) return false;
  if (isShown(widgetKind(el) ? widgetBox(el) : el)) return true;
  if (!['radio', 'checkbox', 'file'].includes(type)) return false;
  return [...(el.labels || [])].some(isShown) || Boolean(wrapperOf(el, type));
}

// Visible element with the text of a hidden radio button or checkbox that has no label.
function wrapperOf(el, type) {
  if (type === 'file' || el.getAttribute('aria-hidden') === 'true') return null;
  const box = el.parentElement;
  return box && isShown(box) && box.querySelectorAll(CONTROLS).length === 1 && textOf(box) ? box : null;
}

// Includes announcements for screen readers, which change while a dropdown is used.
const NOT_LABEL = 'script, style, noscript, button, [aria-live], [id$="-live-region"]';

function textOf(node) {
  if (node.nodeType === Node.TEXT_NODE) return collapse(node.textContent);
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches(NOT_LABEL)) return '';
  const copy = node.cloneNode(true);
  copy.querySelectorAll('input, textarea, select, button, script, style, noscript').forEach((n) => n.remove());
  return collapse(copy.textContent);
}

// Some dropdowns also list themselves as a label; that part is the current value.
function labelledBy(el) {
  const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
  const nodes = ids.map((id) => document.getElementById(id)).filter((n) => n && (isChoice(el) || !el.contains(n)));
  return collapse(nodes.map(textOf).join(' '));
}

const isChoice = (el) => ['radio', 'checkbox'].includes(el.getAttribute('role')) || el.matches('button[aria-pressed]');

function ariaLabel(el) {
  const name = collapse(el.getAttribute('aria-label'));
  return labelledBy(el) || (isGenericLabel(name) ? '' : name);
}

const ownLabelText = (el) => [...(el.labels || [])].map(textOf).find(Boolean) || '';

// Closest text before the element, giving up once it would belong to another control.
function precedingText(el) {
  const own = [...(el.labels || [])];
  let node = el;
  for (let depth = 0; depth < 12 && node && node !== document.body && node.tagName !== 'FORM'; depth++) {
    for (let prev = node.previousSibling; prev; prev = prev.previousSibling) {
      if (own.includes(prev)) continue;
      if (prev.nodeType === Node.ELEMENT_NODE) {
        if (prev.matches(CONTROLS) || prev.querySelector(CONTROLS)) return '';
        // A label that points to another field. Some point to nothing, and those belong here.
        if (prev.matches('h1, h2') || (prev.htmlFor && document.getElementById(prev.htmlFor))) return '';
      }
      const text = textOf(prev);
      if (text) return text.length <= 300 ? text : '';
    }
    node = node.parentElement;
  }
  return '';
}

function followingText(el) {
  for (let next = el.nextSibling; next; next = next.nextSibling) {
    if (next.nodeType === Node.ELEMENT_NODE && next.matches(CONTROLS)) return '';
    const text = textOf(next);
    if (text) return text;
  }
  return '';
}

const optionLabel = (el) => ownLabelText(el) || ariaLabel(el) || (isNative(el) ? '' : textOf(el) || collapse(el.textContent)) || followingText(el) || el.value || '';

const isChecked = (el) => (isNative(el) ? el.checked : (el.getAttribute('aria-checked') || el.getAttribute('aria-pressed')) === 'true');

// Fieldset or group holding only these controls, so its legend describes them.
function groupAround(els, accepts) {
  const group = els[0].closest('fieldset, [role=radiogroup], [role=group]');
  return group && [...group.querySelectorAll(CONTROLS)].every(accepts) ? group : null;
}

function groupLabel(group) {
  if (!group) return '';
  const legend = group.querySelector(':scope > legend');
  return ariaLabel(group) || (legend ? textOf(legend) : '');
}

function rawLabel(type, els) {
  const el = els[0];
  if (widgetKind(el) === 'combo') {
    return ownLabelText(el) || ariaLabel(el) || precedingText(widgetBox(el)) ||
      (isGenericLabel(el.placeholder) ? '' : collapse(el.placeholder));
  }
  if (widgetKind(el) && widgetKind(el) !== 'choice') return widgetLabel(el, widgetKind(el));
  if (type === 'radio') {
    return groupLabel(groupAround(els, (c) => els.includes(c))) || precedingText(el);
  }
  if (type === 'checkbox') {
    const own = optionLabel(el);
    const group = groupAround(els, (c) => c.type === 'checkbox');
    const isList = group && group.querySelectorAll('input[type=checkbox]').length > 1;
    const question = isList ? groupLabel(group) : '';
    return question ? `${question}: ${own}` : own === el.value ? precedingText(el) : own;
  }
  return ownLabelText(el) || ariaLabel(el) || precedingText(el) || collapse(el.placeholder);
}

// How a date has to be typed into this field, or null if it is not a date field.
function dateFormatOf(el, type, raw) {
  if (type === 'date') return ISO_FORMAT;
  if (type !== 'text') return null;
  const described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);
  return [el.placeholder, el.getAttribute('aria-placeholder'), el.dataset.dateFormat, raw, el.title, ...described]
    .map(dateFormat).find(Boolean) || null;
}

// Answers to choose from. A custom dropdown shows them only while it is open.
function optionTexts(type, els) {
  if (type === 'radio') return els.map(optionLabel);
  return [...(els[0].options || [])].map((o) => collapse(o.text)).filter((text) => !PLACEHOLDER_OPTION.test(text));
}

function describeField(type, els) {
  const el = els[0];
  const raw = rawLabel(type, els);
  const identifiers = `${splitIdentifier(el.name)} ${splitIdentifier(el.id)}`;
  // A short box label such as "I agree" only makes sense with the text before it.
  const context = type === 'checkbox' && raw.length < 30 ? `${raw} ${precedingText(el)}` : raw;
  const legend = el.closest('fieldset')?.querySelector(':scope > legend');
  const about = [raw, legend ? textOf(legend) : '', identifiers];
  const widget = widgetKind(el);
  const format = widget ? null : dateFormatOf(el, type, raw);
  const isDate = Boolean(format || widget === 'date');
  return {
    type, els, el, widget, format,
    agreement: type === 'checkbox' ? isAgreement(context)
      : ['radio', 'select'].includes(type) && isAgreementChoice(raw, optionTexts(type, els)),
    start: isDate && isStartDate(raw.replace(/: (month|day|year)$/i, '')),
    today: isDate && isSigningDate(raw),
    label: cleanLabel(raw) || el.name || el.id,
    weak: !cleanLabel(raw),
    unnamed: !cleanLabel(raw) && isGeneratedId(el.name || el.id),
    required: els.some((e) => e.required || e.getAttribute('aria-required') === 'true') || hasRequiredMark(raw),
    skip: type === 'file' || type === 'password' || about.some(isSensitive) ||
      /^(cc-|bday|one-time-code|.*password)/.test(el.autocomplete || ''),
    // A date box that opens a calendar can still be typed into.
    custom: !widget && !format && isCombobox(el),
  };
}

function collectFields() {
  const radios = new Map();
  const groups = [];
  for (const el of document.querySelectorAll(CONTROLS)) {
    const type = fieldType(el);
    if (!type || !isUsable(el, type)) continue;
    const name = isNative(el) ? el.name : el.closest('[role=radiogroup]') || el.parentElement;
    if (type === 'radio' && name) {
      const id = radios.get(el.form) || radios.set(el.form, new Map()).get(el.form);
      if (id.has(name)) {
        id.get(name).push(el);
        continue;
      }
      const els = [el];
      id.set(name, els);
      groups.push([type, els]);
    } else {
      groups.push([type, [el]]);
    }
  }
  const fields = groups
    .map(([type, els]) => describeField(type, els))
    .filter((f) => f.label && !isSearch(f.label) && !f.el.closest('[role=search]'));
  // slot: identifies a field even after the page rebuilds its element ("1st Country on the page").
  const seen = new Map();
  for (const field of fields) {
    const key = fieldKey(field.label, field.type);
    seen.set(key, (seen.get(key) || 0) + 1);
    field.slot = `${key}#${seen.get(key)}`;
  }
  return fields;
}

const PLACEHOLDER_OPTION = /^$|^[-–—.\s]+$|^[-–—\s]*(select|choose|please|pick)\b(?! not\b)/i;

// Current answer: text, option text, or true/false. Empty answers are '' (or false).
function readValue({ type, els, el, widget, format }) {
  if (widget && widget !== 'choice') return readWidget(el, widget);
  if (type === 'checkbox') return isChecked(el);
  if (type === 'radio') {
    const checked = els.find(isChecked);
    return checked ? cleanLabel(optionLabel(checked)) : '';
  }
  if (type === 'select') {
    if (el.multiple) return [...el.selectedOptions].map((o) => collapse(o.text)).join('\n');
    const option = el.selectedOptions[0];
    if (!option || option.value === '' || PLACEHOLDER_OPTION.test(option.text)) return '';
    return collapse(option.text);
  }
  // Some date boxes show their mask ("__/__/____") as the value.
  if (format && !/\d/.test(el.value)) return '';
  return el.value;
}

// Complete date in a start date field as YYYY-MM-DD, or null.
function readStartDate({ el, widget, format }) {
  if (!widget) return parseDate(el.value, format);
  const value = (part) => dateParts(el).find((e) => datePart(e) === part)?.value || '';
  return parseDate(`${value('year')}-${value('month')}-${value('day')}`, ISO_FORMAT);
}

// The date as this field wants it: the whole date, or just its month, day or year.
function startDateText({ el, widget, format }, iso) {
  return formatDate(iso, widget ? { year: 'YYYY', month: 'MM', day: 'DD' }[datePart(el)] || ISO_FORMAT : format);
}

async function writeChoice(type, els, value) {
  const index = type === 'checkbox' ? 0 : findOption(els.map((e) => cleanLabel(optionLabel(e))), value);
  if (index < 0) return false;
  const want = type === 'checkbox' ? value : true;
  const isDone = () => isChecked(els[index]) === want;
  if (!isDone()) els[index].click();
  return waitFor(isDone, 500);
}

// Puts a saved answer into an empty field. Returns false if the field has no such option.
async function writeValue({ type, els, el, widget }, value) {
  if (widget === 'choice') return writeChoice(type, els, value);
  if (widget) return writeWidget(el, widget, value);
  if (type === 'checkbox') {
    if (el.checked !== value) el.click();
    return true;
  }
  if (type === 'radio') {
    const index = findOption(els.map((e) => cleanLabel(optionLabel(e))), value);
    if (index < 0) return false;
    els[index].click();
    return true;
  }
  if (type === 'select') {
    const options = [...el.options];
    const wanted = (el.multiple ? value.split('\n') : [value]).map((v) => findOption(options.map((o) => o.text), v));
    if (wanted.includes(-1)) return false;
    wanted.forEach((index) => { options[index].selected = true; });
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  setText(el, value);
  // Workday and many date pickers accept text only on leaving the field. The field is not
  // really focused, because that could pop up a calendar.
  el.dispatchEvent(new FocusEvent('blur'));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  return true;
}

// Visible element to outline for a field.
function outlineTarget({ type, els, el, widget }) {
  if (['prompt', 'combo'].includes(widget) || (widget && !isShown(el))) return widgetBox(el);
  if (type === 'radio' && els.length > 1) {
    let box = el.parentElement;
    while (box && !els.every((e) => box.contains(e))) box = box.parentElement;
    return box || el;
  }
  return isShown(el) ? el : [...(el.labels || [])].find(isShown) || wrapperOf(el, type) || el;
}
