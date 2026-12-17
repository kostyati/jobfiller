// Loads the form scripts on the sites the user has allowed, and nowhere else.
// Used by the background script and, as a safety net, by the popup.

const CSS = ['src/content/content.css'];
const JS = [ // order matters: these files share one scope
  'src/lib/storage.js',
  'src/lib/labels.js',
  'src/lib/matcher.js',
  'src/lib/dates.js',
  'src/content/fields.js',
  'src/content/widgets.js',
  'src/content/badge.js',
  'src/content/content.js',
];

async function updateScripts() {
  const { origins = [] } = await chrome.permissions.getAll();
  await chrome.scripting.unregisterContentScripts();
  if (!origins.length) return;
  await chrome.scripting.registerContentScripts([
    { id: 'forms', matches: origins, css: CSS, js: JS, allFrames: true, runAt: 'document_idle' },
  ]);
  // Pages that are already open work without a reload, also after an update of the extension.
  for (const tab of await chrome.tabs.query({ url: origins })) await loadInto(tab.id).catch(() => {});
}

async function loadInto(tabId) {
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true }, func: () => Boolean(window.jobFiller),
  });
  const frameIds = frames.filter((f) => !f.result).map((f) => f.frameId);
  if (!frameIds.length) return;
  await chrome.scripting.insertCSS({ target: { tabId, frameIds }, files: CSS });
  await chrome.scripting.executeScript({ target: { tabId, frameIds }, files: JS });
}

// Chrome may fail to start the background script (a full disk is enough) and never says so.
// Then opening the popup repairs it.
async function ensureLoaded(tabId, origins) {
  const [script] = await chrome.scripting.getRegisteredContentScripts();
  if (!origins.every((origin) => script?.matches.includes(origin))) await updateScripts();
  await loadInto(tabId).catch(() => {});
}
