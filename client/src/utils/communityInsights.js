import { REVIEW_TAGS } from '../components/Reviews/reviewTags';

// Keyword phrases used to match Google review text against our in-app tag
// vocabulary. Kept lowercase; matching is case-insensitive substring.
const TAG_KEYWORDS = {
  'Well-lit': ['well lit', 'well-lit', 'bright lighting', 'brightly lit', 'good lighting', 'plenty of light', 'dark', 'dim', 'poorly lit'],
  'Tight Parking': ['tight parking', 'tight lot', 'tight space', 'cramped', 'squeeze in', 'hard to park', 'narrow lot', 'small lot', 'small space'],
  'EV Charging': ['ev charging', 'ev charger', 'electric vehicle charging', 'charging station', 'charging point', 'ev lot', 'ev bay'],
  'Family-Friendly': ['family friendly', 'family-friendly', 'family lot', 'family bay', 'stroller', 'pram', 'kids'],
  'Sheltered': ['sheltered', 'covered parking', 'covered carpark', 'covered car park', 'undercover', 'protected from rain', 'no rain', 'indoor parking'],
  'Clean': ['clean', 'tidy', 'well maintained', 'well-maintained', 'spotless', 'dirty', 'smelly', 'filthy'],
  'Spacious': ['spacious', 'wide lot', 'wide space', 'roomy', 'plenty of space', 'big lot', 'large lot', 'ample space'],
  'Affordable': ['affordable', 'cheap', 'reasonable price', 'reasonable rate', 'reasonably priced', 'good value', 'worth the price', 'inexpensive'],
  'Expensive': [
    'expensive', 'pricey', 'overpriced', 'costly', 'exorbitant', 'extortionate',
    'rip off', 'rip-off', 'daylight robbery', 'robbery',
    'ridiculous price', 'ridiculous rate', 'ridiculous fee', 'ridiculous charge',
    'price is ridiculous', 'rate is ridiculous', 'fee is ridiculous', 'charge is ridiculous',
    'prices are ridiculous', 'rates are ridiculous', 'fees are ridiculous', 'charges are ridiculous',
    'price is crazy', 'rate is crazy', 'fee is crazy', 'prices are crazy', 'rates are crazy', 'fees are crazy',
    'price is insane', 'rate is insane', 'fee is insane', 'prices are insane', 'rates are insane', 'fees are insane',
    'high fee', 'high price', 'high rate', 'high charge', 'fees are high', 'prices are high', 'rates are high',
    'too much for parking', 'not worth the price', 'not worth paying', 'ridiculous to park', 'ridiculous parking',
  ],
  'Killer Kerbs': ['killer kerb', 'killer curb', 'high kerb', 'high curb', 'scraped kerb', 'scraped curb', 'scraped my rim', 'scraped my wheel', 'kerb damage', 'curb damage'],
  'Narrow Entrance': ['narrow entrance', 'tight entrance', 'small entrance', 'narrow ramp', 'tight ramp', 'narrow exit', 'tight turn', 'sharp turn'],
  'Steep Ramp': ['steep ramp', 'steep drive', 'steep winding', 'steep incline', 'steep slope', 'steep climb', 'steep descent', 'very steep', 'too steep'],
};

const MIN_MENTIONS = 1;
const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'nothing', "isn't", "wasn't", "aren't", "weren't",
  "don't", "doesn't", "didn't", "won't", "wouldn't", "can't", "cannot", "couldn't",
  'hardly', 'barely',
]);
const NEGATION_WINDOW = 3;

function isNegatedAt(text, matchIndex) {
  const prefix = text.slice(0, matchIndex);
  const words = prefix.split(/[^a-z']+/i).filter(Boolean);
  const window = words.slice(-NEGATION_WINDOW);
  return window.some((w) => NEGATION_WORDS.has(w.toLowerCase()));
}

function matchesKeyword(text, keyword) {
  let from = 0;
  while (from < text.length) {
    const idx = text.indexOf(keyword, from);
    if (idx === -1) return false;
    if (!isNegatedAt(text, idx)) return true;
    from = idx + keyword.length;
  }
  return false;
}

export function reviewMatchesInsightTag(review, tag) {
  if (!review || !tag) return false;

  if (review.source === 'app') {
    return Array.isArray(review.tags) && review.tags.includes(tag);
  }

  const keywords = TAG_KEYWORDS[tag];
  if (!Array.isArray(keywords) || keywords.length === 0) return false;
  const raw = typeof review.body === 'string'
    ? review.body
    : (typeof review.text === 'string' ? review.text : '');
  const text = raw.toLowerCase();
  if (!text) return false;
  return keywords.some((kw) => matchesKeyword(text, kw));
}

function countAppReviewTags(appReviews) {
  const counts = new Map();
  if (!Array.isArray(appReviews)) return counts;

  for (const review of appReviews) {
    const tags = Array.isArray(review?.tags) ? review.tags : [];
    const unique = new Set();
    for (const raw of tags) {
      if (typeof raw !== 'string') continue;
      const normalized = raw.trim();
      if (REVIEW_TAGS.includes(normalized)) {
        unique.add(normalized);
      }
    }
    for (const tag of unique) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return counts;
}

function countGoogleReviewKeywords(googleReviews) {
  const counts = new Map();
  if (!Array.isArray(googleReviews)) return counts;

  for (const review of googleReviews) {
    const raw = typeof review?.body === 'string'
      ? review.body
      : (typeof review?.text === 'string' ? review.text : '');
    const text = raw.toLowerCase();
    if (!text) continue;

    for (const [tag, keywords] of Object.entries(TAG_KEYWORDS)) {
      const hit = keywords.some((kw) => matchesKeyword(text, kw));
      if (hit) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
  }
  return counts;
}

export function computeCommunityInsights(appReviews, googleReviews, options = {}) {
  const appList = Array.isArray(appReviews) ? appReviews : [];
  const googleList = Array.isArray(googleReviews) ? googleReviews : [];
  const totalReviews = appList.length + googleList.length;

  const minMentions = Number.isFinite(options.minMentions)
    ? options.minMentions
    : MIN_MENTIONS;

  const appCounts = countAppReviewTags(appList);
  const googleCounts = countGoogleReviewKeywords(googleList);

  const combined = new Map();
  for (const [tag, n] of appCounts) {
    combined.set(tag, (combined.get(tag) || 0) + n);
  }
  for (const [tag, n] of googleCounts) {
    combined.set(tag, (combined.get(tag) || 0) + n);
  }

  const insights = Array.from(combined.entries())
    .filter(([, count]) => count >= minMentions)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));

  return { insights, totalReviews };
}
