const test = require('node:test');
const assert = require('node:assert');
const L = require('../../src/lib/labels.js');
const M = require('../../src/lib/matcher.js');
const { siteFromUrl } = require('../../src/lib/storage.js');

test('normalize strips required marks, colons and spacing', () => {
  for (const s of ['First Name *', ' first\n name: ', 'First Name (required)', 'First name✱'])
    assert.equal(L.normalize(s), 'first name');
  assert.equal(L.fieldKey('First Name *', 'text'), 'first name|text');
});

test('sensitive labels', () => {
  for (const s of ['SSN', 'Social Security Number', 'Date of Birth', 'Bank name', 'Bank', 'Your bank *', 'Please enter the bank account number used for direct deposit', 'Credit card',
    L.splitIdentifier('cardNumber'), L.splitIdentifier('user_password')])
    assert.ok(L.isSensitive(s), s);
  for (const s of ['First name', 'Do you hold a green card?', 'Start date', 'Discard draft',
    'Have you previously worked at Capital One (for example Chevy Chase Bank, Discover, North Fork Bank)?'])
    assert.ok(!L.isSensitive(s), s);
});

test('signing dates are recognised, other dates are not', () => {
  assert.ok(L.isSigningDate("Today's Date *"));
  assert.ok(L.isSigningDate('Date'));
  assert.ok(L.isSigningDate('Date: Month'));
  assert.ok(!L.isSigningDate('From: Month'));
  assert.ok(!L.isSigningDate('Available start date'));
});

test('agreements are recognized', () => {
  for (const s of ['I agree', 'I certify that the information is true and complete',
    'I have read and agree to the Privacy Policy', 'I hereby acknowledge the above'])
    assert.ok(L.isAgreement(s), s);
});

test('agreements with answers to choose from', () => {
  const yesNo = ['Yes', 'No'];
  assert.ok(L.isAgreementChoice('Do you agree to the terms?', yesNo));
  assert.ok(L.isAgreementChoice('Do you accept our privacy terms?', yesNo));
  assert.ok(L.isAgreementChoice('Statement', ['I agree', 'I do not agree']));
  assert.ok(L.isAgreementChoice('Arbitration', ['Agree', 'Disagree']));
  for (const [q, options] of [
    ['I like teamwork', ['Agree']], // one chosen answer of a custom dropdown
    ['Do you agree to receive text messages?', yesNo], ['SMS updates', ['I agree', 'No thanks']],
    ['Are you authorized to work in the US?', yesNo], ['Can you confirm you can commute?', yesNo],
    ['Would you accept a contract role?', yesNo], ['I like teamwork', ['Agree', 'Neutral', 'Disagree']],
    ['Disability', ['Yes, I have a disability', 'I do not want to answer']],
  ]) assert.ok(!L.isAgreementChoice(q, options), q);
});

test('marketing and personal facts are questions, not agreements', () => {
  const sms = 'I agree to receive text messages';
  assert.ok(!L.isAgreement(sms));
  assert.ok(!L.isAgreement('I consent to being contacted about future opportunities'));
  for (const s of ['I certify that I am a protected veteran', 'I confirm I am at least 18',
    'I confirm I am authorized to work in the US'])
    assert.ok(!L.isAgreement(s), s);
  assert.ok(!L.isAgreement('I currently work here'));
});

const answer = (site, value, extra) =>
  ({ site, key: 'k|text', type: 'text', value, updatedAt: '2026-01-01', ...extra });

test('same site wins, then the latest other site', () => {
  const list = [answer('a', '1'), answer('b', '2', { updatedAt: '2026-03-01' }), answer('c', '3')];
  assert.equal(M.findAnswer(list, 'a', 'k|text').value, '1');
  assert.equal(M.findAnswer(list, 'z', 'k|text').value, '2');
  assert.equal(M.findAnswer(list, 'a', 'other|text'), undefined);
});

test('long, weak and blank answers stay on their site', () => {
  for (const a of [answer('a', 'x', { type: 'textarea' }), answer('a', 'x'.repeat(101)),
    answer('a', 'x', { weak: true }), answer('a', '')]) {
    assert.equal(M.findAnswer([a], 'b', 'k|text'), undefined);
    assert.equal(M.findAnswer([a], 'a', 'k|text'), a);
  }
});

test('options match by text', () => {
  assert.equal(M.findOption(['Select', ' Yes ', 'No'], 'yes'), 1);
  assert.equal(M.findOption(['Yes, I do', 'No'], 'Yes'), 0);
  assert.equal(M.findOption(['Yesterday', 'No'], 'Yes'), -1);
});

test('site names', () => {
  assert.equal(siteFromUrl('https://acme.wd5.myworkdayjobs.com/en-US/x'), 'acme.wd5.myworkdayjobs.com');
  assert.equal(siteFromUrl('https://jobs.lever.co/Acme/123'), 'jobs.lever.co/acme');
  assert.equal(siteFromUrl('chrome://extensions'), null);
  assert.equal(siteFromUrl(undefined), null);
});

