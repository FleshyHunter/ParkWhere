const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const PROFANITY_DICTIONARY = [
  'fuck',
  'fk',
  'fucking',
  'fking',
  'shit',
  'shity',
  'shitty',
  'ass',
  'asshole',
  'trash',
  'garbage',
];

const SORTED_PROFANITY_TERMS = [...PROFANITY_DICTIONARY].sort((a, b) => b.length - a.length);

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function censorToken(token) {
  let censoredToken = token;

  SORTED_PROFANITY_TERMS.forEach((blockedWord) => {
    const regex = new RegExp(escapeRegExp(blockedWord), 'gi');
    censoredToken = censoredToken.replace(regex, (match) => '*'.repeat(match.length));
  });

  return censoredToken;
}

export function censorProfanity(text) {
  return String(text || '').replace(/\S+/g, (token) => censorToken(token));
}

export function getDynamicReviewBoxStyle(reviewBody) {
  const text = String(reviewBody || '');
  const explicitLineCount = text.split('\n').length;
  const wrappedLineEstimate = Math.ceil(text.length / 95);
  const estimatedLines = Math.max(1, explicitLineCount, wrappedLineEstimate);
  const estimatedMinHeightPx = Math.max(88, Math.min(240, (estimatedLines * 22) + 16));

  return {
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    minHeight: `${estimatedMinHeightPx}px`,
    maxHeight: '55vh',
    overflowY: 'auto',
    overflowX: 'hidden',
  };
}

export function formatReviewDate(value) {
  if (!value) return 'N/A';

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function getReviewImageUrl(review) {
  const relativeUrl = review?.image?.url;
  if (!relativeUrl) {
    return null;
  }

  return new URL(relativeUrl, `${API_BASE_URL}/`).toString();
}
