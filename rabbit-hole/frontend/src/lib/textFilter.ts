/**
 * Deterministic local paste filter. Mirrors backend/app/pipeline/text_clean.py:
 * conservative, line-anchored, length-limited boilerplate removal. Clean input is
 * returned unchanged; the function is idempotent and makes no network calls.
 * Both implementations are tested against backend/tests/fixtures/text_filter_cases.json.
 */

const SEP = "[\\s.:!|•·\\-–—*_()\\[\\]>»]*";

const AD_MARKER = new RegExp(
  `^${SEP}(advertisement|advertisements|sponsored|sponsored content|paid content|promoted)${SEP}$`,
  "i"
);
const COOKIE_TERM = /cookie|consent|gdpr/i;
const COOKIE_ACTION = /accept|agree|preferences|settings|policy|privacy/i;
const COOKIE_MAX = 240;

const SUBSCRIBE_START =
  /^(subscribe|subscription|newsletter|sign up|sign in|log in|login|register|already a subscriber|create a free account|get the newsletter|join our newsletter)\b/i;
const SUBSCRIBE_MAX = 120;

const SHARE_NAV = new RegExp(
  `^${SEP}(` +
    "share this( story| article| page)?|share on\\b.{0,60}|share$|follow us\\b.{0,60}|" +
    "read more\\b.{0,80}|related articles?|more from\\b.{0,80}|also read\\b.{0,100}|" +
    "copy link|print|back to top|skip to (main )?content|menu" +
    `)${SEP}$`,
  "i"
);

const SOCIAL_NAMES = new Set([
  "facebook", "twitter", "x", "linkedin", "whatsapp", "email", "reddit",
  "pinterest", "instagram", "telegram", "tiktok", "youtube", "messenger",
]);
const NAV_LABELS = new Set([
  "home", "news", "world", "sports", "sport", "business", "politics", "opinion",
  "culture", "technology", "tech", "science", "health", "entertainment", "video",
  "videos", "weather", "travel", "lifestyle", "about", "contact", "search",
  "sign in", "log in", "subscribe", "menu",
]);
const LIST_SPLIT = /\s*[|•·/,]\s*|\s{2,}/;
const SOCIAL_SPLIT = /[\s|•·/,]+/;

const SIGNUP_TERM = /sign(ing)? up|subscrib\w*|register\w*/i;
const TERMS_TERM = /terms|privacy/i;
const SIGNUP_CONSENT_MAX = 240;
const SIGNUP_CONSENT_START = /^(by |i agree|i have read)|you agree/i;

const URL_PATTERN = /^https?:\/\//i;

export function isUrlInput(text: string): boolean {
  return URL_PATTERN.test(text.trim());
}

function trimChars(s: string, chars: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && chars.includes(s[start])) start++;
  while (end > start && chars.includes(s[end - 1])) end--;
  return s.slice(start, end);
}

function isListOf(line: string, vocabulary: Set<string>, minItems: number, splitter: RegExp): boolean {
  const parts = line
    .split(splitter)
    .map((p) => trimChars(p, " .:").toLowerCase())
    .filter((p) => p.length > 0);
  if (parts.length < minItems) return false;
  return parts.every((p) => vocabulary.has(p));
}

function isBoilerplate(line: string): boolean {
  const s = line.trim();
  if (!s) return false;
  if (AD_MARKER.test(s)) return true;
  if (s.length <= COOKIE_MAX && COOKIE_TERM.test(s) && COOKIE_ACTION.test(s)) return true;
  if (s.length <= SUBSCRIBE_MAX && SUBSCRIBE_START.test(s)) return true;
  if (SHARE_NAV.test(s)) return true;
  if (SOCIAL_NAMES.has(trimChars(s, " .:").toLowerCase())) return true;
  const navVocabulary = new Set([...NAV_LABELS, ...SOCIAL_NAMES]);
  if (isListOf(s, SOCIAL_NAMES, 2, SOCIAL_SPLIT) || isListOf(s, navVocabulary, 2, LIST_SPLIT)) {
    return true;
  }
  return (
    s.length <= SIGNUP_CONSENT_MAX &&
    SIGNUP_TERM.test(s) &&
    TERMS_TERM.test(s) &&
    SIGNUP_CONSENT_START.test(s)
  );
}

export function filterStoryText(text: string): string {
  const kept: string[] = [];
  let changed = false;
  let blankRun = 0;
  for (const line of text.split("\n")) {
    if (isBoilerplate(line)) {
      changed = true;
      continue;
    }
    if (line.trim() === "") {
      blankRun++;
      if (blankRun > 1) {
        changed = true;
        continue;
      }
    } else {
      blankRun = 0;
    }
    kept.push(line);
  }
  if (!changed) return text;
  while (kept.length > 0 && kept[0].trim() === "") kept.shift();
  while (kept.length > 0 && kept[kept.length - 1].trim() === "") kept.pop();
  return kept.join("\n");
}
