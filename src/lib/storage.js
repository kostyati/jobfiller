// Storage layout: one chrome.storage.local entry per site switch and per answer,
// so two tabs or frames saving at the same time cannot overwrite each other.
//   "site/<site>"           -> { enabled }
//   "answer/<site>/<key>"   -> { site, key, label, type, value, weak, updatedAt }

// Job boards that host many companies on one hostname, with the company first in the path.
const SHARED_HOSTS = [
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'boards.eu.greenhouse.io',
  'job-boards.eu.greenhouse.io',
  'jobs.lever.co',
  'jobs.eu.lever.co',
  'jobs.ashbyhq.com',
  'jobs.smartrecruiters.com',
  'apply.workable.com',
];

// Returns the site name for a URL, or null where the extension cannot run.
function siteFromUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsed.protocol)) return null;
  const company = parsed.pathname.split('/')[1];
  return SHARED_HOSTS.includes(parsed.hostname) && company
    ? `${parsed.hostname}/${company.toLowerCase()}`
    : parsed.hostname;
}

const siteStorageKey = (site) => `site/${site}`;
const answerStorageKey = (site, key) => `answer/${site}/${key}`;

async function isSiteEnabled(site) {
  if (!site) return false;
  const id = siteStorageKey(site);
  return Boolean((await chrome.storage.local.get(id))[id]?.enabled);
}

async function setSiteEnabled(site, enabled) {
  await chrome.storage.local.set({ [siteStorageKey(site)]: { enabled } });
}

async function loadAnswers() {
  const all = await chrome.storage.local.get(null);
  return Object.keys(all).filter((id) => id.startsWith('answer/')).map((id) => all[id]);
}

async function saveAnswers(answers) {
  await chrome.storage.local.set(
    Object.fromEntries(answers.map((a) => [answerStorageKey(a.site, a.key), a]))
  );
}

const saveAnswer = (answer) => saveAnswers([answer]);

if (typeof module !== 'undefined') module.exports = { siteFromUrl };
