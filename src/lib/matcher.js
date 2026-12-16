// Finding a saved answer for a field, and a saved answer's option in a list.
//
// Differently worded labels match only if they mean the same by strict rules: the same
// words apart from filler, or a known phrasing below. There is no similarity score, because
// close wording can mean the opposite ("authorized to work" / "...without sponsorship").

const LONG_ANSWER = 100;

// Lowercase words without punctuation. "US" is expanded only in capitals: "hear about us" stays.
function plainWords(text) {
  return String(text || '')
    .replace(/\((required|optional)\)/gi, ' ')
    .replace(/\bU\.S\.A\.?|\bU\.S\.?|\bUSA?\b/g, ' usa ')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\bunited states( of america)?\b/g, 'usa')
    .replace(/\be-mail\b/g, 'email')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .replace(/\busa( usa)+\b/g, 'usa')
    .trim();
}

const SAME_LABELS = [
  ['first name', 'legal first name', 'given name', 'given names', 'forename', 'first name given name', 'given name s'],
  ['last name', 'legal last name', 'family name', 'surname', 'last name family name', 'last name surname'],
  ['email', 'email address', 'your email'],
  ['phone', 'phone number', 'telephone', 'telephone number', 'mobile', 'mobile number', 'mobile phone',
    'mobile phone number', 'cell phone', 'cell phone number', 'contact number'],
  ['postal code', 'zip', 'zip code', 'zip postal code', 'postal zip code', 'zip code postal code', 'postcode'],
  ['address line 1', 'street address', 'address 1', 'street address line 1'],
  ['address line 2', 'address 2', 'street address line 2'],
  ['city', 'city town', 'town city'],
  ['state', 'province', 'state province', 'province state'],
  ['linkedin', 'linkedin url', 'linkedin profile', 'linkedin profile url', 'linkedin link'],
  ['github', 'github url', 'github profile', 'github profile url', 'github link'],
  ['website', 'website url', 'personal website', 'personal website url'],
];

// Whole-question patterns. Anything extra in the question ("without sponsorship",
// "in Canada", "currently") must keep it from matching.
const SAME_QUESTIONS = [
  ['hear about job', /^how did you (first )?(hear|learn|find out) about (us|this (job|position|role|opportunity|opening|vacancy)|the (job|position|role|opportunity|opening))( opportunity| opening| posting)?$/],
  ['authorized to work in usa', /^(are you|i am) ((legally|lawfully|currently) )*(authorized|authorised|eligible|permitted) to ((legally|lawfully) )?work ((legally|lawfully) )?in (the )?usa$/],
  ['needs sponsorship now or later', /^(will|do|would) you (now or in the future|now or later|currently or in the future|now or at any time in the future) (require|need) ((visa|immigration|employment|work|company|employer|an?|h1b|h 1b) )*sponsorship( (for|to|an?|the|in|of|work|legally|continue|working|employment|visa|immigration|status|usa|eg|e g|h1b|h 1b|obtain|maintain|authorization))*$/],
  ['is 18 or older', /^are you (at least 18( years)?( (of age|old))?( or (older|over))?|18( years)?( (of age|old))? or (older|over)|over the age of 18)$/],
];

const FILLER = new Set(['a', 'an', 'the', 'your', 'please', 'enter', 'provide', 'select', 'legally', 'lawfully']);

const meanings = new Map();
function meaningOf(label) {
  if (!meanings.has(label)) {
    const words = plainWords(label);
    const alias = SAME_LABELS.find((list) => list.includes(words));
    const question = SAME_QUESTIONS.find(([, pattern]) => pattern.test(words));
    const meaning = alias ? alias[0] : question ? question[0]
      : words.split(' ').filter((w) => !FILLER.has(w)).join(' ');
    meanings.set(label, meaning);
  }
  return meanings.get(label);
}

// A question may be a dropdown on one site and radio buttons or a text box on another.
const SHORT_TYPES = ['text', 'select', 'radio'];

// Long answers are usually written for one company, and weak labels (from name/id)
// only mean something on the site they came from.
const isSiteOnly = (answer) =>
  answer.type === 'textarea' ||
  answer.weak ||
  (answer.type === 'text' && answer.value.length > LONG_ANSWER);

// Same site first, then the most recent.
const best = (answers, site) =>
  answers
    .filter((a) => a.value !== '' && (a.site === site || !isSiteOnly(a)))
    .sort((a, b) => (b.site === site) - (a.site === site) || b.updatedAt.localeCompare(a.updatedAt))[0];

// The identical label always beats a differently worded one.
function findAnswer(answers, site, key, label) {
  const own = answers.find((a) => a.key === key && a.site === site);
  if (own) return own;
  const exact = best(answers.filter((a) => a.key === key), site);
  if (exact || !label) return exact;

  const type = key.slice(key.lastIndexOf('|') + 1);
  const meaning = meaningOf(label);
  if (!meaning || !SHORT_TYPES.includes(type)) return undefined;
  return best(
    answers.filter((a) =>
      SHORT_TYPES.includes(a.type) && !a.weak && meaningOf(a.label) === meaning &&
      (a.type === type || !a.value.includes('\n'))),
    site
  );
}

// "Canada +1" -> "Canada": country lists for phone numbers add the dialing code.
const withoutDialCode = (text) => String(text).trim().replace(/^(.*\p{L}.*?)\s*\(?\+\d{1,4}\)?$/u, '$1');

// "Yes, I am" -> "yes", but not when the option adds a condition.
function optionMeaning(text) {
  const raw = withoutDialCode(text);
  const yesNo = /^(yes|no)\s*([,.;:(–—-]|$)/i.exec(raw);
  if (yesNo && !/\b(but|if|only|unless|except|with|without|not sure)\b/i.test(raw)) return yesNo[1].toLowerCase();
  const words = plainWords(raw);
  if (/^(i )?(decline|prefer not|choose not|do not (wish|want)|dont (wish|want))( to)?( (answer|disclose|say|state|specify|respond|self identify|identify))?$/.test(words)) {
    return 'decline';
  }
  return words;
}

// Index of the option for the saved text, or -1. Without an identical option,
// an equivalent one counts only if there is exactly one.
function findOption(optionTexts, value) {
  const clean = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const exact = optionTexts.findIndex((text) => clean(text) === clean(value));
  if (exact >= 0) return exact;
  const meaning = optionMeaning(value);
  if (!meaning) return -1;
  const same = optionTexts.flatMap((text, i) => (optionMeaning(text) === meaning ? [i] : []));
  return same.length === 1 ? same[0] : -1;
}

if (typeof module !== 'undefined') module.exports = { findAnswer, findOption, meaningOf, withoutDialCode };