test('same meaning, different wording', () => {
  for (const [a, b] of [
    ['Surname', 'Last Name *'], ['Mobile Phone', 'Phone Number'], ['ZIP / Postal Code', 'Postal Code'],
    ['Are you authorized to work in the US?', 'Are you legally authorized to work in the United States?*'],
    ['Are you eligible to work in the U.S.?', 'Are you legally authorized to work in the United States of America?'],
    ['Will you now or in the future require sponsorship?', 'Will you now, or in the future, require visa sponsorship to work in the United States?'],
    ['Are you at least 18 years of age?', 'Are you 18 years old or older?'],
    ['How did you hear about us?', 'How did you hear about this position?'],
    ['Please enter your desired salary', 'Desired Salary'],
  ]) assert.equal(M.meaningOf(a), M.meaningOf(b), `${a} / ${b}`);
});

test('close wording with another meaning never matches', () => {
  for (const [a, b] of [
    ['Are you authorized to work in the US?', 'Are you authorized to work in the US without sponsorship?'],
    ['Are you authorized to work in the US?', 'Are you authorized to work in Canada?'],
    ['Are you authorized to work in the US?', 'Are you authorized to work in the US for any employer?'],
    ['Are you authorized to work in the US?', 'Are you not authorized to work in the US?'],
    ['Are you authorized to work in the US?', 'Will you now or in the future require sponsorship?'],
    ['Do you currently require sponsorship?', 'Will you now or in the future require sponsorship?'],
    ['Will you now or in the future require sponsorship?', 'Will you now or in the future require sponsorship to work in Canada?'],
    ['Will you now or in the future require sponsorship?', 'Will you now or in the future not require sponsorship?'],
    ['First Name', 'Preferred First Name'], ['Phone Number', 'Phone Extension'],
    ['Phone', 'Emergency contact phone'], ['Current salary', 'Desired salary'],
    ['Address Line 1', 'Address Line 2'], ['Are you over 18?', 'Are you over 21?'],
  ]) assert.notEqual(M.meaningOf(a), M.meaningOf(b), `${a} / ${b}`);
});

test('reworded answers: exact label wins, cleared stays cleared, types can cross', () => {
  const a = (site, label, type, value) =>
    ({ site, label, type, value, key: L.fieldKey(label, type), updatedAt: '2026-01-01' });
  const list = [a('a', 'Surname', 'text', 'Other'), a('b', 'Last Name', 'text', 'Exact')];
  const find = (answers, site, label, type) => M.findAnswer(answers, site, L.fieldKey(label, type), label)?.value;
  assert.equal(find(list, 'a', 'Last name', 'text'), 'Exact');
  assert.equal(find(list, 'z', 'Family name', 'text') !== undefined, true);
  assert.equal(find([...list, a('z', 'Last name', 'text', '')], 'z', 'Last name', 'text'), '');
  const auth = a('a', 'Are you authorized to work in the US?', 'radio', 'Yes');
  assert.equal(find([auth], 'z', 'Are you legally authorized to work in the United States?', 'select'), 'Yes');
  assert.equal(find([auth], 'z', 'Are you authorized to work in the US?', 'checkbox'), undefined);
  assert.equal(find([a('a', 'Why this role', 'textarea', 'x')], 'z', 'Why this role', 'text'), undefined);
});

test('equivalent options', () => {
  assert.equal(M.findOption(['Canada', 'United States of America'], 'United States'), 1);
  assert.equal(M.findOption(['Yes, I am authorized', 'No, I am not'], 'Yes'), 0);
  assert.equal(M.findOption(['Yes', 'No'], 'No, I am not'), 1);
  assert.equal(M.findOption(['Male', 'I do not wish to answer'], 'Prefer not to say'), 1);
  assert.equal(M.findOption(['Yes, with sponsorship', 'No'], 'Yes'), -1);
  assert.equal(M.findOption(['Yes, a citizen', 'Yes, a resident', 'No'], 'Yes'), -1);
  assert.equal(M.findOption(['None', 'Not sure'], 'No'), -1);
  assert.equal(M.findOption(['Select One'], ''), -1);
});

test('finish buttons', () => {
  for (const s of ['Next', 'Save and Continue', 'Submit application']) assert.ok(L.isFinishButton(s), s);
  for (const s of ['Back', 'Add Another', 'Upload', 'Sign In']) assert.ok(!L.isFinishButton(s), s);
});

test('dialing codes in country lists', () => {
  assert.equal(M.withoutDialCode('Canada +1'), 'Canada');
  assert.equal(M.withoutDialCode('Ukraine (+380)'), 'Ukraine');
  assert.equal(M.withoutDialCode('+1'), '+1');
  assert.equal(M.findOption(['Canada +1', 'United States +1'], 'USA'), 1);
  assert.equal(M.findOption(['Canada +1', 'United States +1'], '+1'), -1);
});

test('names that do not describe the question', () => {
  for (const s of ['Select', 'Select...', 'Search', 'textbox', 'Please select one', 'Choose an option'])
    assert.ok(L.isGenericLabel(s), s);
  for (const s of ['Select your country', 'Gender', 'Type of degree']) assert.ok(!L.isGenericLabel(s), s);
  for (const s of ['field-65', 'input_12', ':r1:', 'mui-42']) assert.ok(L.isGeneratedId(s), s);
  for (const s of ['q77', 'first_name', 'address1', 'linkedin']) assert.ok(!L.isGeneratedId(s), s);
});
