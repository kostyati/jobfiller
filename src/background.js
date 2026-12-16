// Loads the form scripts on the sites the user has allowed, and nowhere else.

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

// One at a time, so two changes in a row do not register the same script twice.
let queue = Promise.resolve();
const schedule = () => {
  queue = queue.then(updateScripts).catch(console.error);
  return queue;
};

chrome.runtime.onInstalled.addListener(schedule); // also runs after an update
chrome.runtime.onStartup.addListener(schedule);
chrome.permissions.onAdded.addListener(schedule);
chrome.permissions.onRemoved.addListener(schedule);
