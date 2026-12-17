// The switch for the current site, and Chrome's permission to run there.

const originPattern = (url) => `${new URL(url).protocol}//${new URL(url).hostname}/*`;

// Addresses of large frames from other sites: many companies embed their job board's form.
async function embeddedForms(tabId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => [...document.querySelectorAll('iframe')]
        .filter((f) => f.offsetWidth >= 300 && f.offsetHeight >= 300).map((f) => f.src),
    });
    return result.filter((url) => /^https?:/.test(url) && !NOT_FORMS.test(new URL(url).hostname));
  } catch {
    return []; // pages Chrome protects
  }
}

const NOT_FORMS = /(^|\.)(youtube(-nocookie)?\.com|vimeo\.com|google\.com|recaptcha\.net|hcaptcha\.com|doubleclick\.net|googlesyndication\.com)$/;

(async () => {
  const toggle = document.getElementById('enabled');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = siteFromUrl(tab?.url);
  if (!site) {
    document.getElementById('site').textContent = 'Not available on this page';
    return;
  }

  const saved = (await loadAnswers()).filter((a) => a.site === site && a.value !== '').length;
  document.getElementById('site').textContent = site;
  document.getElementById('count').textContent = `${saved} ${saved === 1 ? 'answer' : 'answers'} saved`;

  const origins = [...new Set([tab.url, ...(await embeddedForms(tab.id))].map(originPattern))];
  // Off while access is missing, also for a form that was embedded later: switching on asks for it.
  toggle.checked = (await isSiteEnabled(site)) && (await chrome.permissions.contains({ origins }));
  toggle.disabled = false;
  toggle.addEventListener('change', async () => {
    if (!toggle.checked) {
      setSiteEnabled(site, false);
      return;
    }
    // Chrome may close this popup while it asks, so the switch is saved first. Without access
    // nothing runs. The request must directly follow the click.
    const saving = setSiteEnabled(site, true);
    const allowed = await chrome.permissions.request({ origins }).catch(() => false);
    await saving;
    if (allowed) {
      await ensureLoaded(tab.id, origins);
      return;
    }
    toggle.checked = false;
    await setSiteEnabled(site, false);
  });
  if (toggle.checked) await ensureLoaded(tab.id, origins);
})();
