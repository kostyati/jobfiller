import re
from datetime import date

from playwright.sync_api import expect

BADGE = re.compile(r"Filled \d+")


def mark(page, selector, state):
    expect(page.locator(selector)).to_have_attribute("data-jfa", state)


def unmarked(page, selector):
    expect(page.locator(selector)).not_to_have_attribute("data-jfa", re.compile(".*"))


def type_into(page, selector, text):
    """Real key presses: the extension only learns from trusted events."""
    page.locator(selector).click()
    page.keyboard.press("Control+A")
    page.keyboard.type(text)
    page.keyboard.press("Tab")


def choose(page, selector, text):
    page.locator(selector).focus()
    page.keyboard.type(text)
    page.keyboard.press("Tab")


def test_does_nothing_when_off(ext):
    page = ext.open("acme.test", "plain.html")
    type_into(page, "#first", "Alex")
    page.wait_for_timeout(700)
    assert page.locator("[data-jfa]").count() == 0
    assert page.get_by_text(BADGE).count() == 0
    assert ext.answers("acme.test") == {}


def test_learns_then_fills_next_application(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "plain.html")
    mark(page, "#first", "todo")
    mark(page, "#auth", "todo")
    for field in ("#resume", "#pw", "#ssn"):
        mark(page, field, "skip")
    unmarked(page, "#prefilled")
    unmarked(page, "#search")
    unmarked(page, "#trap")

    type_into(page, "#first", "Alex")
    unmarked(page, "#first")
    type_into(page, "#email", "alex@example.com")
    type_into(page, "#phone", "555 0100")
    type_into(page, "#city", "Toronto")
    type_into(page, "#linkedin", "https://linkedin.com/in/alex")
    type_into(page, "#q77", "weak label")
    choose(page, "#source", "Company")
    page.locator("#auth-yes").click()
    page.locator("#sp-no").click()
    type_into(page, "#why", "I like Acme")
    type_into(page, "#pw", "secret")
    type_into(page, "#ssn", "123456789")
    page.wait_for_timeout(300)

    assert ext.answers("acme.test") == {
        "first name|text": "Alex",
        "email|text": "alex@example.com",
        "phone|text": "555 0100",
        "city|text": "Toronto",
        "linkedin url|text": "https://linkedin.com/in/alex",
        "q77|text": "weak label",
        "how did you hear about us?|select": "Company website",
        "are you authorized to work in the us?|radio": "Yes",
        "will you need sponsorship?|radio": "No",
        "why do you want to work here?|textarea": "I like Acme",
    }

    page = ext.open("acme.test", "plain.html")
    mark(page, "#why", "filled")
    mark(page, "#auth", "filled")
    mark(page, "#start", "todo")
    expect(page.get_by_text(BADGE)).to_have_text("Filled 11 · 1 needs you")
    expect(page.locator("#signed")).to_have_value(date.today().isoformat())
    expect(page.locator("#first")).to_have_value("Alex")
    expect(page.locator("#source")).to_have_value("2")
    expect(page.locator("#auth-yes")).to_be_checked()
    expect(page.locator("#sp-no")).to_be_checked()
    expect(page.locator("#prefilled")).to_have_value("Already here")
    for field in ("#ssn", "#pw", "#trap", "#search"):
        expect(page.locator(field)).to_have_value("")
    assert page.evaluate("window.submitted") is None

    # Switching off removes every trace.
    ext.enable("acme.test", False)
    expect(page.locator("[data-jfa]")).to_have_count(0)
    expect(page.get_by_text(BADGE)).to_have_count(0)


def test_other_company_gets_short_answers_only(ext):
    ext.save("acme.test", {"first name|text": "Alex", "why do you want to work here?|textarea": "I like Acme"})
    ext.enable("other.test")
    page = ext.open("other.test", "plain.html")
    mark(page, "#first", "filled")
    mark(page, "#why", "todo")
    expect(page.locator("#why")).to_have_value("")


