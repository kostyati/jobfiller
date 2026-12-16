// "When can you start?" dates. Filled with today's date, or the user's own date while it is
// still ahead. Kept as YYYY-MM-DD under one key, so every site's wording and format shares it.

const START_LABEL = 'Available to start';
const START_KEY = 'available to start|date';
const ISO_FORMAT = 'YYYY-MM-DD';

// "Start date" alone is left out on purpose: in work history it means a past job.
const START_QUESTIONS = [
  /^(date |when )?(are you )?available (to|for) (start|begin|work|join|commence|employment)( (date|work|working|on|from))?$/,
  /^(date available|available date|date of availability|available from|availability( start)? date|start date availability|availability to start)$/,
  /^(what is )?((earliest|soonest|available|desired|preferred|expected|anticipated|proposed|possible|potential|target|requested) )+(start|starting|availability|available) date$/,
  /^earliest date (available|(you can|you could|you are available to|available to|able to) (start|begin)( work(ing)?)?)$/,
  /^(when|what date|on what date|how soon) (can|could|would|are|will) you (be )?((able|available) to )?(start|begin|join|available)( work(ing)?)?$/,
];

function isStartDate(label) {
  const words = String(label || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z]+/g, ' ')
    .replace(/\b(your|the|a|please|enter|provide|select|mm|dd|yyyy)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return START_QUESTIONS.some((pattern) => pattern.test(words));
}

// First date format named in the text, such as "MM/DD/YYYY", or null.
function dateFormat(text) {
  const part = '(m{1,2}|d{1,2}|y{4})';
  const found = new RegExp(`\\b${part} ?([/.-]) ?${part} ?\\2 ?${part}\\b`, 'i').exec(text || '');
  if (!found) return null;
  const parts = [found[1], found[3], found[4]].map((p) => p.toUpperCase());
  return new Set(parts.map((p) => p[0])).size === 3 ? parts.join(found[2]) : null;
}

// Local date, not UTC: in the evening those can be different days.
const toIso = (date) =>
  [String(date.getFullYear()), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

function formatDate(iso, format) {
  const [year, month, day] = iso.split('-');
  return format.replace(/Y+|M+|D+/g, (p) => {
    if (p[0] === 'Y') return year;
    const value = p[0] === 'M' ? month : day;
    return p.length === 1 ? String(Number(value)) : value;
  });
}

// YYYY-MM-DD, or null if the text is not a complete, real date.
function parseDate(text, format) {
  const numbers = String(text).trim().split(/\D+/);
  const order = format.match(/Y+|M+|D+/g).map((p) => p[0]);
  if (numbers.length !== 3) return null;
  const [year, month, day] = ['Y', 'M', 'D'].map((p) => Number(numbers[order.indexOf(p)]));
  const date = new Date(year, month - 1, day);
  const real = year >= 1900 && year <= 2100 && date.getMonth() === month - 1 && date.getDate() === day;
  return real ? toIso(date) : null;
}

// A saved date that has passed is replaced by today.
const startDate = (saved, today) => (saved && saved > today ? saved : today);

if (typeof module !== 'undefined') {
  module.exports = { isStartDate, dateFormat, toIso, formatDate, parseDate, startDate };
}
