"""Makes the Chrome Web Store pictures: runs the real extension on demo.html, with made-up data.

.venv/bin/python docs/store/make_images.py
"""
import base64
import hashlib
import json
import shutil
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SITE = "careers.northwind.example"
URL = f"https://{SITE}/apply"
ANSWERS = {
    "first name|text": "Alex", "last name|text": "Morgan", "email|text": "alex.morgan@example.com",
    "phone|text": "(212) 555-0142", "city|text": "Denver", "country|select": "United States",
    "are you authorized to work in this country?|select": "Yes", "how did you hear about us?|select": "LinkedIn",
    "notice period|select": "Two weeks",
}
STYLE = """<!DOCTYPE html><meta charset=utf-8><style>
*{box-sizing:border-box} body{margin:0;overflow:hidden;background:#e9f2ed;color:#17251e;font-family:system-ui,sans-serif}
.shot{width:1280px;height:800px;padding:44px 60px 0;display:flex;flex-direction:column;align-items:center}
h1{margin:0;font-size:42px;line-height:1.15;letter-spacing:-.6px;text-align:center}
p{margin:10px 0 24px;font-size:21px;color:#43554b;text-align:center}
.page{position:relative;width:960px;flex:1;background:#fff;border-radius:12px 12px 0 0;overflow:hidden;box-shadow:0 12px 40px rgba(20,50,35,.2)}
.page>img{width:100%;display:block}
.page>.popup{position:absolute;right:40px;top:30px;width:420px;border-radius:12px;box-shadow:0 10px 36px rgba(0,0,0,.35);border:1px solid #ccd3d0}
.dim{position:absolute;inset:0;background:rgba(23,37,30,.28)}
.tile{width:440px;height:280px;padding:0 34px;display:flex;flex-direction:column;justify-content:center;background:#1f7a4d;color:#fff}
.tile .name{display:flex;align-items:center;gap:14px;font-size:38px;font-weight:700;letter-spacing:-.5px}
.tile .name img{width:54px;height:54px}.tile div.line{margin-top:26px;font-size:25px;line-height:1.3;font-weight:600}
</style>"""
data = lambda png: "data:image/png;base64," + base64.b64encode(png).decode()


def main():
    tmp = Path(tempfile.mkdtemp())
    folder = tmp / "extension"
    folder.mkdir()
    for name in ("src", "icons"):
        shutil.copytree(ROOT / name, folder / name)
    manifest = json.loads((ROOT / "manifest.json").read_text())
    manifest["host_permissions"] = [f"https://{SITE}/*"]  # nobody is there to answer Chrome's prompt
    (folder / "manifest.json").write_text(json.dumps(manifest))
    ext_id = "".join(chr(97 + int(c, 16)) for c in hashlib.sha256(str(folder).encode()).hexdigest()[:32])
    popup_url = f"chrome-extension://{ext_id}/src/popup/popup.html"

    with sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            str(tmp / "profile"), channel="chromium", headless=True, color_scheme="light",
            viewport={"width": 960, "height": 644}, device_scale_factor=2,
            args=[f"--disable-extensions-except={folder}", f"--load-extension={folder}"],
        )
        context.route(f"https://{SITE}/**", lambda r: r.fulfill(
            content_type="text/html", body=(HERE / "demo.html").read_text()))
        admin = context.new_page()
        admin.goto(popup_url)
        admin.wait_for_function("async () => (await chrome.scripting.getRegisteredContentScripts()).length")
        for key, value in ANSWERS.items():
            label, kind = key.split("|")
            admin.evaluate("a => saveAnswer(a)", {"site": SITE, "key": key, "label": label, "type": kind,
                                                  "value": value, "weak": False, "updatedAt": "2026-01-01T00:00:00Z"})
        admin.evaluate("s => setSiteEnabled(s, true)", SITE)

        page = context.new_page()
        page.goto(URL)
        page.locator("#l[data-jfa=filled]").wait_for()
        page.wait_for_timeout(800)
        wide = page.screenshot()
        page.set_viewport_size({"width": 960, "height": 596})  # the part that is visible in the picture
        page.wait_for_timeout(300)
        top = page.screenshot()
        page.set_viewport_size({"width": 960, "height": 644})
        page.locator("#g").evaluate("e => scrollTo(0, e.parentElement.offsetTop - 9)")
        page.wait_for_timeout(300)
        bottom = page.screenshot()

        popup = context.new_page()
        popup.set_viewport_size({"width": 268, "height": 110})
        popup.add_init_script(f"chrome.tabs.query = async () => [{{ url: {URL!r} }}]")
        popup.goto(popup_url)
        popup.locator("#enabled:checked").wait_for()
        popup.wait_for_timeout(400)
        small = popup.screenshot()
        context.close()

        browser = p.chromium.launch()
        draw = browser.new_page(viewport={"width": 1280, "height": 800})
        shots = [
            ("screenshot-1.png", "Fill a job application once.<br>The next one fills itself.",
             "Green is filled in for you. Orange still needs you.", top, ""),
            ("screenshot-2.png", "You check it. You submit it.",
             "JobFiller never clicks Submit and never accepts terms for you.", bottom, ""),
            ("screenshot-3.png", "Runs only where you switch it on.",
             "Your answers stay on your computer. No account, no tracking.", wide,
             f'<div class="dim"></div><img class="popup" src="{data(small)}">'),
        ]
        for name, title, text, image, extra in shots:
            draw.set_content(f'{STYLE}<div class="shot"><h1>{title}</h1><p>{text}</p>'
                             f'<div class="page"><img src="{data(image)}">{extra}</div></div>')
            draw.screenshot(path=HERE / name)
        draw.set_viewport_size({"width": 440, "height": 280})
        icon = data((ROOT / "icons/icon128.png").read_bytes())
        draw.set_content(f'{STYLE}<div class="tile"><div class="name"><img src="{icon}">JobFiller</div>'
                         '<div class="line">Fill a job application once.<br>The next one fills itself.</div></div>')
        draw.screenshot(path=HERE / "promo-440x280.png")
        browser.close()
    shutil.rmtree(tmp)


main()