def test_latest_edit_wins_and_cleared_stays_cleared(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"first name|text": "Alxe", "city|text": "Toronto"})
    page = ext.open("acme.test", "plain.html")
    mark(page, "#city", "filled")
    type_into(page, "#first", "Alex")
    page.locator("#city").click()
    page.keyboard.press("Control+A")
    page.keyboard.press("Delete")
    page.keyboard.press("Tab")
    mark(page, "#city", "todo")
    assert ext.answers("acme.test") == {"first name|text": "Alex", "city|text": ""}

    page = ext.open("acme.test", "plain.html")
    expect(page.locator("#first")).to_have_value("Alex")
    mark(page, "#city", "todo")


def test_agreements_are_left_to_the_user(ext):
    ext.enable("acme.test")
    # Saved by an older version, which did keep them.
    ext.save("acme.test", {"i agree to the terms of service|checkbox": True})
    page = ext.open("acme.test", "consent.html")
    for box in ("#terms", "#certify", "#veteran"):
        mark(page, box, "todo")
    expect(page.get_by_text(BADGE)).to_have_text("Filled 0 · 3 need you")
    assert page.locator("input:checked").count() == 0

    page.locator("#certify").click()
    page.locator("#sms").click()
    unmarked(page, "#certify")
    page.wait_for_timeout(500)

    # Marketing follows the earlier answer. Terms have to be accepted again.
    page = ext.open("acme.test", "consent.html")
    expect(page.locator("#sms")).to_be_checked()
    mark(page, "#certify", "todo")
    expect(page.locator("#certify")).not_to_be_checked()
    expect(page.locator("#terms")).not_to_be_checked()
    assert page.evaluate("window.submitted") is None


def test_agreements_as_dropdowns_and_radios(ext):
    ext.enable("acme.test")
    # Saved by an older version, which did keep them.
    ext.save("acme.test", {"applicant statement|select": "I agree", "do you agree to the terms of use?|select": "Yes"})
    page = ext.open("acme.test", "consent_choices.html")
    mark(page, "#terms", "todo")
    mark(page, "#statement", "todo")
    choose(page, "#terms", "Yes")
    choose(page, "#statement", "I agree")
    choose(page, "#team", "Agree")
    page.locator("#certify").click()
    page.locator("#travel").click()
    page.get_by_role("button", name="Submit").click()
    page.wait_for_timeout(500)
    assert not any("certify" in key for key in ext.answers("acme.test"))

    page = ext.open("acme.test", "consent_choices.html")
    expect(page.locator("#travel")).to_be_checked()
    expect(page.locator("#team")).to_have_value("Agree")
    expect(page.locator("#terms")).to_have_value("")
    expect(page.locator("#statement")).to_have_value("")
    expect(page.locator("#certify")).not_to_be_checked()


def test_react_style_inputs(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"first name|text": "Alex", "referral code|text": "R1"})
    page = ext.open("acme.test", "react.html")
    expect(page.locator("#state")).to_have_text("Alex")
    expect(page.locator("#first")).to_have_value("Alex")
    mark(page, "#first", "filled")
    mark(page, "#stubborn", "todo")


def test_multi_step_with_dependent_dropdown(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"first name|text": "Alex", "country|select": "Canada", "province|select": "Ontario"})
    page = ext.open("acme.test", "steps.html")
    mark(page, "#first", "filled")
    page.wait_for_timeout(500)
    assert page.evaluate("window.clicks") == 0
    page.locator("#next").click()
    expect(page.locator("#country")).to_have_value("Canada")
    expect(page.locator("#region")).to_have_value("Ontario")
    mark(page, "#region", "filled")


