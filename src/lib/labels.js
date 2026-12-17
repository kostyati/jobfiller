// Text helpers: normalizing labels and classifying what a field is about.

const collapse = (text) => (text || '').replace(/\s+/g, ' ').trim();

// Label as shown to the user: required markers removed, case kept.
function cleanLabel(text) {
  return collapse(
    (text || '').replace(/[*✱]/g, ' ').replace(/\((required|optional)\)/gi, ' ')
  ).replace(/\s*:$/, '');
}

const normalize = (text) => cleanLabel(text).toLowerCase();

const fieldKey = (label, type) => `${normalize(label)}|${type}`;

const hasRequiredMark = (text) => /[*✱]|\(required\)/i.test(text || '');

// "cardNumber" / "card_number" -> "card Number" / "card number", so word matching works on ids.
const splitIdentifier = (id) =>
  (id || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.[\]]+/g, ' ');

const SENSITIVE = new RegExp(
  [
    'ssn', 'social security', 'date of birth', 'birth ?date', 'birth ?day', 'dob',
    'bank(ing)? (account|name|details|info\\w*|number|code|branch|card)', 'iban', 'routing number', 'account number',
    '(credit|debit|payment) card', 'card (number|no|holder|expir\\w*|security)', 'cvv', 'cvc',
    'password', 'passcode',
  ].map((term) => `\\b${term}\\b`).join('|'),
  'i'
);
// "Bank" alone counts only in short labels: long questions may just name a bank as an employer.
const isSensitive = (text) =>
  SENSITIVE.test(text || '') || (/\bbank\b/i.test(text || '') && normalize(text).length <= 30);

// Names of the control itself, not of the question: "Select...", "Search", "textbox".
const isGenericLabel = (text) =>
  /^(please )?(select|choose|search|pick|textbox|combobox|dropdown|type|open)( (one|an? option|an? value|here|to search|menu|\.+))*[ .…]*$/i.test(cleanLabel(text));

// Ids numbered by the page ("field-65") can mean another question on the next application.
const isGeneratedId = (id) =>
  /^(form-?)?(field|input|select|textbox|combobox|checkbox|radio|mui|radix|headlessui|react-aria)?[-_:]*[«»:\w]{0,3}[-_:]*\d+[-_:»]*$/i.test(id || '') && !/^q\d/i.test(id);

// Site search boxes are not application questions.
const isSearch = (label) => /^(search|keywords?)\b/i.test(normalize(label));

// Always today's date. A saved one would be wrong on every later application.
const isSigningDate = (label) =>
  /^(date|today'?s date|current date|(date signed|signature date|date of signature))$/.test(
    normalize(label).replace(/’/g, "'").replace(/: (month|day|year)$/, '')
  );

const CONSENT = /\b(i|we) (\w+ ){0,2}(agree|certify|acknowledge|consent|accept|confirm|understand|attest|declare|authorize)\b|\bdo you (\w+ ){0,2}(agree|certify|acknowledge|consent|attest)\b|\baccept (\w+ ){0,3}(terms|conditions|policy|agreement)\b|\b(terms (and|&|of)|privacy (policy|notice|statement))/i;
const isConsent = (text) => CONSENT.test(text || '');

const MARKETING = /\b(marketing|newsletters?|promotion\w*|sms|text messages?|texts|whatsapp|job alerts?|talent (community|network|pool)|future (opportunit\w+|openings|roles|positions|jobs)|third[- ]part(y|ies)|receive (\w+ ){0,3}(emails?|updates|communications?|news))\b/i;

// Statements of fact about the applicant. Ticking one could be a false statement,
// so these are treated as normal questions and only filled once the user has answered.
const PERSONAL_FACT = /\b(disabilit\w+|veteran|citizen\w*|authori[sz]ed to work|sponsorship|convict\w*|felony|years of age|at least \d+|over \d+|former(ly)? employ\w*|previously (worked|employed)|non-?compete|security clearance|driver'?s licen[sc]e)\b/i;

const isPersonalFact = (text) => PERSONAL_FACT.test(text || '');

// Terms and declarations the user has to read and accept on every form. Marketing and
// personal facts are ordinary questions, which follow the user's earlier answer.
function isAgreement(text) {
  return isConsent(text) && !isPersonalFact(text) && !MARKETING.test(text);
}

// The same for a question with answers to choose from: "I agree" may be one of the answers.
// A bare "Agree" counts only next to one other answer, because surveys use it on a longer scale.
function isAgreementChoice(question, options) {
  if (isAgreement(question)) return true;
  const short = options.length === 2 && options.some((o) => /^(yes,? )?(agreed?|accept(ed)?|acknowledged?|consent)$/i.test(cleanLabel(o)));
  return options.some((o) => isConsent(o) && isAgreement(`${question} ${o}`)) ||
    (short && isAgreement(`${question} I agree`));
}

// Buttons that finish a page. Only used to notice the user's own click, never to press them.
const isFinishButton = (text) =>
  /\b(next|continue|save|submit|review|apply)\b/i.test(text || '') && collapse(text).length <= 40;

if (typeof module !== 'undefined') {
  module.exports = {
    cleanLabel, normalize, fieldKey, hasRequiredMark, splitIdentifier,
    isSensitive, isSearch, isSigningDate, isAgreement, isAgreementChoice, isFinishButton,
    isGenericLabel, isGeneratedId,
  };
}
