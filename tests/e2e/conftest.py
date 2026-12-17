import functools
import hashlib
import http.server
import json
import shutil
import threading
import time
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = Path(__file__).parent / "fixtures"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def port():
    handler = functools.partial(QuietHandler, directory=str(FIXTURES))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server.server_port
    server.shutdown()


@pytest.fixture(scope="session")
def playwright():
    with sync_playwright() as p:
        yield p


@pytest.fixture
def copy(tmp_path):
    """Copy of the extension that may already run on *.test: tests cannot answer Chrome's prompt."""
    folder = tmp_path / "extension"
    folder.mkdir()
    for name in ("src", "icons"):
        shutil.copytree(ROOT / name, folder / name)
    manifest = json.loads((ROOT / "manifest.json").read_text())
    manifest["host_permissions"] = ["http://*.test/*"]
    (folder / "manifest.json").write_text(json.dumps(manifest))
    return folder


class Extension:
    """Browser with the unpacked extension. Any *.test hostname serves the fixtures."""

    def __init__(self, context, port, folder, ready=True):
        self.context = context
        self.port = port
        # Chrome derives an unpacked extension's id from its path.
        digest = hashlib.sha256(str(folder).encode()).hexdigest()[:32]
        self.id = "".join(chr(ord("a") + int(c, 16)) for c in digest)
        self.admin = context.new_page()
        self.admin.goto(f"chrome-extension://{self.id}/src/popup/popup.html")
        if ready:
            self.wait_until_ready()

    def wait_until_ready(self):
        self.admin.wait_for_function(
            "async () => (await chrome.permissions.getAll()).origins.length === 0"
            " || (await chrome.scripting.getRegisteredContentScripts()).length === 1"
        )

    def reload_extension(self):
        """What an update does: the extension restarts while pages stay open."""
        settings = self.context.new_page()
        settings.goto("chrome://extensions")  # Chrome restarts unpacked extensions only in this mode
        settings.evaluate("chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })")
        self.admin.evaluate("setTimeout(() => chrome.runtime.reload(), 50)")
        time.sleep(2)
        self.admin = self.context.new_page()
        self.admin.goto(f"chrome-extension://{self.id}/src/popup/popup.html")
        self.wait_until_ready()

    def enable(self, site, on=True):
        self.admin.evaluate("([site, on]) => setSiteEnabled(site, on)", [site, on])

    def answers(self, site):
        saved = self.admin.evaluate("loadAnswers()")
        return {a["key"]: a["value"] for a in saved if a["site"] == site}

    def save(self, site, answers, updated="2026-01-01T00:00:00Z"):
        for key, value in answers.items():
            label, kind = key.split("|")
            self.admin.evaluate("(a) => saveAnswer(a)", {
                "site": site, "key": key, "label": label, "type": kind,
                "value": value, "weak": False, "updatedAt": updated,
            })

    def open(self, site, fixture):
        page = self.context.new_page()
        page.goto(f"http://{site}:{self.port}/{fixture}")
        return page

    def popup(self, url, script=""):
        """The popup as it looks on that page. Chrome's permission prompt is answered by `script`."""
        page = self.context.new_page()
        page.add_init_script(
            "const query = chrome.tabs.query.bind(chrome.tabs);"
            f"chrome.tabs.query = async () => (await query({{}})).filter((t) => t.url === {url!r})"
            f".concat({{ url: {url!r} }});{script}"
        )
        page.goto(f"chrome-extension://{self.id}/src/popup/popup.html")
        return page


def launch(playwright, port, tmp_path, folder, ready=True):
    context = playwright.chromium.launch_persistent_context(
        str(tmp_path / "profile"),
        channel="chromium",
        headless=True,
        args=[
            f"--disable-extensions-except={folder}",
            f"--load-extension={folder}",
            "--host-resolver-rules=MAP *.test 127.0.0.1",
        ],
    )
    context.set_default_timeout(8000)
    return Extension(context, port, folder, ready)


@pytest.fixture
def ext(playwright, port, tmp_path, copy):
    extension = launch(playwright, port, tmp_path, copy)
    yield extension
    extension.context.close()


@pytest.fixture
def ext_without_background(playwright, port, tmp_path, copy):
    """Chrome sometimes fails to start the background script, for example when the disk is full."""
    (copy / "src/background.js").write_text("")
    extension = launch(playwright, port, tmp_path, copy, ready=False)
    yield extension
    extension.context.close()


@pytest.fixture
def ext_without_access(playwright, port, tmp_path):
    """The extension exactly as it is shipped, before the user has allowed any site."""
    extension = launch(playwright, port, tmp_path, ROOT)
    yield extension
    extension.context.close()
