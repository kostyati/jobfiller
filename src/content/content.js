// Ties it together: while the site is switched on, fill known fields, outline the rest,
// and learn from what the user enters.

(() => {
  if (window.jobFiller) return; // already loaded here
  window.jobFiller = true;

  const SCAN_DELAY = 200;
  const MAX_FILLS_PER_KEY = 20; // stops endless refilling if a page keeps rebuilding a field

  let running = false;
  let answers = [];
  let scanTimer = null;
  let scanning = false;
  let rescan = false;
  let fillCounts = new Map();
  let fillPage = '';
  let lastScrolled = null;
  // Control -> field key at the time. Pages may reuse one control for the next question,
  // and then the old entry no longer applies.
  const touched = new WeakMap(); // edited by the user: never filled again
  const filled = new WeakMap(); // filled by this script
  // Widgets fire no usable change events. Once the user operates one, its value is
  // compared on every scan: field slot -> last known value.
  const watched = new Map();
  const widgetFills = new Map(); // field slots this script filled -> element
  let widgetMisses = new Map(); // field slot -> failed tries, so a missing option is not retried forever
  let lastTyped = 0;

  // Embedded forms belong to the site in the address bar, which is the one switched on.
  function currentSite() {
    try {
      return siteFromUrl(window.top.location.href);
    } catch {
      return siteFromUrl(location.ancestorOrigins[location.ancestorOrigins.length - 1]);
    }
  }

  // Tiny frames are ads, trackers and captchas, not application forms.
  const isTinyFrame = () => window !== window.top && (innerWidth < 250 || innerHeight < 120);

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const isEmpty = (field) => !readValue(field);
  const isTouched = (field) => field.els.some((el) => touched.get(el) === keyOf(field));
  const isFilled = (field) => (field.widget
    ? widgetFills.has(field.slot)
    : field.els.some((el) => filled.get(el) === keyOf(field)));
  const keyOf = (field) => fieldKey(field.label, field.type);
  // In a custom dropdown only the chosen answer may show that it is an agreement.
  const isAcceptance = (field, value) => field.type === 'select' && isAgreementChoice(field.label, [value]);
  const savable = (field) => !field.agreement && !field.skip && !field.unnamed && !field.custom && !isSigningDate(field.label);

  // Today unless the user gave a later date, or undefined if they cleared the field on this site.
  function knownStartDate() {
    const saved = findAnswer(answers, currentSite(), START_KEY)?.value;
    return saved === '' ? undefined : startDate(saved, toIso(new Date()));
  }

  // YYYY-MM-DD for start and signing dates. A signing date is always today and never saved.
  function dateFor(field) {
    if (field.skip || field.custom) return undefined;
    if (field.today) return toIso(new Date());
    return field.start ? knownStartDate() : undefined;
  }

  // Value to fill, or undefined if unknown.
  function answerFor(field) {
    const iso = dateFor(field);
    if (iso) return startDateText(field, iso);
    if (!savable(field) || field.start) return undefined;
    const answer = findAnswer(answers, currentSite(), keyOf(field), field.label);
    return !answer || answer.value === '' || isAcceptance(field, answer.value) ? undefined : answer.value;
  }

  // { year, month, day } for all boxes of a split date, or null unless every box is known.
  function splitDateFor(parts) {
    const iso = dateFor(parts[0]);
    const [year, month, day] = iso ? iso.split('-').map(Number) : [];
    const numbers = {};
    for (const part of parts) {
      const name = datePart(part.el);
      numbers[name] = iso ? { year, month, day }[name] : Number(answerFor(part));
    }
    return parts.every((part) => numbers[datePart(part.el)] > 0) ? numbers : null;
  }

  // 'filled' | 'todo' | 'skip' | null (nothing to show)
  function stateOf(field) {
    if (field.skip) return 'skip';
    if (!isEmpty(field)) return isFilled(field) ? 'filled' : null;
    if (field.type === 'checkbox') {
      // An unticked box is a valid answer, so only ask when one is clearly expected.
      if (isTouched(field) || answerFor(field) === false) return null;
      return field.required || field.agreement ? 'todo' : null;
    }
    // Custom dropdowns do not show their value in the input, so trust that the user handled it.
    return field.custom && isTouched(field) ? null : 'todo';
  }

  function render(fields) {
    const targets = new Map();
    const counts = { filled: 0, todo: 0 };
    for (const field of fields) {
      const state = stateOf(field);
      if (!state) continue;
      targets.set(outlineTarget(field), state);
      if (state === 'todo') counts.todo++;
      if (state === 'filled') counts.filled++;
    }
    for (const el of document.querySelectorAll('[data-jfa]')) {
      if (!targets.has(el)) el.removeAttribute('data-jfa');
    }
    for (const [el, state] of targets) {
      if (el.getAttribute('data-jfa') !== state) el.setAttribute('data-jfa', state);
    }
    if (fields.some((f) => !f.skip)) showBadge(counts, scrollToNext);
    else hideBadge();
  }

  function scrollToNext() {
    const todo = [...document.querySelectorAll('[data-jfa="todo"]')];
    const next = todo[(todo.indexOf(lastScrolled) + 1) % todo.length];
    if (!next) return;
    lastScrolled = next;
    next.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function canFill(field) {
    // Never complete a date that is already started in separate boxes.
    if (field.widget === 'date' &&
      dateParts(field.el).some((el) => touched.has(el) || /\d/.test(el.value))) return false;
    return (
      field.el.isConnected && isEmpty(field) && !isTouched(field) && !isFilled(field) && !watched.has(field.slot) &&
      (fillCounts.get(keyOf(field)) || 0) < MAX_FILLS_PER_KEY
    );
  }

  async function fillFields(fields) {
    if (fillPage !== location.href) {
      fillPage = location.href;
      fillCounts = new Map();
      widgetMisses = new Map();
      // Some sites only adjust the address of the same page, so what is still there counts.
      for (const [slot, el] of widgetFills) if (!el.isConnected) widgetFills.delete(slot);
    }
    for (const field of fields) {
      const value = answerFor(field);
      if (value === undefined || value === false || !canFill(field)) continue;
      if (field.widget) {
        if ((widgetMisses.get(field.slot) || 0) >= 2) continue;
        // Opening a list moves the focus, so do not interrupt typing.
        if (Date.now() - lastTyped < 1500) {
          scheduleScan();
          continue;
        }
      }
      // The boxes of a split date only make sense together, so the first one fills them all.
      const boxes = field.widget === 'date' ? dateParts(field.el) : [];
      const group = boxes.length ? fields.filter((f) => boxes.includes(f.el)) : [field];
      const numbers = boxes.length ? splitDateFor(group) : null;
      if (boxes.length && !numbers) continue;
      if (!(await (numbers ? writeSplitDate(field.el, numbers) : writeValue(field, value)))) {
        if (field.widget) {
          for (const f of group) widgetMisses.set(f.slot, (widgetMisses.get(f.slot) || 0) + 1);
          scheduleScan(); // try once more even if the page does not change
        }
        continue;
      }
      if (field.widget) group.forEach((f) => widgetFills.set(f.slot, f.el));
      field.els.forEach((el) => filled.set(el, keyOf(field)));
      fillCounts.set(keyOf(field), (fillCounts.get(keyOf(field)) || 0) + 1);
      await delay(50 + Math.random() * 100);
      if (!running) return;
      render(collectFields()); // dropdowns and dates are slow, so show progress
    }
  }

  async function scan() {
    if (scanning) {
      rescan = true;
      return;
    }
    scanning = true;
    try {
      do {
        rescan = false;
        if (!running || isTinyFrame()) break;
        const fields = collectFields();
        await learnWidgets(fields);
        render(fields);
        await fillFields(fields);
        if (running) render(collectFields());
      } while (rescan);
    } finally {
      scanning = false;
    }
  }

  function scheduleScan() {
    if (!running || scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, SCAN_DELAY);
  }

  // The widget the user is operating. Arrows, labels and other text right next to it count too.
  function widgetAt(target) {
    const fields = collectFields();
    const inside = fields.find((f) => f.widget && (f.widget === 'date'
      ? f.el === target
      : f.els.some((el) => widgetBox(el).contains(target))));
    if (inside || target.closest('button, a[href], [role=listbox], [role=option]')) return inside;
    let box = target;
    for (let depth = 0; depth < 5 && box && box !== document.body && box.tagName !== 'FORM'; depth++) {
      const controls = [...box.querySelectorAll(CONTROLS)];
      if (controls.length) {
        return fields.find((f) => f.widget && f.widget !== 'date' && controls.every((c) => f.els.includes(c)));
      }
      box = box.parentElement;
    }
    return undefined;
  }

  function watchWidget(event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    if (event.type === 'keydown') lastTyped = Date.now();
    notePickedOption(event);
    const field = widgetAt(event.target);
    // Tabbing through a widget is not an answer.
    if (!field || event.key === 'Tab') return;
    if (!watched.has(field.slot)) watched.set(field.slot, readValue(field));
    touched.set(field.el, keyOf(field));
    scheduleScan();
  }

  async function learnWidgets(fields) {
    for (const field of fields) {
      if (!field.widget || !watched.has(field.slot)) continue;
      // Text still being typed into a filter box is not an answer yet.
      if (field.widget === 'combo' && !reactSelectValue(field.el) && document.activeElement === field.el) continue;
      const value = readValue(field);
      if (value === watched.get(field.slot) || (!value && field.type !== 'checkbox')) continue;
      watched.set(field.slot, value);
      widgetFills.delete(field.slot);
      if (savable(field)) await remember(field, value);
    }
  }

  // Only real user input counts (isTrusted): not our own fills, not scripts on the page.
  async function learn(event) {
    const el = event.target;
    if (!event.isTrusted || !(el instanceof Element) || !el.matches(CONTROLS)) return;
    const field = collectFields().find((f) => f.els.includes(el));
    if (!field) return;
    if (field.widget) {
      scheduleScan();
      return;
    }
    const key = keyOf(field);
    if (event.type === 'focusout' && touched.get(el) !== key) return;
    touched.set(el, key);
    scheduleScan();
    if (event.type === 'input' || !savable(field)) return;

    await remember(field, readValue(field));
  }

  async function remember(field, value) {
    if ((field.widget && isDialCode(value)) || isAcceptance(field, value)) return;
    const site = currentSite();
    if (field.start) {
      const iso = value === '' ? '' : readStartDate(field);
      const own = answers.find((a) => a.site === site && a.key === START_KEY);
      if (iso !== null && iso !== own?.value) await store([toStartAnswer(iso)]);
      return;
    }
    const key = keyOf(field);
    const known = findAnswer(answers, site, key, field.label);
    if (value === '' && !known) return;
    if (known?.site === site && known.value === value) return;

    await store([toAnswer(field, value)]);
  }

  const toAnswer = (field, value) => ({
    site: currentSite(), key: keyOf(field), label: field.label, type: field.type, value,
    weak: field.weak, updatedAt: new Date().toISOString(),
  });

  const toStartAnswer = (value) => ({
    site: currentSite(), key: START_KEY, label: START_LABEL, type: 'date', value,
    weak: false, updatedAt: new Date().toISOString(),
  });

  async function store(fresh) {
    const ids = new Set(fresh.map((a) => answerStorageKey(a.site, a.key)));
    answers = answers.filter((a) => !ids.has(answerStorageKey(a.site, a.key))).concat(fresh);
    try {
      await saveAnswers(fresh);
    } catch {
      stop(); // the extension was reloaded or removed while this page stayed open
    }
  }

  // When the user finishes a page, also keep what they accepted without editing,
  // such as values the site filled in from a resume.
  function learnPage(event) {
    if (!event.isTrusted || !(event.target instanceof Element) || isTinyFrame()) return;
    if (event.type === 'click') {
      const button = event.target.closest('button, a, [role=button], input[type=submit], input[type=button]');
      if (!button || button.matches(CONTROLS)) return;
      const name = button.getAttribute('aria-label') || button.value || button.textContent;
      if (!isFinishButton(name)) return;
    }
    const fields = collectFields();
    const copies = new Map();
    for (const field of fields) copies.set(keyOf(field), (copies.get(keyOf(field)) || 0) + 1);

    // Start dates are handled apart: one picked in a calendar changes the field without typing.
    const fresh = fields.filter((field) => !field.start).flatMap((field) => {
      // Checkboxes: one the site ticked in advance is not the user's choice.
      // Repeated labels (work history): no way to tell which copy should be kept.
      if (!savable(field) || field.type === 'checkbox' || copies.get(keyOf(field)) > 1) return [];
      if (isFilled(field) && !isTouched(field)) return [];
      const value = readValue(field);
      if (!value || (field.widget && isDialCode(value)) || isAcceptance(field, value)) return [];
      const known = findAnswer(answers, currentSite(), keyOf(field), field.label);
      return known?.value === value ? [] : [toAnswer(field, value)];
    });
    const start = fields.filter((f) => f.start && savable(f)).map(readStartDate).find(Boolean);
    if (start && start !== knownStartDate()) fresh.push(toStartAnswer(start));
    // One write, started right away: the page may be about to unload.
    if (fresh.length) store(fresh);
  }

  // Lists often do not open while the window is in the background (for example while the
  // popup is open), so dropdowns get another chance when the user comes back.
  function retryWidgets(event) {
    if (event.target !== window) return;
    widgetMisses = new Map();
    scheduleScan();
  }

  const observer = new MutationObserver(scheduleScan);
  const LEARN_EVENTS = ['input', 'change', 'focusout'];
  const WATCH_EVENTS = ['pointerdown', 'keydown'];
  const FINISH_EVENTS = ['click', 'submit'];

  async function start() {
    if (running) return;
    running = true;
    answers = await loadAnswers();
    if (!running) return;
    LEARN_EVENTS.forEach((type) => document.addEventListener(type, learn, true));
    WATCH_EVENTS.forEach((type) => document.addEventListener(type, watchWidget, true));
    FINISH_EVENTS.forEach((type) => document.addEventListener(type, learnPage, true));
    window.addEventListener('focus', retryWidgets);
    observer.observe(document.documentElement, {
      childList: true, subtree: true,
      characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'aria-checked', 'aria-pressed'],
    });
    scan();
  }

  function stop() {
    running = false;
    clearTimeout(scanTimer);
    scanTimer = null;
    observer.disconnect();
    LEARN_EVENTS.forEach((type) => document.removeEventListener(type, learn, true));
    WATCH_EVENTS.forEach((type) => document.removeEventListener(type, watchWidget, true));
    FINISH_EVENTS.forEach((type) => document.removeEventListener(type, learnPage, true));
    window.removeEventListener('focus', retryWidgets);
    document.querySelectorAll('[data-jfa]').forEach((el) => el.removeAttribute('data-jfa'));
    hideBadge();
  }

  const sync = async () => ((await isSiteEnabled(currentSite())) ? start() : stop());

  // After an update of the extension, a new copy takes over from the one left in the page.
  const REPLACED = 'jobfiller-replaced';
  document.dispatchEvent(new Event(REPLACED));
  document.addEventListener(REPLACED, stop, { once: true });

  chrome.storage.onChanged.addListener(async (changes) => {
    const ids = Object.keys(changes);
    if (ids.includes(siteStorageKey(currentSite()))) await sync();
    if (running && ids.some((id) => id.startsWith('answer/'))) {
      answers = await loadAnswers();
      scheduleScan();
    }
  });
  sync();
})();