def test_embedded_form_uses_the_page_switch(ext):
    page = ext.open("acme.test", "embed.html")
    frame = page.frame_locator("#form")
    expect(frame.locator("#first")).to_be_visible()
    page.wait_for_timeout(500)
    assert frame.locator("[data-jfa]").count() == 0
    ext.enable("acme.test")
    mark(frame, "#first", "todo")
    frame.locator("#first").click()
    page.keyboard.type("Alex")
    page.keyboard.press("Tab")
    unmarked(frame, "#first")
    page.wait_for_timeout(200)
    assert ext.answers("acme.test") == {"first name|text": "Alex"}


def asked_for(popup):
    return popup.evaluate("window.asked")


ASK = "chrome.permissions.request = async ({ origins }) => { window.asked = origins; return %s; };"


def test_nothing_runs_without_access(ext_without_access):
    ext = ext_without_access
    ext.enable("acme.test")
    page = ext.open("acme.test", "plain.html")
    page.wait_for_timeout(1500)
    assert page.locator("[data-jfa]").count() == 0

    # Switched on without access shows as off, and refusing access keeps it off.
    popup = ext.popup("http://acme.test/jobs/1", ASK % "false")
    toggle = popup.get_by_role("switch")
    expect(toggle).to_be_enabled()
    expect(toggle).not_to_be_checked()
    toggle.click()
    expect(toggle).not_to_be_checked()
    assert asked_for(popup) == ["http://acme.test/*"]
    popup.wait_for_function("async () => !(await isSiteEnabled('acme.test'))")


def test_switch_asks_for_the_embedded_form_too(ext):
    page = ext.open("acme.test", "embed.html")
    expect(page.frame_locator("#form").locator("#first")).to_be_visible()
    popup = ext.popup(page.url, ASK % "true")
    toggle = popup.get_by_role("switch")
    toggle.click()
    expect(toggle).to_be_checked()
    popup.wait_for_function("window.asked")
    hosts = {page.url.split("/")[2].split(":")[0], page.frames[1].url.split("/")[2].split(":")[0]}
    assert len(hosts) == 2
    assert set(asked_for(popup)) == {f"http://{host}/*" for host in hosts}


def test_open_form_survives_an_update(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "plain.html")
    mark(page, "#first", "todo")
    ext.reload_extension()
    page.bring_to_front()
    page.locator("#first").click()
    page.keyboard.type("Alex")
    page.keyboard.press("Tab")
    unmarked(page, "#first")
    page.wait_for_timeout(700)
    assert ext.answers("acme.test") == {"first name|text": "Alex"}
    assert page.locator("[data-jfa=todo]").count() > 0


def test_popup_repairs_a_missing_background_script(ext_without_background):
    ext = ext_without_background
    ext.enable("acme.test")
    page = ext.open("acme.test", "plain.html")
    page.wait_for_timeout(1000)
    assert page.locator("[data-jfa]").count() == 0

    ext.popup(page.url)
    mark(page, "#first", "todo")
    type_into(page, "#first", "Alex")
    page.keyboard.press("Tab")
    page.wait_for_timeout(500)
    assert ext.answers("acme.test") == {"first name|text": "Alex"}
    page = ext.open("acme.test", "plain.html")  # later pages load on their own
    mark(page, "#first", "filled")


def test_popup(ext):
    ext.save("acme.test", {"first name|text": "Alex"})
    popup = ext.popup("https://acme.test/jobs/1")
    expect(popup.locator("#site")).to_have_text("acme.test")
    expect(popup.locator("#count")).to_have_text("1 answer saved")
    toggle = popup.get_by_role("switch")
    expect(toggle).not_to_be_checked()
    toggle.click()
    page = ext.open("acme.test", "plain.html")
    mark(page, "#first", "filled")

    popup = ext.popup("chrome://extensions")
    expect(popup.locator("#site")).to_have_text("Not available on this page")
    expect(popup.get_by_role("switch")).to_be_disabled()


