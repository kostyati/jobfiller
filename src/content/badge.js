// Small status badge in the bottom-right corner. Clicking it scrolls to the next open field.

const badge = { host: null, button: null };

function showBadge({ filled, todo }, onClick) {
  if (!badge.host) {
    badge.host = document.createElement('div');
    badge.button = document.createElement('button');
    badge.button.type = 'button';
    badge.button.style.cssText =
      'position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:8px 14px;border:0;' +
      'border-radius:18px;background:#1d2329;color:#fff;font:13px/1.4 system-ui,sans-serif;' +
      'box-shadow:0 2px 8px rgba(0,0,0,.3);cursor:pointer';
    badge.button.addEventListener('click', onClick);
    // Shadow root keeps the page's styles off the badge.
    badge.host.attachShadow({ mode: 'open' }).append(badge.button);
  }
  const text = `Filled ${filled} · ${todo} ${todo === 1 ? 'needs' : 'need'} you`;
  if (badge.button.textContent !== text) badge.button.textContent = text;
  if (!badge.host.isConnected) document.body.append(badge.host);
}

function hideBadge() {
  badge.host?.remove();
}
