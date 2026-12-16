import functools
import hashlib
import http.server
import threading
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


class Extension:
    """Browser with the unpacked extension. Any *.test hostname serves the fixtures."""

    def __init__(self, context, port):
        self.context = context
        self.port = port
        # Chrome derives an unpacked extension's id from its path.
        digest = hashlib.sha256(str(ROOT).encode()).hexdigest()[:32]
        self.id = "".join(chr(ord("a") + int(c, 16)) for c in digest)
        self.admin = context.new_page()
        self.admin.goto(f"chrome-extension://{self.id}/src/popup/popup.html")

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

    def popup(self, url):
        page = self.context.new_page()
        page.add_init_script(f"chrome.tabs.query = async () => [{{ url: {url!r} }}]")
        page.goto(f"chrome-extension://{self.id}/src/popup/popup.html")
        return page


@pytest.fixture
def ext(playwright, port, tmp_path):
    context = playwright.chromium.launch_persistent_context(
        str(tmp_path),
        channel="chromium",
        headless=True,
        args=[
            f"--disable-extensions-except={ROOT}",
            f"--load-extension={ROOT}",
            "--host-resolver-rules=MAP *.test 127.0.0.1",
        ],
    )
    context.set_default_timeout(8000)
    yield Extension(context, port)
    context.close()