def test_input_reused_for_the_next_question(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"first name|text": "Alex", "city|text": "Toronto"})
    page = ext.open("acme.test", "reuse.html")
    expect(page.locator("#answer")).to_have_value("Alex")
    page.locator("#next").click()
    expect(page.locator("#answer")).to_have_value("Toronto")

    page = ext.open("acme.test", "reuse.html")
    mark(page, "#answer", "filled")
    type_into(page, "#answer", "Sam")
    page.locator("#next").click()
    expect(page.locator("#answer")).to_have_value("Toronto")
    assert ext.answers("acme.test") == {"first name|text": "Sam", "city|text": "Toronto"}


def pick(page, opener, *options):
    page.locator(opener).click()
    for option in options:
        page.locator("body > [role=listbox]").get_by_text(option, exact=True).click()


def test_workday_widgets_learn_then_fill(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "workday.html")
    mark(page, "#country", "todo")
    mark(page, "#auth", "todo")
    unmarked(page, "header button")
    pick(page, "#country", "Canada")
    pick(page, "#region", "Ontario")
    pick(page, "#auth", "Yes")
    pick(page, "#source", "Job Board", "LinkedIn")
    page.keyboard.press("Escape")
    for field, text in {"#m1": "03", "#y1": "2021", "#m2": "11", "#y2": "2024"}.items():
        type_into(page, field, text)
    page.wait_for_timeout(700)
    expected = {
        "country|select": "Canada",
        "province|select": "Ontario",
        "are you legally authorized to work?|select": "Yes",
        "how did you hear about us?|select": "LinkedIn",
        "from: month|text": "03", "from: year|text": "2021",
        "to: month|text": "11", "to: year|text": "2024",
    }
    assert ext.answers("acme.test") == expected

    page = ext.open("acme.test", "workday.html")
    expect(page.get_by_text(BADGE)).to_have_text("Filled 8 · 0 need you", timeout=20000)
    expect(page.locator("#country")).to_have_text("Canada")
    expect(page.locator("#region")).to_have_text("Ontario")
    expect(page.locator("#auth")).to_have_text("Yes")
    expect(page.locator("[data-automation-id=selectedItem]")).to_have_text(["LinkedIn"])
    expect(page.locator("#y2")).to_have_value("2024")
    expect(page.locator("body > [role=listbox]")).to_have_count(0)
    assert page.evaluate("clicks") == []
    assert ext.answers("acme.test") == expected


def test_workday_missing_option_is_left_to_the_user(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"country|select": "Atlantis"})
    page = ext.open("acme.test", "workday.html")
    page.wait_for_timeout(6000)
    mark(page, "#country", "todo")
    expect(page.locator("body > [role=listbox]")).to_have_count(0)
    pick(page, "#country", "Ukraine")
    unmarked(page, "#country")
    page.wait_for_timeout(500)
    assert ext.answers("acme.test")["country|select"] == "Ukraine"


def test_native_answer_fills_a_workday_dropdown(ext):
    ext.save("other.test", {"country|select": "Ukraine"})
    ext.enable("acme.test")
    page = ext.open("acme.test", "workday.html")
    expect(page.locator("#country")).to_have_text("Ukraine")


def test_repeated_dates_do_not_fight(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "workday.html")
    page.evaluate("""() => {
        const box = document.querySelector('[data-automation-id=formField-startDate]');
        const copy = box.cloneNode(true);
        copy.querySelectorAll('input').forEach((i) => { i.id += 'b'; });
        box.after(copy);
    }""")
    type_into(page, "#y1", "2021")
    type_into(page, "#y1b", "2015")
    page.wait_for_timeout(500)
    ext.admin.evaluate("() => { window.writes = 0; chrome.storage.onChanged.addListener(() => window.writes++); }")
    page.wait_for_timeout(1500)
    assert ext.admin.evaluate("writes") == 0
    assert ext.answers("acme.test")["from: year|text"] == "2015"
    expect(page.locator("#y1")).to_have_value("2021")


