// Shared carpark rate normalization. Extracted from CarparkDetailsPage so the
// admin edit form can pre-populate its rate-row editor with the same rows the
// public details page renders, instead of dumping the raw source-rate
// collection (which is shaped per-source and far noisier).
//
// Public API: normalizeHdbRates, normalizeUraRates, normalizeLtaRates,
//             normalizeCustomRates, normalizeRates, isNonEmptyString.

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
// (Mon - Sat, Weekends); single day-types keep their name.
function combinePeriodLabel(dayTypes) {
  const has = (x) => dayTypes.includes(x);
  const wk = has('Weekdays');
  const sa = has('Saturday');
  const su = has('Sun / PH');

  if (wk && sa && su) return 'All days';
  if (wk && sa) return 'Mon - Sat';
  if (sa && su) return 'Weekends';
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

// 24-hour time range (e.g. "0700-2230", "0700 - 0700"). LTA off-street
// carparks commonly use this format.
const LTA_RANGE_24H_RE = /(\d{4})\s*(?:-|–|—|to)\s*(\d{4})/;

function convert24HourTo12Hour(hhmm) {
  const str = String(hhmm).padStart(4, '0');
  const hh = Number(str.substring(0, 2));
  const mm = Number(str.substring(2, 4));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hhmm;
  const suffix = hh >= 12 ? 'pm' : 'am';
  const h12 = hh === 0 ? 12 : hh > 12 ? hh - 12 : hh;
  return mm === 0 ? `${h12}${suffix}` : `${h12}.${String(mm).padStart(2, '0')}${suffix}`;
}

// Tokens that reliably indicate a timing / day-type qualifier — used to
// decide whether a colon-prefix is a timing header or just two rate tiers
// separated by a colon. The am/pm branch uses `\d\s*(?:am|pm)` rather than
// `\bam\b` / `\bpm\b` because `\b` does NOT match between a digit and a
// letter (both are word characters), so patterns like "7am-5pm" would
// otherwise fail the check and the colon prefix would leak through.
const TIMING_TOKEN_RE = /(\d\s*(?:am|pm)\b|\d{4}\s*(?:-|–|—|to)\s*\d{4}|\b(?:mon|tue|wed|thu|fri|sat|sun|ph|weekdays?|weekends?|daily|before|after|bef\.?|aft\.?|public\s*holidays?|all\s*days?)\b)/i;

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

  // A negative qualifier like "excluding PH" or "except Sun" is NOT a
  // day-type override — leave it as a free-form note in the rate text.
  if (/\b(excluding|except|exclude|excl\.?)\b/.test(s)) return null;

  if (/\beveryday\b/.test(s) || /\ball\s+days?\b/.test(s)) return 'All days';

  const hasFri = /\bfri\b/.test(s);
  const hasSat = /\bsat\b/.test(s);
  const hasSun = /\bsun\b/.test(s);
  const hasPh = /\bph\b/.test(s) || /\bpublic\s+holidays?\b/.test(s);
  const hasWeekdaysWord = /\bweekdays?\b/.test(s);
  const hasWeekendsWord = /\bweekends?\b/.test(s);

  const hasMonFriRange = /\bmon\b[\s\-–—to]+\bfri\b/.test(s);
  const hasMonThuRange = /\bmon\b[\s\-–—to]+\bthu\b/.test(s);
  const hasMonSatRange = /\bmon\b[\s\-–—to]+\bsat\b/.test(s);

  // Broadest combos first.
  if ((hasMonFriRange && hasSat && (hasSun || hasPh)) || (hasWeekdaysWord && hasWeekendsWord)) {
    return 'All days';
  }

  // Day-range prefixes that include Mon.
  if (hasMonThuRange) return 'Mon - Thu';
  if (hasMonSatRange) return 'Mon - Sat';
  if (hasMonFriRange || hasWeekdaysWord) return 'Weekdays';

  // Fri + Sat + Sun (typically with PH too) = "Fri - Sun/PH" — common in
  // shopping mall / hotel rate sheets where Fri gets weekend pricing.
  if (hasFri && hasSat && hasSun) return 'Fri - Sun/PH';

  // Sat + Sun (with or without PH) = Weekends.
  if (hasSat && (hasSun || hasPh)) return 'Weekends';
  if (hasWeekendsWord) return 'Weekends';

  // Single day-types.
  if (hasSat && !hasSun && !hasPh) return 'Saturday';
  if (hasSun || hasPh) return 'Sun / PH';

  return null;
}

