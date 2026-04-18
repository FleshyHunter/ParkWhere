import { Link, useLocation, useParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/Reviews/ReviewList';
import ReviewForm from '../components/Reviews/ReviewForm';
import authTokenStore from '../services/authTokenStore';
import { getAvailabilityTier, getCarAvailability } from '../utils/availability';

function formatLastUpdated(value) {
  if (!value) {
    return 'Live feed not loaded yet';
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return 'Unknown';
  }

  return timestamp.toLocaleString();
}

function toValidCoordinate(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toReviewSource(source) {
  return String(source || '').toUpperCase() === 'URA' ? 'URA' : 'LTA';
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// --- Rate normalization -----------------------------------------------------
// Returns [{ period, time, rate }] rows regardless of source.

function normalizeHdbRates(item) {
  const raw = item?.attributes?.parkingRate;
  if (!isNonEmptyString(raw)) return [];

  // HDB special-rate string (known constant from the server handler). Rather
  // than parse it with regex, we match its two known shapes and render them
  // into explicit tiered rows.
  const hasSpecialHigh = raw.includes('$1.20 per half-hour');
  const hasSpecialLow = raw.includes('$0.60 per half-hour');
  const hasOtherHours = raw.toLowerCase().includes('other hours');
  if (hasSpecialHigh && hasSpecialLow && hasOtherHours) {
    return [
      { period: 'Mon - Sat', time: '7am - 5pm', rate: '$1.20 / 30 mins' },
      { period: 'All days', time: 'Other hours', rate: '$0.60 / 30 mins' },
    ];
  }

  // Standard HDB rate — single flat rate. Normalize "per half-hour" /
  // "per 1/2 hr" into the "/ 30 mins" convention used across the page.
  const niceRate = raw
    .replace(/\s*per\s*/i, ' / ')
    .replace(/\bhalf-hour\b/gi, '30 mins')
    .replace(/\b1\/2\s*hr\b/gi, '30 mins');
  return [{ period: 'All days', time: 'All day', rate: niceRate }];
}

function formatUraRate(rate, mins) {
  if (!isNonEmptyString(rate)) return null;

  // URA returns rate values like "$0.60" or "0.60" (and occasionally text such
  // as "No Parking"). Strip non-numeric characters before parsing so we don't
  // drop rows when the dollar sign is baked into the string.
  const cleaned = String(rate).replace(/[^0-9.]/g, '');
  if (!cleaned) {
    // Non-numeric rate (e.g. "No Parking") — surface as-is so drivers still see it.
    return rate.trim();
  }

  const dollars = Number(cleaned);
  if (!Number.isFinite(dollars)) return null;

  // Surface free-parking windows explicitly rather than hiding the row.
  if (dollars === 0) return 'Free';

  const formattedDollars = `$${dollars.toFixed(2)}`;

  // Map the duration-per-charge into a driver-friendly unit label. URA
  // expresses this in minutes ("30" or "60"); convert to "half-hour" /
  // "hour" for the common cases.
  const minutes = Number(mins);
  if (Number.isFinite(minutes) && minutes > 0) {
    let unit;
    if (minutes === 30) unit = 'half-hour';
    else if (minutes === 60) unit = 'hour';
    else if (minutes % 60 === 0) unit = `${minutes / 60} hour${minutes / 60 > 1 ? 's' : ''}`;
    else unit = `${minutes} mins`;
    return `${formattedDollars} / ${unit}`;
  }

  // `mins` came through as a non-numeric string (rare, but URA has surprised
  // us before). Preserve it verbatim so the unit isn't just missing.
  if (isNonEmptyString(mins)) {
    return `${formattedDollars} / ${String(mins).trim()}`;
  }

  return formattedDollars;
}

// Parse URA time strings ("0700", "07:00", "07.00 AM") into minutes-since-
// midnight so we can sort rows chronologically within each day-type group.
function parseTimeToMinutes(value) {
  if (!isNonEmptyString(value)) return Number.POSITIVE_INFINITY;
  const s = value.trim();

  const militaryMatch = s.match(/^(\d{1,2})[:.]?(\d{2})$/);
  if (militaryMatch) {
    const h = Number(militaryMatch[1]);
    const m = Number(militaryMatch[2]);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  }

  const twelveHrMatch = s.match(/^(\d{1,2})[:.](\d{2})\s*(AM|PM)$/i);
  if (twelveHrMatch) {
    let h = Number(twelveHrMatch[1]);
    const m = Number(twelveHrMatch[2]);
    const period = twelveHrMatch[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  }

  return Number.POSITIVE_INFINITY;
}

// Combine day-types into a human-readable period label. When all three match,
// we collapse to "All days"; two-of-three combinations use natural groupings
// (Mon - Sat, Weekends & PH); single day-types keep their name.
function combinePeriodLabel(dayTypes) {
  const has = (x) => dayTypes.includes(x);
  const wk = has('Weekdays');
  const sa = has('Saturday');
  const su = has('Sun / PH');

  if (wk && sa && su) return 'All days';
  if (wk && sa) return 'Mon - Sat';
  if (sa && su) return 'Weekends & PH';
  if (wk && su) return 'Weekdays & Sun / PH';
  return dayTypes.join(' & ');
}

// Sort-within-time-window order: broader periods appear first so drivers see
// "All days $1.20" before any day-type-specific variants.
function periodSortOrder(dayTypes) {
  if (dayTypes.length === 3) return 0;
  if (dayTypes.includes('Weekdays') && dayTypes.includes('Saturday')) return 1;
  if (dayTypes.includes('Weekdays')) return 2;
  if (dayTypes.includes('Saturday')) return 3;
  return 4;
}

function normalizeUraRates(records) {
  if (!Array.isArray(records) || records.length === 0) return [];

  const carRecords = records.filter((r) => {
    const cat = String(r?.vehCat || '').toLowerCase();
    return cat === '' || cat === 'car' || cat.includes('car');
  });
  const source = carRecords.length > 0 ? carRecords : records;

  const allRows = [];

  source.forEach((rec) => {
    const timeRange = (isNonEmptyString(rec?.startTime) && isNonEmptyString(rec?.endTime))
      ? `${rec.startTime} - ${rec.endTime}`
      : 'All day';
    const timeSortKey = parseTimeToMinutes(rec?.startTime);

    // Within this single time window, group day-types by identical formatted
    // rate string. If weekday = saturday = sun/PH rate, they collapse into
    // one row labeled "All days" instead of three separate rows.
    const byRate = new Map();
    const addDay = (dayType, formatted) => {
      if (!formatted) return;
      const list = byRate.get(formatted) || [];
      list.push(dayType);
      byRate.set(formatted, list);
    };

    addDay('Weekdays', formatUraRate(rec?.weekdayRate, rec?.weekdayMin));
    addDay('Saturday', formatUraRate(rec?.satdayRate, rec?.satdayMin));
    addDay('Sun / PH', formatUraRate(rec?.sunPHRate, rec?.sunPHMin));

    byRate.forEach((dayTypes, rate) => {
      allRows.push({
        period: combinePeriodLabel(dayTypes),
        time: timeRange,
        rate,
        timeSortKey,
        periodSortKey: periodSortOrder(dayTypes),
      });
    });
  });

  // Primary sort by time window (chronological), secondary by period breadth
  // so "All days" appears above day-type-specific variants for the same window.
  allRows.sort((a, b) => {
    if (a.timeSortKey !== b.timeSortKey) return a.timeSortKey - b.timeSortKey;
    return a.periodSortKey - b.periodSortKey;
  });

  return allRows.map(({ timeSortKey, periodSortKey, ...row }) => row); // eslint-disable-line no-unused-vars
}

// Shared time-range pattern (e.g. "7am-7pm", "7:00am to 7:00pm").
const LTA_RANGE_RE = /(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\s*(?:-|–|—|to)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))/i;

// Tokens that reliably indicate a timing / day-type qualifier — used to
// decide whether a colon-prefix is a timing header or just two rate tiers
// separated by a colon.
const TIMING_TOKEN_RE = /\b(am|pm|mon|tue|wed|thu|fri|sat|sun|ph|weekday|weekdays|weekend|weekends|daily|before|after|bef\.?|aft\.?|public\s*holiday|public\s*holidays|all\s*day|all\s*days)\b/i;

function prefixHasTimingInfo(prefix) {
  return TIMING_TOKEN_RE.test(String(prefix || ''));
}

// Sniff a day-type qualifier out of free-form text (typically the contents
// of a parenthesized note like "(Mon - Fri)" or "(Sat, Sun & PH)", or the
// prefix before a colon like "Mon-Fri 7am-6pm:"). Returns the matching
// period label in our internal vocabulary, or null.
function detectDayTypeFromText(text) {
  const s = String(text || '')
    .toLowerCase()
    .replace(/[.,&]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (/\beveryday\b/.test(s) || /\ball\s+days?\b/.test(s)) return 'All days';

  const hasSat = /\bsat\b/.test(s);
  const hasSun = /\bsun\b/.test(s);
  const hasPh = /\bph\b/.test(s) || /\bpublic\s+holidays?\b/.test(s);
  const hasMonFri = /\bmon\b[\s\-–—to]+\bfri\b/.test(s) || /\bweekdays?\b/.test(s);
  const hasMonSat = /\bmon\b[\s\-–—to]+\b(?:sat|thu)\b/.test(s);

  if (hasMonSat) return 'Mon - Sat';
  if (hasSat && hasSun && hasPh) return 'Weekends & PH';
  if (hasSat && (hasSun || hasPh)) return 'Weekends & PH';
  if (hasMonFri) return 'Weekdays';
  if (hasSat && !hasSun && !hasPh) return 'Saturday';
  if (hasSun || hasPh) return 'Sun / PH';

  return null;
}

// Pull a time label out of free-form timing text (e.g. "Mon-Fri 7am-6pm",
// "before 6pm", "all day"). Returns null if nothing identifiable.
function extractTimeFromPrefix(prefix) {
  const text = String(prefix || '');

  const rangeMatch = text.match(LTA_RANGE_RE);
  if (rangeMatch) {
    const start = rangeMatch[1].replace(/\s+/g, '').toLowerCase();
    const end = rangeMatch[2].replace(/\s+/g, '').toLowerCase();
    return `${start} - ${end}`;
  }

  const beforeMatch = text.match(/\b(?:before|bef\.?)\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)?/i);
  if (beforeMatch) {
    const sfx = (beforeMatch[2] || '').toLowerCase();
    return `Before ${beforeMatch[1]}${sfx}`;
  }

  const afterMatch = text.match(/\b(?:after|aft\.?)\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)?/i);
  if (afterMatch) {
    const sfx = (afterMatch[2] || '').toLowerCase();
    return `After ${afterMatch[1]}${sfx}`;
  }

  if (/\ball\s*days?\b/i.test(text)) return 'All day';

  return null;
}

// Classify a single rate segment. First checks for a colon-prefix (e.g.
// "Mon-Fri 7am-6pm: $1.50 per 30 min") because the user's LTA rules say
// anything before a `:` or `:-` is timing, and anything after is the rate.
// Parenthesized qualifiers, explicit time ranges inside the rate body, and
// before/after/lone am/pm mentions are also handled as fallbacks.
function classifyLtaRatePart(part) {
  let time = null;
  let periodOverride = null;
  let cleaned = part.trim();

  // 1. Colon-prefix extraction. The lookbehind `(?<!\d)` prevents matching
  // colons that are part of a time literal like "7:00am".
  const colonMatch = cleaned.match(/^(.+?)\s*(?<!\d):-?\s*(\S.+)$/);
  if (colonMatch && prefixHasTimingInfo(colonMatch[1])) {
    const prefix = colonMatch[1].trim();
    time = extractTimeFromPrefix(prefix);
    periodOverride = detectDayTypeFromText(prefix);
    cleaned = colonMatch[2].trim();
  }

  // 2. Parenthesized qualifiers inside the rate body — fills any slot the
  // colon-prefix didn't. Good for "$1.50 per 30 min (Mon-Fri 7am-6pm)".
  const parenMatches = [...cleaned.matchAll(/\(([^)]+)\)/g)];
  parenMatches.forEach((m) => {
    const inner = m[1].trim();
    cleaned = cleaned.replace(m[0], ' ');

    if (!time) {
      const innerTime = extractTimeFromPrefix(inner);
      if (innerTime) time = innerTime;
    }
    if (!periodOverride) {
      periodOverride = detectDayTypeFromText(inner);
    }
  });
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  // 3. In-text time range, before/after, lone am/pm — only if still missing.
  if (!time) {
    time = extractTimeFromPrefix(cleaned);
    if (time) {
      const rangeMatch = cleaned.match(LTA_RANGE_RE);
      if (rangeMatch) {
        cleaned = cleaned.replace(rangeMatch[0], '').trim();
      } else {
        cleaned = cleaned
          .replace(/\b(?:before|bef\.?)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?/i, '')
          .replace(/\b(?:after|aft\.?)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?/i, '')
          .replace(/\ball\s*days?\b/i, '')
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
  }
  if (!time) {
    const loneMatch = cleaned.match(/\b(\d{1,2}(?:[:.]\d{2})?)\s*(am|pm)\b/i);
    if (loneMatch) {
      time = `${loneMatch[1]}${loneMatch[2].toLowerCase()}`;
      cleaned = cleaned.replace(loneMatch[0], '').trim();
    }
  }

  // 4. Duration qualifier normalization. Order matters — check specific
  // "1st / subsequent" variants before the generic "per hr".
  let rate = cleaned
    .replace(/\bfor\s+1st\s+(hr|hour)/gi, '/ hour')
    .replace(/\bfor\s+(?:sub\.?|subsequent)\s*(?:1\/2|half)\s*(hr|hour)/gi, '/ sub. half-hour')
    .replace(/\bfor\s+(?:sub\.?|subsequent)\s*(hr|hour)/gi, '/ sub. hour')
    .replace(/\bper\s+(?:sub\.?|subsequent)\s*(?:1\/2|half)\s*(hr|hour)/gi, '/ sub. half-hour')
    .replace(/\bper\s+(?:sub\.?|subsequent)\s*(hr|hour)/gi, '/ sub. hour')
    .replace(/\bper\s+(?:1\/2|half)\s*(hr|hour)/gi, '/ half-hour')
    .replace(/\bper\s+(hr|hour)/gi, '/ hour')
    .replace(/\bper\s+(\d+)\s*min(?:ute)?s?\b/gi, '/ $1 mins')
    .replace(/\bfor\s+(\d+)\s*min(?:ute)?s?\b/gi, '/ $1 mins')
    .replace(/\bper\s+min(?:ute)?s?\b/gi, '/ min')
    .replace(/\/\s*min(?:ute)?s?\b/gi, '/ min')
    .replace(/\bper\s+day\b/gi, '/ day')
    .replace(/\bper\s+entry\b/gi, '/ entry')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip dangling punctuation and any leftover empty parens.
  rate = rate.replace(/\(\s*\)/g, '').replace(/^[,/\s]+/, '').replace(/[,/\s]+$/, '').trim();

  return {
    time: time || 'All day',
    rate: rate || part.trim(),
    periodOverride,
  };
}

// Expand a top-level LTA rate segment into one or more sub-segments.
// When the segment has a colon-prefix that carries timing/day-type info
// (e.g. "Mon-Fri 7am-6pm: $1.50 per 30 min, $2 per sub. 30 min"), the body
// after the colon may itself be comma-separated tier rates — split those
// and re-attach the prefix so each tier classifies correctly. Without a
// colon-prefix, commas are safe to split on directly ("$2 for 1st hr, $1
// for sub. 1/2 hr"). Commas inside a colon-prefix's day list (e.g. "Sat,
// Sun & PH: $2") are preserved.
function expandLtaSegment(seg) {
  const colonMatch = seg.match(/^(.+?)\s*(?<!\d):-?\s*(\S.+)$/);
  if (colonMatch && prefixHasTimingInfo(colonMatch[1])) {
    const prefix = colonMatch[1].trim();
    const body = colonMatch[2].trim();
    const bodyParts = body.split(',').map((p) => p.trim()).filter(Boolean);
    if (bodyParts.length === 0) return [seg];
    return bodyParts.map((bp) => `${prefix}: ${bp}`);
  }
  return seg.split(',').map((p) => p.trim()).filter(Boolean);
}

// Parse a full rate string into one or more { time, rate } entries. Segments
// are split on BOTH `;` and `,` so comma-separated tiers also expand onto
// new lines. Segments sharing a time label (e.g. the "1st hr" and
// "sub. 1/2 hr" parts that both apply across the whole day) merge into one
// entry whose rate contains a newline per segment — rendered as multi-line
// text in the table cell. A "daily" keyword anywhere in the input sets
// periodOverride so the output row is labeled as "Daily" regardless of which
// day-type field it came from.
function parseLtaRateString(raw) {
  if (!isNonEmptyString(raw)) return [];

  const rawStr = String(raw);
  const globalIsDaily = /\bdaily\b/i.test(rawStr);

  // Strip "daily" globally so it doesn't leak into the rate cell.
  const prepared = globalIsDaily ? rawStr.replace(/\bdaily\b/gi, ' ') : rawStr;

  // Two-phase split: `;` is always a safe top-level separator; comma-splitting
  // happens inside expandLtaSegment, which knows not to split commas that
  // belong to a colon-prefix's day list (e.g. "Sat, Sun & PH: $2").
  const topSegments = prepared.split(';').map((s) => s.trim()).filter(Boolean);
  const subSegments = topSegments.flatMap(expandLtaSegment);

  const classified = subSegments
    .map(classifyLtaRatePart)
    .filter((entry) => entry.rate && entry.rate.trim() !== '');

  // Group by (periodOverride, time) so multiple segments that share both merge
  // into one multi-line row — e.g. "1st hr" + "sub. 1/2 hr" under the same
  // "Mon-Fri 7am-6pm:" prefix collapse into a single row with two rate lines.
  const byKey = new Map();
  classified.forEach(({ time, rate, periodOverride }) => {
    const key = `${periodOverride || ''}||${time}`;
    if (!byKey.has(key)) {
      byKey.set(key, { time, periodOverride: periodOverride || null, lines: [] });
    }
    byKey.get(key).lines.push(rate);
  });

  return Array.from(byKey.values()).map(({ time, periodOverride, lines }) => ({
    time,
    rate: lines.join('\n'),
    // Per-part parenthesized/colon-prefix day-type wins over a global "daily"
    // flag so a segment like "$2 per hour (Sat & PH)" is labelled
    // Weekends & PH, not Daily.
    periodOverride: periodOverride || (globalIsDaily ? 'Daily' : null),
  }));
}

function normalizeLtaRates(records) {
  if (!Array.isArray(records) || records.length === 0) return [];

  const carRecords = records.filter((r) => {
    const cat = String(r?.category || '').toLowerCase();
    return cat === '' || cat === 'c' || cat === 'car' || cat.includes('car');
  });
  const source = carRecords.length > 0 ? carRecords : records;

  const rows = [];
  // Override-flagged entries (Daily or a parsed parenthesized day-type) can
  // arrive identically from multiple day-type fields — dedupe so we don't
  // emit the same row repeatedly.
  const emittedOverride = new Set();
  const pushOverrideRow = (period, time, rate) => {
    const key = `${period}||${time}||${rate}`;
    if (emittedOverride.has(key)) return;
    emittedOverride.add(key);
    rows.push({ period, time, rate });
  };

  source.forEach((rec) => {
    const r1 = isNonEmptyString(rec?.weekdays_rate_1) ? rec.weekdays_rate_1.trim() : null;
    const r2 = isNonEmptyString(rec?.weekdays_rate_2) ? rec.weekdays_rate_2.trim() : null;
    const sat = isNonEmptyString(rec?.saturday_rate) ? rec.saturday_rate.trim() : null;
    const sun = isNonEmptyString(rec?.sunday_publicholiday_rate) ? rec.sunday_publicholiday_rate.trim() : null;

    // Two-tier weekday path: distinct tiers have no time boundary, so emit
    // each tier's parsed entries separately (they can't day-collapse cleanly).
    let weekdayRawRate = null;
    if (r1 && r2 && r1 !== r2) {
      parseLtaRateString(r1).forEach((e) => {
        const period = e.periodOverride ? `${e.periodOverride} (tier 1)` : 'Weekdays (tier 1)';
        if (e.periodOverride) {
          pushOverrideRow(period, e.time, e.rate);
        } else {
          rows.push({ period, time: e.time, rate: e.rate });
        }
      });
      parseLtaRateString(r2).forEach((e) => {
        const period = e.periodOverride ? `${e.periodOverride} (tier 2)` : 'Weekdays (tier 2)';
        if (e.periodOverride) {
          pushOverrideRow(period, e.time, e.rate);
        } else {
          rows.push({ period, time: e.time, rate: e.rate });
        }
      });
    } else {
      weekdayRawRate = r1 || r2;
    }

    // Parse each day-type's rate, then collapse day-types by matching
    // (time, rate) so shared rates across days render as "All days" etc.
    // Entries with a periodOverride bypass the collapse (their period label
    // is already authoritative).
    const byKey = new Map();
    const addDay = (dayType, raw) => {
      if (!raw) return;
      parseLtaRateString(raw).forEach((entry) => {
        if (entry.periodOverride) {
          pushOverrideRow(entry.periodOverride, entry.time, entry.rate);
          return;
        }
        const key = `${entry.time}||${entry.rate}`;
        if (!byKey.has(key)) {
          byKey.set(key, { time: entry.time, rate: entry.rate, dayTypes: [] });
        }
        byKey.get(key).dayTypes.push(dayType);
      });
    };
    addDay('Weekdays', weekdayRawRate);
    addDay('Saturday', sat);
    addDay('Sun / PH', sun);

    byKey.forEach(({ time, rate, dayTypes }) => {
      rows.push({
        period: combinePeriodLabel(dayTypes),
        time,
        rate,
      });
    });
  });

  return rows;
}

function normalizeRates(item, rates) {
  const source = String(item?.source || '').toUpperCase();
  if (source === 'HDB') return normalizeHdbRates(item);
  if (source === 'URA') return normalizeUraRates(rates?.uraRawRates);
  if (source === 'LTA') return normalizeLtaRates(rates?.ltaRawRates);
  return [];
}

// --- Per-source facility rows ----------------------------------------------
// Returns [{ label, value }] rows for the Availability & Details section.

function getFacilityRows(item, rates) {
  const source = String(item?.source || '').toUpperCase();
  const attrs = item?.attributes || {};

  const rows = [];
  const pushIf = (label, value) => {
    if (value === null || value === undefined || value === '' || String(value).trim() === '') return;
    rows.push({ label, value });
  };

  if (source === 'HDB') {
    pushIf('Carpark Type', item?.subtitle);
    pushIf('Parking System', attrs.parkingSystem);
    pushIf('Visitor Parking', attrs.shortTermParking);
    pushIf('Night Parking', attrs.nightParking);
    if (Number.isFinite(Number(attrs.gantryHeight)) && Number(attrs.gantryHeight) > 0) {
      rows.push({ label: 'Gantry Height', value: `${Number(attrs.gantryHeight).toFixed(1)} m` });
    }
  } else if (source === 'URA') {
    // URA parkingSystem lives on the rate records — surface a single value if
    // all records agree, otherwise pick the first non-empty one.
    const records = Array.isArray(rates?.uraRawRates) ? rates.uraRawRates : [];
    const parkingSystem = records
      .map((r) => (isNonEmptyString(r?.parkingSystem) ? r.parkingSystem.trim() : null))
      .find(Boolean);
    pushIf('Parking System', parkingSystem);
  } else if (source === 'LTA') {
    pushIf('Location Area', item?.area);
  }

  return rows;
}

const ACCOUNT_STATUS_META = {
  Activated: {
    icon: 'bi-check-circle-fill',
    iconClass: 'text-success',
    badgeClass: 'bg-success',
    label: 'Activated',
  },
  Unverified: {
    icon: 'bi-exclamation-circle-fill',
    iconClass: 'text-warning',
    badgeClass: 'bg-warning text-dark',
    label: 'Unverified',
  },
  Deactivated: {
    icon: 'bi-x-circle-fill',
    iconClass: 'text-danger',
    badgeClass: 'bg-danger',
    label: 'Deactivated',
  },
};

// TODO: replace with real community tag aggregation from review data.
const PLACEHOLDER_COMMUNITY_TAGS = [
  'Narrow Lots',
  'Killer Kerbs',
  'Steep Ramp',
  'EV Charging',
  'Sheltered',
  'Clean Toilets',
];

function CarparkDetailsPage() {
  const { source = '', code = '' } = useParams();
  const location = useLocation();
  const normalizedSource = decodeURIComponent(source).toUpperCase();
  const normalizedCode = decodeURIComponent(code).toUpperCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [item, setItem] = useState(null);
  const [rates, setRates] = useState({ ltaRawRates: [], uraRawRates: [] });
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsData, setReviewsData] = useState(null);
  const [editingReview, setEditingReview] = useState(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [loginPrompt, setLoginPrompt] = useState(false);
  const [authUserProfile, setAuthUserProfile] = useState(null);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState(null);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const currentUserId = authTokenStore.getAuthUserId();
  const [hasAuthSession, setHasAuthSession] = useState(() => authTokenStore.hasAuthSession());

  useEffect(() => {
    let isMounted = true;

    const loadDetails = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await userService.getCarparkDetails(normalizedSource, normalizedCode);
        const matchedItem = response?.item || null;

        if (!isMounted) return;

        setLastUpdated(response?.lastUpdated || null);
        setItem(matchedItem);
        setRates({
          ltaRawRates: Array.isArray(response?.rates?.ltaRawRates) ? response.rates.ltaRawRates : [],
          uraRawRates: Array.isArray(response?.rates?.uraRawRates) ? response.rates.uraRawRates : [],
        });

        if (!matchedItem) {
          setError('Carpark not found. It may have been removed or the code is invalid.');
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Unable to load carpark details.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadDetails();

    return () => { isMounted = false; };
  }, [normalizedCode, normalizedSource]);

  const loadReviews = useCallback(async () => {
    if (!item?.code) {
      setReviewsData(null);
      setReviewsError('');
      return;
    }

    setReviewsLoading(true);
    setReviewsError('');
    try {
      const data = await reviewService.listForCarpark({
        carparkId: item.code,
        carparkSource: toReviewSource(item.source),
        carparkName: item.title || item.code,
      });
      setReviewsData(data);
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Unable to load reviews.');
    } finally {
      setReviewsLoading(false);
    }
  }, [item?.code, item?.source, item?.title]);

  useEffect(() => {
    setEditingReview(null);
    setShowReviewForm(false);
    loadReviews();
  }, [loadReviews]);

  const handleReviewSaved = async () => {
    setEditingReview(null);
    setShowReviewForm(false);
    await loadReviews();
  };

  const handleReviewDelete = (review) => {
    setReviewToDelete(review);
    const modalEl = document.getElementById('DeleteReviewModal');
    if (modalEl) {
      const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
      modal.show();
    }
  };

  const confirmReviewDelete = async () => {
    if (!reviewToDelete) return;
    try {
      await reviewService.remove(reviewToDelete._id);
      await loadReviews();
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Unable to delete review.');
    } finally {
      setReviewToDelete(null);
      const modalEl = document.getElementById('DeleteReviewModal');
      if (modalEl) {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.hide();
      }
    }
  };

  const syncAuthSession = useCallback(async () => {
    try {
      const session = await userService.getAuthSessionStatus();
      const authenticated = Boolean(session?.isAuthenticated);
      setHasAuthSession(authenticated);
      setAuthUserProfile(session?.user || null);
      setLoginPrompt(false);
      return authenticated ? (session?.user || null) : null;
    } catch {
      setHasAuthSession(false);
      setAuthUserProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void syncAuthSession();
    const handleFocus = () => { void syncAuthSession(); };
    window.addEventListener('focus', handleFocus);
    return () => { window.removeEventListener('focus', handleFocus); };
  }, [syncAuthSession]);

  useEffect(() => {
    const modalEl = document.getElementById('DeleteReviewModal');
    if (!modalEl) return;
    const handleHidden = () => setReviewToDelete(null);
    modalEl.addEventListener('hidden.bs.modal', handleHidden);
    return () => modalEl.removeEventListener('hidden.bs.modal', handleHidden);
  }, []);

  useEffect(() => {
    const modalEl = document.getElementById('VerifyAccountModal');
    if (!modalEl) return undefined;

    const handleShow = () => setIsVerifyModalOpen(true);
    const handleHidden = () => {
      setIsVerifyModalOpen(false);
      setVerificationNotice(null);
    };

    modalEl.addEventListener('show.bs.modal', handleShow);
    modalEl.addEventListener('hidden.bs.modal', handleHidden);

    return () => {
      modalEl.removeEventListener('show.bs.modal', handleShow);
      modalEl.removeEventListener('hidden.bs.modal', handleHidden);
    };
  }, []);

  useEffect(() => {
    if (!isVerifyModalOpen) return undefined;
    const timerId = window.setInterval(() => { void syncAuthSession(); }, 4000);
    return () => { window.clearInterval(timerId); };
  }, [isVerifyModalOpen, syncAuthSession]);

  const openLoginModal = useCallback(() => {
    const modalEl = document.getElementById('LoginModal');
    if (!modalEl) {
      setLoginPrompt(true);
      return;
    }
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }, []);

  const openVerifyAccountModal = useCallback(() => {
    setVerificationNotice(null);
    const modalEl = document.getElementById('VerifyAccountModal');
    if (!modalEl) return;
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }, []);

  const ensureCanWriteReview = useCallback(async () => {
    const user = await syncAuthSession();
    if (!user) {
      openLoginModal();
      return false;
    }
    if (user.status !== 'Activated') {
      openVerifyAccountModal();
      return false;
    }
    return true;
  }, [openLoginModal, openVerifyAccountModal, syncAuthSession]);

  const handleSendVerificationEmail = useCallback(async () => {
    setIsSendingVerification(true);
    setVerificationNotice(null);

    try {
      const result = await userService.resendVerifyEmail();
      const successContent = Array.isArray(result?.messages) && result.messages.length > 0
        ? result.messages.join(' ')
        : (result?.message || 'Verification email has been sent.');

      setVerificationNotice({ type: 'success', content: successContent });
      await syncAuthSession();
    } catch (err) {
      setVerificationNotice({
        type: 'danger',
        content: err instanceof Error ? err.message : 'Unable to send verification email right now.',
      });
    } finally {
      setIsSendingVerification(false);
    }
  }, [syncAuthSession]);

  // --- Derived values ------------------------------------------------------
  const latitude = toValidCoordinate(item?.latitude);
  const longitude = toValidCoordinate(item?.longitude);
  const hasCoordinates = latitude !== null && longitude !== null;

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : null;
  const backToListingsSearch = typeof location.state?.fromCarparksSearch === 'string'
    ? location.state.fromCarparksSearch
    : '';

  const availability = item ? getCarAvailability(item) : { lots: null, total: null };
  const availabilityTier = item ? getAvailabilityTier(item) : { color: 'secondary', label: 'No live data' };
  const hasAvailabilityNumber = typeof availability.lots === 'number';
  const availabilityLabel = hasAvailabilityNumber
    ? `${availabilityTier.label} - ${availability.lots}`
    : availabilityTier.label;

  const facilityRows = useMemo(
    () => (item ? getFacilityRows(item, rates) : []),
    [item, rates],
  );
  const rateRows = useMemo(
    () => (item ? normalizeRates(item, rates) : []),
    [item, rates],
  );

  // Build the "Map View" URL — passes lat/lng directly so FindCarpark can
  // skip Nominatim and center on the exact carpark location.
  const mapViewUrl = useMemo(() => {
    if (!item) return '/find-carpark';
    const params = new URLSearchParams();
    if (item.source) params.set('source', item.source);
    if (item.code) params.set('code', item.code);
    if (item.title) params.set('label', item.title);
    if (latitude != null) params.set('lat', String(latitude));
    if (longitude != null) params.set('lng', String(longitude));
    const qs = params.toString();
    return qs ? `/find-carpark?${qs}` : '/find-carpark';
  }, [item, latitude, longitude]);

  const normalizedAccountStatus = authUserProfile?.status || 'Unverified';
  const isActivatedUser = normalizedAccountStatus === 'Activated';
  const isUnverifiedUser = normalizedAccountStatus === 'Unverified';
  const canWriteReviews = hasAuthSession && normalizedAccountStatus === 'Activated';
  const resolvedAccountStatus = ACCOUNT_STATUS_META[normalizedAccountStatus] || ACCOUNT_STATUS_META.Unverified;

  return (
    <section className="py-4">
      <div className="mb-3 d-flex justify-content-between align-items-center">
        <Link className="btn btn-sm btn-outline-secondary" to={`/browse${backToListingsSearch}`}>
          <i className="bi bi-arrow-left me-1" /> Back
        </Link>
        <span className="text-muted small">Live feed updated: {formatLastUpdated(lastUpdated)}</span>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      {loading ? (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        </div>
      ) : item && (
        <>
          {/* Hero: title + Map View + Open-in-Google-Maps. Hide duplicate
              address (HDB uses the address as the title, so showing
              item.address again would just repeat the same string). */}
          <div className="mb-3 d-flex justify-content-between align-items-start gap-3 flex-wrap">
            <div className="flex-grow-1">
              <h1 className="h3 fw-bold mb-1">{item.title || normalizedCode}</h1>
              {item.address && item.address !== item.title && (
                <p className="text-muted mb-0">{item.address}</p>
              )}
            </div>
            <div className="d-flex gap-2 flex-shrink-0">
              <Link to={mapViewUrl} className="btn btn-outline-primary">
                <i className="bi bi-map me-1" /> Map View
              </Link>
              {googleMapsUrl && (
                <a
                  className="btn btn-outline-secondary"
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in Google Maps for turn-by-turn navigation"
                >
                  <i className="bi bi-box-arrow-up-right me-1" /> Google Maps
                </a>
              )}
            </div>
          </div>

          {/* Availability */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Current Availability</h2>
              <div className="d-flex align-items-center gap-2">
                <span
                  className={`rounded-circle bg-${availabilityTier.color} flex-shrink-0`}
                  style={{ width: 10, height: 10 }}
                  aria-hidden="true"
                />
                <span>{availabilityLabel}</span>
              </div>
            </div>
          </div>

          {/* Details (source-specific facility info — hidden when empty, e.g.
              URA carparks currently have no extra facility fields to show). */}
          {facilityRows.length > 0 && (
            <div className="card shadow-sm border-0 mb-3">
              <div className="card-body">
                <h2 className="h6 fw-bold mb-3">Details</h2>
                <div className="row g-3">
                  {facilityRows.map((row) => (
                    <div className="col-12 col-md-6" key={row.label}>
                      <div className="text-muted small mb-1">{row.label}</div>
                      <div>{row.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Parking Rates */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Parking Rates</h2>
              {rateRows.length === 0 ? (
                <p className="text-muted small mb-0">Rate information is not available for this carpark.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Period</th>
                        <th>Time</th>
                        <th className="text-end">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rateRows.map((row, idx) => (
                        <tr key={`${row.period}-${row.time}-${idx}`}>
                          <td>{row.period}</td>
                          <td>{row.time}</td>
                          <td className="text-end" style={{ whiteSpace: 'pre-line' }}>{row.rate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Community Insights */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Community Insights</h2>
              <div className="d-flex flex-wrap gap-2">
                {PLACEHOLDER_COMMUNITY_TAGS.map((tag) => (
                  <span
                    key={tag}
                    className="badge rounded-pill text-bg-light border text-secondary"
                    style={{ fontWeight: 500 }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Reviews */}
          <div className="card shadow-sm border-0">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h2 className="h6 fw-bold mb-0">User Reviews</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const canWrite = await ensureCanWriteReview();
                    if (!canWrite) return;
                    setEditingReview(null);
                    setShowReviewForm((prev) => !prev);
                  }}
                >
                  <i className="bi bi-plus-circle me-1"></i>
                  {canWriteReviews && showReviewForm ? 'Close Form' : 'Add Your Review'}
                </button>
              </div>

              {loginPrompt && !hasAuthSession && (
                <div className="alert alert-warning py-2 mb-3" role="alert">
                  Please log in first.
                </div>
              )}

              {!hasAuthSession && (
                <div className="alert alert-info py-2 mb-3" role="alert">
                  <i className="bi bi-info-circle me-2"></i>
                  Login to write a review.
                </div>
              )}
              {hasAuthSession && isUnverifiedUser && (
                <div className="alert alert-warning py-2 mb-3" role="alert">
                  <i className="bi bi-exclamation-triangle me-2"></i>
                  Please verify your account before leaving a comment or rating.
                </div>
              )}

              {reviewsError && (
                <div className="alert alert-danger py-2" role="alert">
                  <strong>Error:</strong> {reviewsError}
                </div>
              )}

              {canWriteReviews && showReviewForm && (
                <ReviewForm
                  carparkId={item.code}
                  carparkSource={toReviewSource(item.source)}
                  carparkName={item.title || item.code}
                  editingReview={editingReview}
                  onSaved={handleReviewSaved}
                  onCancel={() => {
                    setEditingReview(null);
                    setShowReviewForm(false);
                  }}
                />
              )}

              {reviewsLoading ? (
                <div className="text-center py-4">
                  <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                  </div>
                </div>
              ) : (
                <div
                  className="border rounded p-3"
                  style={{ maxHeight: '560px', overflowY: 'auto' }}
                >
                  <ReviewList
                    appReviews={reviewsData?.appReviews || []}
                    googleReviews={reviewsData?.googleReviews || []}
                    appAverageRating={reviewsData?.appAverageRating || null}
                    googlePlace={reviewsData?.googlePlace || null}
                    currentUserId={currentUserId}
                    onEdit={async (review) => {
                      const canWrite = await ensureCanWriteReview();
                      if (!canWrite) return;
                      setEditingReview(review);
                      setShowReviewForm(true);
                    }}
                    onDelete={handleReviewDelete}
                    onAddReview={async () => {
                      const canWrite = await ensureCanWriteReview();
                      if (!canWrite) return;
                      setEditingReview(null);
                      setShowReviewForm(true);
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <div className="modal fade" id="VerifyAccountModal" tabIndex="-1" aria-labelledby="VerifyAccountModalLabel" aria-hidden="true">
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id="VerifyAccountModalLabel">Please verify your account</h5>
              <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div className="modal-body">
              <p className="mb-2">
                <strong>{authUserProfile?.email || 'N/A'}</strong>
              </p>
              <p className="text-muted small mb-3">
                Verify this email before leaving a comment or rating.
              </p>

              <div className="border rounded p-3 mb-3">
                <div className="text-center py-2">
                  <p className="fw-semibold mb-2">Account Status</p>
                  <i
                    className={`bi ${resolvedAccountStatus.icon} ${resolvedAccountStatus.iconClass}`}
                    style={{ fontSize: '2rem' }}
                  ></i>
                  <p className="mb-0 small mt-2">
                    <span className={`badge ${resolvedAccountStatus.badgeClass}`}>
                      {resolvedAccountStatus.label}
                    </span>
                  </p>
                </div>
              </div>

              {isActivatedUser && (
                <div className="alert alert-success py-2 mb-3" role="alert">
                  Your account is verified. You can now leave a review.
                </div>
              )}

              {verificationNotice && (
                <div className={`alert alert-${verificationNotice.type} py-2 mb-0`} role="alert">
                  {verificationNotice.content}
                </div>
              )}
            </div>
            <div className="modal-footer d-flex justify-content-between">
              <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Close</button>
              <button
                type="button"
                className="btn btn-warning"
                onClick={handleSendVerificationEmail}
                disabled={isSendingVerification || isActivatedUser}
              >
                <i className="bi bi-envelope-check me-1"></i>
                {isActivatedUser ? 'Already Verified' : (isSendingVerification ? 'Sending...' : 'Send Verification Email')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="modal fade" id="DeleteReviewModal" tabIndex="-1" aria-labelledby="DeleteReviewModalLabel" aria-hidden="true">
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id="DeleteReviewModalLabel">Delete Review</h5>
              <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div className="modal-body">
              <p className="mb-0">Are you sure you want to delete your review? This action cannot be undone.</p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
              <button type="button" className="btn btn-danger" onClick={confirmReviewDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default CarparkDetailsPage;