def test_workday_consecutive_dropdowns_with_slow_closing_lists(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "workday_questions.html")
    given = {"#q1": "Yes", "#q2": "No", "#q3": "No", "#q4": "No"}
    mark(page, "#q2", "todo")  # mentions a bank, but is not a banking field
    for field, text in given.items():
        pick(page, field, text)
        expect(page.locator("body > [role=listbox]")).to_have_count(0)
    page.wait_for_timeout(500)
    assert len(ext.answers("acme.test")) == 4

    page = ext.open("acme.test", "workday_questions.html")
    expect(page.get_by_text(BADGE)).to_have_text("Filled 4 · 0 need you", timeout=20000)
    for field, text in given.items():
        expect(page.locator(field)).to_have_text(text)


def test_clicking_next_saves_what_the_site_prefilled(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "prefilled.html")
    mark(page, "#city", "todo")
    page.wait_for_timeout(500)
    assert ext.answers("acme.test") == {}
    page.locator("#back").click()
    page.wait_for_timeout(300)
    assert ext.answers("acme.test") == {}
    page.locator("#next").click()  # leaves the page at once
    page.wait_for_url("**/plain.html*")
    page.wait_for_timeout(500)
    # Not saved: the pre-ticked box, the repeated "Company", the SSN and the password.
    assert ext.answers("acme.test") == {
        "first name|text": "Alex",
        "country|select": "Canada",
        "degree|select": "Bachelors",
    }


def test_reworded_questions_at_another_company(ext):
    ext.save("acme.test", {"surname|text": "Smith", "country|select": "United States"})
    ext.admin.evaluate("(a) => saveAnswer(a)", {
        "site": "acme.test", "key": "are you authorized to work in the us?|radio",
        "label": "Are you authorized to work in the US?", "type": "radio", "value": "Yes",
        "weak": False, "updatedAt": "2026-01-01T00:00:00Z"})
    ext.enable("other.test")
    page = ext.open("other.test", "reworded.html")
    mark(page, "#last", "filled")
    expect(page.locator("#last")).to_have_value("Smith")
    expect(page.locator("#country")).to_have_value("USA")
    expect(page.locator("#auth")).to_have_value("1")
    mark(page, "#nosponsor", "todo")
    expect(page.locator("#nosponsor")).to_have_value("")


def test_start_date_is_today_by_default(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "dates.html")
    today = date.today()
    mark(page, "#masked", "filled")
    expect(page.locator("#masked")).to_have_value(today.strftime("%m/%d/%Y"))
    assert page.evaluate("accepted") == today.strftime("%m/%d/%Y")
    assert page.evaluate("opened") == 0  # the calendar did not pop up
    expect(page.locator("#native")).to_have_value(today.isoformat())
    expect(page.locator("#euro")).to_have_value(today.strftime("%d.%m.%Y"))
    for field, form in {"#m": "%m", "#d": "%d", "#y": "%Y"}.items():
        expect(page.locator(field)).to_have_value(today.strftime(form))
    # No date format, a past job, and a birth date are not start dates.
    mark(page, "#notice", "todo")
    mark(page, "#job", "todo")
    mark(page, "#dob", "skip")
    page.locator("#next").click()
    page.wait_for_timeout(300)
    assert ext.answers("acme.test") == {}


def test_later_start_date_is_reused_until_it_passes(ext):
    ext.enable("acme.test")
    ext.enable("other.test")
    page = ext.open("acme.test", "dates.html")
    mark(page, "#y", "filled")
    type_into(page, "#masked", "02/01/2099")
    page.wait_for_timeout(300)
    assert ext.answers("acme.test") == {"available to start|date": "2099-02-01"}

    page = ext.open("other.test", "dates.html")
    expect(page.locator("#euro")).to_have_value("01.02.2099")
    expect(page.locator("#y")).to_have_value("2099")

    ext.save("acme.test", {"available to start|date": "2020-02-01"})
    page = ext.open("acme.test", "dates.html")
    expect(page.locator("#native")).to_have_value(date.today().isoformat())