// Pull a time label out of free-form timing text (e.g. "Mon-Fri 7am-6pm",
// "before 6pm", "all day", "0700-2230"). Returns null if nothing identifiable.
function extractTimeFromPrefix(prefix) {
  const text = String(prefix || '');

  const rangeMatch = text.match(LTA_RANGE_RE);
  if (rangeMatch) {
    const start = rangeMatch[1].replace(/\s+/g, '').toLowerCase();
    const end = rangeMatch[2].replace(/\s+/g, '').toLowerCase();
    return `${start} - ${end}`;
  }

  // 24-hour range: "0700-2230" → "7am - 10.30pm". When start == end (e.g.
  // "0700-0700"), the carpark is open 24 hours — label as "All day".
  const range24Match = text.match(LTA_RANGE_24H_RE);
  if (range24Match) {
    if (range24Match[1] === range24Match[2]) return 'All day';
    const start = convert24HourTo12Hour(range24Match[1]);
    const end = convert24HourTo12Hour(range24Match[2]);
    return `${start} - ${end}`;
  }

  // Require an am/pm suffix so phrases like "after 4 hrs of parking" (where
  // "4" is a duration, not a time of day) don't accidentally match.
  const beforeMatch = text.match(/\b(?:before|bef\.?)\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)\b/i);
  if (beforeMatch) {
    return `Before ${beforeMatch[1]}${beforeMatch[2].toLowerCase()}`;
  }

  const afterMatch = text.match(/\b(?:after|aft\.?)\s+(\d{1,2}(?::\d{2})?)\s*(am|pm)\b/i);
  if (afterMatch) {
    return `After ${afterMatch[1]}${afterMatch[2].toLowerCase()}`;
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

  // 1. Iteratively peel off colon-prefixes — handles nested forms like
  // "Mon-Thu: 7am-5pm: $2.20 for 1st 2hrs" where the day-range and the time
  // window are each stamped with their own colon. Stops when no further
  // timing-bearing prefix exists. `(?!\d{2})` after the colon ensures we
  // don't split inside a time literal like "7:00am".
  for (let iter = 0; iter < 4; iter += 1) {
    const m = cleaned.match(/^(.+?)\s*:(?!\d{2})-?\s*(\S.+)$/);
    if (!m || !prefixHasTimingInfo(m[1])) break;
    const prefix = m[1].trim();
    const prefixTime = extractTimeFromPrefix(prefix);
    const prefixDay = detectDayTypeFromText(prefix);
    if (!time && prefixTime) time = prefixTime;
    if (!periodOverride && prefixDay) periodOverride = prefixDay;
    cleaned = m[2].trim();
  }

  // 2. Parenthesized qualifiers inside the rate body — fills any slot the
  // colon-prefix didn't. Good for "$1.50 per 30 min (Mon-Fri 7am-6pm)".
  // If the parenthetical carries no recognizable time/day info (e.g. a note
  // like "(excluding PH)"), leave it in the rate text so the driver sees it.
  // Negation phrases ("excluding", "except", "not") are treated as notes
  // even if the text mentions day-type keywords — we don't want
  // "(excluding PH)" to be misread as a Sun/PH override.
  const parenMatches = [...cleaned.matchAll(/\(([^)]+)\)/g)];
  parenMatches.forEach((m) => {
    const inner = m[1].trim();
    const isNegation = /\b(excluding|except|exclude|excl\.?|not)\b/i.test(inner);
    if (isNegation) return; // keep the note in the rate text as-is

    let consumed = false;

    if (!time) {
      const innerTime = extractTimeFromPrefix(inner);
      if (innerTime) {
        time = innerTime;
        consumed = true;
      }
    }
    if (!periodOverride) {
      const innerDay = detectDayTypeFromText(inner);
      if (innerDay) {
        periodOverride = innerDay;
        consumed = true;
      }
    }

    if (consumed) {
      cleaned = cleaned.replace(m[0], ' ');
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

  // 4. Preserve the rate text as written — LTA already phrases things in a
  // driver-friendly way (e.g. "$2.20 for 1st hr + $1.10 for sub 1/2 hr",
  // "$1.10 per hr"). We only collapse whitespace and strip empty parens /
  // dangling punctuation left behind after removing timing qualifiers.
  let rate = cleaned.replace(/\s+/g, ' ').trim();
  rate = rate.replace(/\(\s*\)/g, '').replace(/^[,/:;\s]+/, '').replace(/[,/:;\s]+$/, '').trim();

  return {
    // null here (rather than "All day") lets parseLtaRateString tell the
    // difference between "no timing extracted" (so inherit from neighbours)
    // and "explicitly all-day".
    time: time || null,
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
  const colonMatch = seg.match(/^(.+?)\s*:(?!\d{2})-?\s*(\S.+)$/);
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

  // Strip "daily" globally so it doesn't leak into the rate cell. Then
  // remove any leading `:` / whitespace left behind (e.g. "Daily: $1.30"
  // would otherwise become ": $1.30" after the strip).
  let prepared = globalIsDaily ? rawStr.replace(/\bdaily\b/gi, ' ') : rawStr;
  prepared = prepared.replace(/^\s*:-?\s*/, '').trim();

  // Two-phase split:
  //   - `;` is always a safe top-level separator.
  //   - Period-then-whitespace-then-time (e.g. "15mins. 10am-5pm") also splits,
  //     because LTA sometimes chains multiple time windows within one field
  //     separated by a sentence-style period. Safe because we only split when
  //     a time literal follows.
  //   - Comma-splitting happens inside expandLtaSegment, which knows not to
  //     split commas that belong to a colon-prefix's day list.
  const topSegments = prepared
    .split(/;|\.\s+(?=\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const subSegments = topSegments.flatMap(expandLtaSegment);

  // Classify each segment AND inherit timing context from the previous
  // segment when the current one doesn't state its own. The user's rule —
  // "data after , or ; are a new period rate or an additional rate for rate
  // changes to subsequent parking" — means a continuation segment without
  // its own timing belongs to the most recently stated context. For example
  // "7am-5pm: $2 for 1st hr; $1 for sub. 1/2 hr" should render as ONE row
  // (time=7am-5pm) with two rate lines, not two rows.
  // Track time and periodOverride independently so a segment with its own
  // time window but no day-type (e.g. "2am-7am: $1.10" following
  // "Mon-Thu: 5pm-2am: $2.20") still inherits the Mon-Thu day-type.
  const context = { time: null, periodOverride: null };
  const classified = [];
  subSegments.forEach((seg) => {
    const entry = classifyLtaRatePart(seg);
    if (!entry.rate || entry.rate.trim() === '') return;

    if (entry.time !== null) {
      context.time = entry.time;
    } else {
      entry.time = context.time;
    }

    if (entry.periodOverride !== null) {
      context.periodOverride = entry.periodOverride;
    } else {
      entry.periodOverride = context.periodOverride;
    }

    // Default to "All day" for display only at the very end — the null
    // value above was only a carrier for the inheritance check.
    if (!entry.time) entry.time = 'All day';
    classified.push(entry);
  });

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

// --- Period <-> day-set conversion ------------------------------------
// Converts our internal period labels into concrete day sets so we can union
// them when merging duplicate rate rows (e.g. a "Mon - Thu" row + a
// "Fri - Sun/PH" row with identical time+rate should collapse into
// "All days").

const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'PH'];

function periodToDaySet(period) {
  if (!period) return null;
  const p = String(period).trim();
  if (/^all\s*days?$/i.test(p) || /^daily$/i.test(p) || /^everyday$/i.test(p)) {
    return new Set(DAY_ORDER);
  }
  if (/^weekdays?$/i.test(p)) return new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  if (/^mon\s*-\s*thu$/i.test(p)) return new Set(['Mon', 'Tue', 'Wed', 'Thu']);
  if (/^mon\s*-\s*sat$/i.test(p)) return new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  if (/^fri\s*-\s*sun\s*\/?\s*ph$/i.test(p)) return new Set(['Fri', 'Sat', 'Sun', 'PH']);
  if (/^weekends?(?:\s*&\s*ph)?$/i.test(p)) return new Set(['Sat', 'Sun', 'PH']);
  if (/^saturday$/i.test(p)) return new Set(['Sat']);
  if (/^sun\s*\/\s*ph$/i.test(p)) return new Set(['Sun', 'PH']);
  if (/^ph$/i.test(p)) return new Set(['PH']);
  return null; // unknown label — caller should leave the row alone
}

function daySetToLabel(days) {
  if (!days || days.size === 0) return null;
  if (DAY_ORDER.every((d) => days.has(d))) return 'All days';

  const hasMonThu = days.has('Mon') && days.has('Tue') && days.has('Wed') && days.has('Thu');
  const hasFri = days.has('Fri');
  const hasSat = days.has('Sat');
  const hasSun = days.has('Sun');
  const hasPh = days.has('PH');

  if (hasMonThu && hasFri && !hasSat && !hasSun && !hasPh) return 'Weekdays';
  if (hasMonThu && !hasFri && !hasSat && !hasSun && !hasPh) return 'Mon - Thu';
  if (hasMonThu && hasFri && hasSat && !hasSun && !hasPh) return 'Mon - Sat';
  if (hasFri && hasSat && hasSun && hasPh && !days.has('Mon')) return 'Fri - Sun/PH';
  if (hasSat && hasSun && hasPh && !days.has('Mon') && !hasFri) return 'Weekends';
  if (hasSat && !hasSun && !hasPh && days.size === 1) return 'Saturday';
  if (hasSun && hasPh && !hasSat && days.size === 2) return 'Sun / PH';
  if (hasPh && days.size === 1) return 'PH';

  return DAY_ORDER.filter((d) => days.has(d)).join(', ');
}

// Merge rows that share the exact same (time, rate) but were produced under
// different period labels (e.g. Mon-Thu and Fri-Sun/PH both say
// "2am-7am: $1.10 per ½ hr"). Unions their day sets and emits a single row
// with the combined label — most often "All days".
function mergeDuplicateRateRows(rows) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = `${row.time}||${row.rate}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });

  const merged = [];
  groups.forEach((rowGroup) => {
    if (rowGroup.length === 1) {
      merged.push(rowGroup[0]);
      return;
    }

    const union = new Set();
    let unknownFound = false;
    rowGroup.forEach((row) => {
      const ds = periodToDaySet(row.period);
      if (!ds) {
        unknownFound = true;
        return;
      }
      ds.forEach((d) => union.add(d));
    });

    if (unknownFound) {
      rowGroup.forEach((r) => merged.push(r));
      return;
    }

    const label = daySetToLabel(union) || rowGroup[0].period;
    merged.push({ period: label, time: rowGroup[0].time, rate: rowGroup[0].rate });
  });

  return merged;
}

// Treat "-" / "—" / empty strings as "no rate recorded" so they don't
// render as a row with a literal dash in the Rate column.
function readLtaRateField(value) {
  if (!isNonEmptyString(value)) return null;
  const trimmed = value.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '—') return null;
  return trimmed;
}

// LTA's CSV often uses cross-references ("Same as wkdays", "Same as Saturday",
// "Same as Sunday") instead of repeating the rate text. Resolve those in
// advance so downstream parsing sees the actual rate string.
function resolveSameAsReferences(rec) {
  let r1 = readLtaRateField(rec?.weekdays_rate_1);
  let r2 = readLtaRateField(rec?.weekdays_rate_2);
  let sat = readLtaRateField(rec?.saturday_rate);
  let sun = readLtaRateField(rec?.sunday_publicholiday_rate);

  const weekdayCombined = [r1, r2].filter(Boolean).join('; ') || null;

  const isRef = (value, needle) => {
    if (!value) return false;
    return new RegExp(`^same\\s+as\\s+${needle}\\b`, 'i').test(value.trim());
  };

  if (isRef(sat, '(?:wk|week)days?')) sat = weekdayCombined;
  else if (isRef(sat, 'sun(?:day)?|ph')) sat = sun;

  if (isRef(sun, '(?:wk|week)days?')) sun = weekdayCombined;
  else if (isRef(sun, 'sat(?:urday)?')) sun = sat;

  return { r1, r2, sat, sun };
}

// Cross-field timing inference for weekday tiers. When one tier carries an
// explicit "Before Xpm" / "After Xpm" / "Bef Xpm" / "Aft Xpm" qualifier and
// the sibling tier has no timing at all, the sibling inherits the
// complementary label — no guesses about opening hours, just the literal
// inverse of what the other tier explicitly says.
function inferComplementaryTime(entriesNoTime, entriesWithTime) {
  if (entriesNoTime.length !== 1 || entriesWithTime.length !== 1) return;
  const target = entriesNoTime[0];
  const source = entriesWithTime[0];
  if (target.time !== 'All day') return;
  if (!source.time) return;

  const beforeMatch = source.time.match(/^Before\s+(.+)$/i);
  if (beforeMatch) {
    target.time = `After ${beforeMatch[1]}`;
    return;
  }
  const afterMatch = source.time.match(/^After\s+(.+)$/i);
  if (afterMatch) {
    target.time = `Before ${afterMatch[1]}`;
  }
}

function normalizeLtaRates(records) {
  if (!Array.isArray(records) || records.length === 0) return [];

  const carRecords = records.filter((r) => {
    const cat = String(r?.category || '').toLowerCase();
    return cat === '' || cat === 'c' || cat === 'car' || cat.includes('car');
  });
  const source = carRecords.length > 0 ? carRecords : records;

  const rows = [];

  source.forEach((rec) => {
    // Empty dashes ("-") become null; "Same as wkdays / Saturday / Sunday"
    // references are resolved against the other fields of this same record.
    const { r1, r2, sat, sun } = resolveSameAsReferences(rec);

    // Parse each field once so we can inspect entries across tiers before
    // grouping. The two weekday fields can cross-pollinate timing labels —
    // e.g. r2 says "After 6pm", r1 has no timing, so r1 becomes "Before 6pm".
    const r1Entries = r1 ? parseLtaRateString(r1) : [];
    const r2Entries = r2 ? parseLtaRateString(r2) : [];
    const satEntries = sat ? parseLtaRateString(sat) : [];
    const sunEntries = sun ? parseLtaRateString(sun) : [];

    inferComplementaryTime(r1Entries, r2Entries);
    inferComplementaryTime(r2Entries, r1Entries);

    // Every field is treated as a free-form rate string under a default
    // day-type context. r1 and r2 are BOTH weekday-context — no "tier"
    // labelling — because each string typically carries its own embedded
    // timing (colon-prefix or parens), so the actual period is whatever the
    // rate string says, not the field it came from.
    const fields = [
      ['Weekdays', r1Entries],
      ['Weekdays', r2Entries],
      ['Saturday', satEntries],
      ['Sun / PH', sunEntries],
    ];

    // Rows with an explicit periodOverride (from a colon-prefix or recognized
    // parenthetical) stand on their own — deduped across identical entries
    // arriving from multiple fields.
    const overrideByKey = new Map();
    // Rows without a periodOverride fall back to the field's default dayType
    // and collapse across fields by matching (time, rate).
    const dayByKey = new Map();

    fields.forEach(([dayType, entries]) => {
      entries.forEach((entry) => {
        if (entry.periodOverride) {
          const key = `${entry.periodOverride}||${entry.time}||${entry.rate}`;
          if (!overrideByKey.has(key)) {
            overrideByKey.set(key, {
              period: entry.periodOverride,
              time: entry.time,
              rate: entry.rate,
            });
          }
        } else {
          const key = `${entry.time}||${entry.rate}`;
          if (!dayByKey.has(key)) {
            dayByKey.set(key, { time: entry.time, rate: entry.rate, dayTypes: [] });
          }
          const bucket = dayByKey.get(key);
          if (!bucket.dayTypes.includes(dayType)) {
            bucket.dayTypes.push(dayType);
          }
        }
      });
    });

    overrideByKey.forEach(({ period, time, rate }) => {
      rows.push({ period, time, rate });
    });
    dayByKey.forEach(({ time, rate, dayTypes }) => {
      rows.push({ period: combinePeriodLabel(dayTypes), time, rate });
    });
  });

  // Finally, collapse duplicate (time, rate) rows across day-types so that
  // e.g. r2's "Mon-Thu: 2am-7am $1.10" and sat's "Fri-Sun/PH: 2am-7am $1.10"
  // merge into a single "All days" row.
  return mergeDuplicateRateRows(rows);
}

// Admin-created carparks store their rates as structured rows already — no
// string parsing needed. Just map them straight into the table row shape.
function normalizeCustomRates(rateRows) {
  if (!Array.isArray(rateRows) || rateRows.length === 0) return [];
  return rateRows
    .filter((r) => r && (r.period || r.time || r.rate))
    .sort((a, b) => (Number(a?.orderIndex) || 0) - (Number(b?.orderIndex) || 0))
    .map((r) => ({
      period: String(r.period || '').trim() || 'All days',
      time: String(r.time || '').trim() || 'All day',
      rate: String(r.rate || '').trim(),
    }));
}

function normalizeRates(item, rates) {
  // Admin-authored override rate rows win across all sources. The server
  // packages them under `customRateRows` for HDB/URA/LTA carparks when
  // `adminRateRowOverrides` is set, so drivers see the admin's edits instead
  // of the source-published rates.
  const overrideRows = Array.isArray(rates?.customRateRows) ? rates.customRateRows : [];
  if (overrideRows.length > 0) {
    return normalizeCustomRates(overrideRows);
  }

  const source = String(item?.source || '').toUpperCase();
  if (source === 'HDB') return normalizeHdbRates(item);
  if (source === 'URA') return normalizeUraRates(rates?.uraRawRates);
  if (source === 'LTA') return normalizeLtaRates(rates?.ltaRawRates);
  if (source === 'CUSTOM') return normalizeCustomRates(rates?.customRateRows);
  return [];
}

export {
  isNonEmptyString,
  normalizeHdbRates,
  normalizeUraRates,
  normalizeLtaRates,
  normalizeCustomRates,
  normalizeRates,
};
