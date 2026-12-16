// Finding form fields on the page, and reading and setting their values.
// A field is { type, els, el, label, weak, required, context, skip, custom, widget }.
// Radio buttons with the same name are one field; every other control is its own field.

const TEXT_TYPES = ['text', 'email', 'tel', 'url', 'number'];
const CONTROLS = 'input:not([type=hidden]), textarea, select, button[aria-haspopup=listbox]';

function fieldType(el) {
  if (el.tagName === 'BUTTON') return isSafeListButton(el) ? 'select' : null;
  // Custom dropdowns share the type of native ones, so their answers match each other.
  if (widgetKind(el) === 'prompt') return 'select';
  if (el.tagName === 'TEXTAREA') return 'textarea';
  if (el.tagName === 'SELECT') return el.multiple ? null : 'select';
  // Text-like inputs share one type, so "Email" matches whether a site uses text or email.
  if (TEXT_TYPES.includes(el.type)) return 'text';
  return ['date', 'radio', 'checkbox', 'file', 'password'].includes(el.type) ? el.type : null;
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
  if (el.disabled || el.readOnly || el.matches(':disabled')) return false;
  if (el.closest('[role=listbox]') && !el.closest(PROMPT_BOX)) return false;
  // Workday keeps a hidden text input next to each dropdown button.
  if (el.tagName === 'INPUT' && el.parentElement?.querySelector(':scope > button[aria-haspopup=listbox]')) return false;
  if (isShown(widgetKind(el) ? widgetBox(el) : el)) return true;
  return ['radio', 'checkbox', 'file'].includes(type) && [...(el.labels || [])].some(isShown);
}

function textOf(node) {
  if (node.nodeType === Node.TEXT_NODE) return collapse(node.textContent);
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, noscript, button')) return '';
  const copy = node.cloneNode(true);
  copy.querySelectorAll('input, textarea, select, button, script, style, noscript').forEach((n) => n.remove());
  return collapse(copy.textContent);
}

function ariaLabel(el) {
  const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
  const text = ids.map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(' ');
  return collapse(text) || collapse(el.getAttribute('aria-label'));
}

const ownLabelText = (el) => [...(el.labels || [])].map(textOf).find(Boolean) || '';

// Closest text before the element, giving up once it would belong to another control.
function precedingText(el) {
  const own = [...(el.labels || [])];
  let node = el;
  for (let depth = 0; depth < 5 && node && node !== document.body && node.tagName !== 'FORM'; depth++) {
    for (let prev = node.previousSibling; prev; prev = prev.previousSibling) {
      if (own.includes(prev)) continue;
      if (prev.nodeType === Node.ELEMENT_NODE) {
        if (prev.matches(CONTROLS) || prev.querySelector(CONTROLS)) return '';
        if (prev.matches('label[for], h1, h2')) return '';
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

const optionLabel = (el) => ownLabelText(el) || ariaLabel(el) || followingText(el) || el.value;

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
  if (widgetKind(el)) return widgetLabel(el, widgetKind(el));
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

function describeField(type, els) {
  const el = els[0];
  const raw = rawLabel(type, els);
  const identifiers = `${splitIdentifier(el.name)} ${splitIdentifier(el.id)}`;
  // A short box label such as "I agree" only makes sense with the text before it.
  const context = type === 'checkbox' && raw.length < 30 ? `${raw} ${precedingText(el)}` : raw;
  const legend = el.closest('fieldset')?.querySelector(':scope > legend');
  const about = [raw, legend ? textOf(legend) : '', identifiers];
  return {
    type, els, el, context,
    label: cleanLabel(raw) || el.name || el.id,
    weak: !cleanLabel(raw),
    required: els.some((e) => e.required || e.getAttribute('aria-required') === 'true') || hasRequiredMark(raw),
    skip: type === 'file' || type === 'password' || about.some(isSensitive) ||
      /^(cc-|bday|one-time-code|.*password)/.test(el.autocomplete || ''),
    widget: widgetKind(el),
    custom: !widgetKind(el) && isCombobox(el),
  };
}

function collectFields() {
  const radios = new Map();
  const groups = [];
  for (const el of document.querySelectorAll(CONTROLS)) {
    const type = fieldType(el);
    if (!type || !isUsable(el, type)) continue;
    if (type === 'radio' && el.name) {
      const id = radios.get(el.form) || radios.set(el.form, new Map()).get(el.form);
      if (id.has(el.name)) {
        id.get(el.name).push(el);
        continue;
      }
      const els = [el];
      id.set(el.name, els);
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

const PLACEHOLDER_OPTION = /^$|^[-–—.\s]+$|^[-–—\s]*(select|choose|please|pick)\b/i;

// Current answer: text, option text, or true/false. Empty answers are '' (or false).
function readValue({ type, els, el, widget }) {
  if (widget) return readWidget(el, widget);
  if (type === 'checkbox') return el.checked;
  if (type === 'radio') {
    const checked = els.find((e) => e.checked);
    return checked ? cleanLabel(optionLabel(checked)) : '';
  }
  if (type === 'select') {
    const option = el.selectedOptions[0];
    if (!option || option.value === '' || PLACEHOLDER_OPTION.test(option.text)) return '';
    return collapse(option.text);
  }
  return el.value;
}

// Puts a saved answer into an empty field. Returns false if the field has no such option.
async function writeValue({ type, els, el, widget }, value) {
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
    const index = findOption([...el.options].map((o) => o.text), value);
    if (index < 0) return false;
    el.selectedIndex = index;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  setText(el, value);
  return true;
}

// Visible element to outline for a field.
function outlineTarget({ type, els, el, widget }) {
  if (widget === 'prompt' || (widget && !isShown(el))) return widgetBox(el);
  if (type === 'radio' && els.length > 1) {
    let box = el.parentElement;
    while (box && !els.every((e) => box.contains(e))) box = box.parentElement;
    return box || el;
  }
  return isShown(el) ? el : [...(el.labels || [])].find(isShown) || el;
}