def test_start_date_from_a_calendar_or_split_boxes(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "dates.html")
    mark(page, "#y", "filled")
    page.locator("#calendar").click()
    page.locator("#next").click()
    page.wait_for_timeout(300)
    assert ext.answers("acme.test") == {"available to start|date": "2099-03-04"}

    for field, text in {"#m": "05", "#d": "06", "#y": "2098"}.items():
        type_into(page, field, text)
    page.wait_for_timeout(700)
    assert ext.answers("acme.test") == {"available to start|date": "2098-05-06"}


def test_cleared_start_date_stays_empty(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "dates.html")
    mark(page, "#masked", "filled")
    page.locator("#masked").click()
    page.keyboard.press("Control+A")
    page.keyboard.press("Delete")
    page.keyboard.press("Tab")
    mark(page, "#masked", "todo")
    page = ext.open("acme.test", "dates.html")
    mark(page, "#masked", "todo")
    expect(page.locator("#native")).to_have_value("")


def pick_filtered(page, selector, typed, option):
    page.locator(selector).click()
    page.keyboard.type(typed)
    page.get_by_role("option", name=option, exact=True).click()


def test_filter_dropdowns_learn_then_fill(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "combobox.html")
    # The whole control is outlined, not the tiny text box inside it.
    expect(page.locator(".select__control[data-jfa=todo]")).to_have_count(4)
    pick_filtered(page, "#degree", "", "Bachelor")
    pick_filtered(page, "#adult", "", "Yes")
    pick_filtered(page, "#country", "can", "Canada +1")
    pick_filtered(page, "#school", "toronto", "University of Toronto")
    pick_filtered(page, "#plain", "Java", "JavaScript")
    page.keyboard.press("Tab")
    page.wait_for_timeout(700)
    expected = {
        "degree|select": "Bachelor",
        "are you over 18 years of age?|select": "Yes",
        "country|select": "Canada",
        "school|select": "University of Toronto",
        "favorite language|select": "JavaScript",
    }
    assert ext.answers("acme.test") == expected

    page = ext.open("acme.test", "combobox.html")
    expect(page.get_by_text(BADGE)).to_have_text("Filled 5 · 0 need you", timeout=20000)
    expect(page.locator(".select__single-value")).to_have_text(["Bachelor", "Yes", "+1", "University of Toronto"])
    expect(page.locator("#plain")).to_have_value("JavaScript")
    expect(page.get_by_role("listbox")).to_have_count(0)
    assert page.evaluate("clicks") == 0

    # Same "+1" on the page, different country.
    pick_filtered(page, "#country", "united", "United States +1")
    page.wait_for_timeout(700)
    assert ext.answers("acme.test") == {**expected, "country|select": "United States"}


def test_filter_dropdown_without_the_saved_option(ext):
    ext.enable("acme.test")
    ext.save("acme.test", {"school|select": "Atlantis College", "favorite language|select": "Cobol"})
    page = ext.open("acme.test", "combobox.html")
    page.wait_for_timeout(22000)
    expect(page.locator("#school")).to_have_value("")
    expect(page.locator("#plain")).to_have_value("")
    mark(page, "#plain", "todo")
    expect(page.get_by_role("listbox")).to_have_count(0)
    assert ext.answers("acme.test") == {"school|select": "Atlantis College", "favorite language|select": "Cobol"}


