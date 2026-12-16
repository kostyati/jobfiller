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

  toggle.checked = await isSiteEnabled(site);
  toggle.disabled = false;
  toggle.addEventListener('change', () => setSiteEnabled(site, toggle.checked));
})();