def test_workday_dates_are_typed_and_stored(ext):
    ext.enable("acme.test")
    saved = {"name|text": "Alex", "from: month|text": "3", "from: year|text": "2023", "to: month|text": "7"}
    ext.save("acme.test", saved)
    page = ext.open("acme.test", "workday_dates.html")
    today = date.today()
    expected = {"Month": str(today.month), "Day": str(today.day), "Year": str(today.year)}
    for field in ("start", "sign"):
        mark(page, f"#{field}", "filled")
        for part, value in expected.items():
            expect(page.locator(f"#{field}-{part}")).to_have_value(value)
        assert page.evaluate(f"dates.{field}") == today.isoformat()
    mark(page, "#from", "filled")
    assert page.evaluate("dates.from") == "2023-03"
    expect(page.locator("#stored")).to_have_text("Alex")  # text counts only once the box is left

    # A date the page does not accept is not left half filled.
    page.wait_for_timeout(7000)
    for part in expected:
        expect(page.locator(f"#broken-{part}")).to_have_value("")
    mark(page, "#broken", "todo")
    # No other date was ever handed over half entered, also not one known only in part.
    assert {r.split(":")[0] for r in page.evaluate("rejected")} == {"broken"}
    expect(page.locator("#to-Month")).to_have_value("")

    # The user's own date is learned, the signing date is not.
    for field in ("start", "sign"):
        page.locator(f".box:has(#{field}-Month)").click()
        page.keyboard.type("05062098", delay=50)
        page.keyboard.press("Tab")
    page.wait_for_timeout(700)
    assert page.evaluate("dates.start") == "2098-05-06"
    assert ext.answers("acme.test") == {**saved, "available to start|date": "2098-05-06"}


def test_controls_built_from_plain_elements(ext):
    ext.enable("acme.test")
    page = ext.open("acme.test", "rippling.html")
    mark(page, "#auth", "todo")
    mark(page, "#field-65", "todo")
    unmarked(page, "#unsafe")
    page.locator("#l1").click()
    page.locator("#arrow").click()  # next to the dropdown, not on it
    page.get_by_role("option", name="No", exact=True).click()
    page.get_by_text("One month").click()
    page.locator("#remote").click()
    page.locator("#fin-no").click()
    page.locator("#bold").click()
    page.locator("#langs option").nth(0).click()
    page.locator("#langs option").nth(2).click(modifiers=["Control"])
    page.locator("#grad").focus()
    page.keyboard.type("Jun")
    page.keyboard.press("ArrowRight")
    page.keyboard.type("2015")
    page.keyboard.press("Tab")
    choose(page, "#gender", "Choose not")
    page.wait_for_timeout(700)
    expected = {
        "have you worked in finance?|radio": "No",
        "languages|select": "English\nUkrainian",
        "graduation month|month": "2015-06",
        "gender|select": "Choose not to disclose",
        "are you currently authorized to work in the united states?|radio": "Yes",
        "will you now or in the future require visa sponsorship for employment in the united states?|select": "No",
        "notice period|radio": "One month",
        "open to remote work|checkbox": True,
    }
    assert ext.answers("acme.test") == expected

    page = ext.open("acme.test", "rippling.html")
    mark(page, "#auth", "filled")
    mark(page, "#field-65", "filled")
    expect(page.locator("[role=radio][aria-labelledby=l1]")).to_have_attribute("aria-checked", "true")
    expect(page.locator("#field-65")).to_have_text("No")
    expect(page.locator("#n2")).to_be_checked()
    expect(page.locator("#fin-no")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#bold")).to_have_attribute("aria-pressed", "false")
    expect(page.locator("#langs")).to_have_values(["English", "Ukrainian"])
    expect(page.locator("#grad")).to_have_value("2015-06")
    expect(page.locator("#gender")).to_have_value("x")
    expect(page.locator("#remote")).to_have_attribute("aria-checked", "true")
    assert page.evaluate("window.submitted") is None

    # The site adjusts its address: what was filled stays marked.
    page.evaluate("history.replaceState(null, '', '?step=application'); document.body.append('x')")
    page.wait_for_timeout(800)
    mark(page, "#field-65", "filled")

    # A change of mind is recorded too.
    page.locator("#l2").click()
    page.locator("#remote").click()
    page.wait_for_timeout(700)
    saved = ext.answers("acme.test")
    assert saved["are you currently authorized to work in the united states?|radio"] == "No"
    assert saved["open to remote work|checkbox"] is False
