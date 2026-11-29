export type HolidayPolicy = 'promote' | 'greeting_only' | 'skip';
export type MaterialFormat = 'feed_story' | 'carousel_story';

export interface HolidaySource {
  key: string;
  name: string;
  date: string;
  // '*' means every province. Otherwise a list of Canada Post abbreviations.
  provinces: string[];
  layer: 'statutory' | 'food' | 'restaurant' | 'seasonal';
  relevance: number;
  commercial: number;
  policy: HolidayPolicy;
  theme: string;
  materialFormat: MaterialFormat;
  // Standalone occasions are never merged into a neighbour.
  standalone?: boolean;
  dishesHint?: string[];
  note?: string;
}

export interface OwnNode {
  date: string;
  title: string;
  theme?: string;
}

export interface CalendarWeights {
  version: string;
  relevance: number;
  commercial: number;
  // A second campaign in the same month has to clear this. The first campaign
  // of a month is kept even when it sits close to another month's campaign,
  // because the pilot calendar itself pairs Christmas with New Year.
  secondSlotMinScore: number;
  maxPerMonth: number;
  // Nearby non-standalone food days (Pancake Day + Family Day) become one send.
  mergeWithinDays: number;
}

export const calendarWeightsV1: CalendarWeights = {
  version: 'calendar-v1',
  relevance: 1,
  commercial: 1,
  secondSlotMinScore: 0.8,
  maxPerMonth: 2,
  mergeWithinDays: 10,
};

export interface PlannedCampaign {
  key: string;
  title: string;
  theme: string;
  occursOn: string;
  materialFormat: MaterialFormat;
  score: number;
  layer: HolidaySource['layer'];
  policy: 'promote';
  sourceKeys: string[];
  dishesHint: string[];
  note?: string;
}

export interface OmittedHoliday {
  key: string;
  name: string;
  date: string;
  policy: HolidayPolicy;
  reason: string;
}

export interface CampaignPlan {
  version: string;
  campaigns: PlannedCampaign[];
  omitted: OmittedHoliday[];
}

export function scoreHoliday(holiday: HolidaySource, weights: CalendarWeights) {
  const denom = weights.relevance + weights.commercial || 1;
  return (
    (holiday.relevance * weights.relevance +
      holiday.commercial * weights.commercial) /
    denom
  );
}

export function addMonthsIso(iso: string, months: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, last);
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export function daysBetween(earlier: string, later: string) {
  const [ay, am, ad] = earlier.split('-').map(Number);
  const [by, bm, bd] = later.split('-').map(Number);
  const a = Date.UTC(ay, am - 1, ad);
  const b = Date.UTC(by, bm - 1, bd);
  return Math.round((b - a) / 86400000);
}

function monthsInWindow(start: string, end: string) {
  const months: string[] = [];
  let [year, month] = start.split('-').map(Number);
  const [endYear, endMonth] = end.split('-').map(Number);
  while (year < endYear || (year === endYear && month < endMonth)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function inWindow(date: string, start: string, end: string) {
  return date >= start && date < end;
}

function matchesProvince(holiday: HolidaySource, province: string) {
  return (
    holiday.provinces.includes('*') || holiday.provinces.includes(province)
  );
}

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

function ownNodeToHoliday(node: OwnNode): HolidaySource {
  return {
    key: `own-${node.date}-${slug(node.title) || 'node'}`,
    name: node.title,
    date: node.date,
    provinces: ['*'],
    layer: 'restaurant',
    relevance: 0.86,
    commercial: 0.86,
    policy: 'promote',
    theme: node.theme || node.title,
    materialFormat: 'feed_story',
    standalone: true,
  };
}

function filler(month: string, date: string): HolidaySource {
  return {
    key: `seasonal-${month}`,
    name: 'Seasonal brunch',
    date,
    provinces: ['*'],
    layer: 'seasonal',
    relevance: 0.35,
    commercial: 0.35,
    policy: 'promote',
    theme: 'A seasonal brunch, because this month had no stronger occasion',
    materialFormat: 'feed_story',
    standalone: true,
    note: 'Placeholder so the month is not empty. Replace it with a restaurant date if you have one.',
  };
}

function fillerDate(month: string, start: string, end: string) {
  const fifteenth = `${month}-15`;
  if (inWindow(fifteenth, start, end)) {
    return fifteenth;
  }
  const first = `${month}-01`;
  if (inWindow(first, start, end)) {
    return first;
  }
  if (start.slice(0, 7) === month && inWindow(start, start, end)) {
    return start;
  }
  return null;
}

interface Scored extends HolidaySource {
  score: number;
}

function toPlanned(group: Scored[]): PlannedCampaign {
  const ranked = [...group].sort((a, b) => b.score - a.score);
  const lead = ranked[0];
  const themes = [...new Set(ranked.map((item) => item.theme))];
  const notes = group.map((item) => item.note).filter(Boolean) as string[];
  return {
    key: group
      .map((item) => item.key)
      .sort()
      .join('+'),
    title: ranked.map((item) => item.name).join(' / '),
    theme: themes.join(' / '),
    occursOn: lead.date,
    materialFormat: lead.materialFormat,
    score: lead.score,
    layer: lead.layer,
    policy: 'promote',
    sourceKeys: group.map((item) => item.key),
    dishesHint: [
      ...new Set(group.flatMap((item) => item.dishesHint || [])),
    ],
    note: notes.length ? notes.join(' ') : undefined,
  };
}

function cluster(items: Scored[], mergeWithinDays: number): PlannedCampaign[] {
  const standalone = items.filter((item) => item.standalone);
  const soft = items
    .filter((item) => !item.standalone)
    .sort((a, b) => a.date.localeCompare(b.date));
  const groups: Scored[][] = [];
  for (const item of soft) {
    const last = groups[groups.length - 1];
    if (
      last &&
      daysBetween(last[last.length - 1].date, item.date) <= mergeWithinDays &&
      daysBetween(last[last.length - 1].date, item.date) >= 0
    ) {
      last.push(item);
    } else {
      groups.push([item]);
    }
  }
  return [
    ...standalone.map((item) => toPlanned([item])),
    ...groups.map((group) => toPlanned(group)),
  ];
}

export function buildCampaignPlan(input: {
  start: string;
  months?: number;
  province: string;
  sources: HolidaySource[];
  ownNodes?: OwnNode[];
  localEvents?: OwnNode[];
  includeLocalEvents?: boolean;
  weights?: CalendarWeights;
}): CampaignPlan {
  const weights = input.weights || calendarWeightsV1;
  const months = input.months ?? 6;
  const start = input.start;
  const end = addMonthsIso(start, months);
  const province = input.province.toUpperCase();

  const extras = [
    ...(input.ownNodes || []).map(ownNodeToHoliday),
    ...(input.includeLocalEvents
      ? (input.localEvents || []).map(ownNodeToHoliday)
      : []),
  ].filter((item) => inWindow(item.date, start, end));

  const pool = [...input.sources, ...extras];
  const omitted: OmittedHoliday[] = [];
  const eligible: Scored[] = [];

  for (const holiday of pool) {
    if (!inWindow(holiday.date, start, end)) {
      continue;
    }
    if (!matchesProvince(holiday, province)) {
      omitted.push({
        key: holiday.key,
        name: holiday.name,
        date: holiday.date,
        policy: holiday.policy,
        reason: `Not on the calendar for ${province}`,
      });
      continue;
    }
    if (holiday.policy === 'skip') {
      omitted.push({
        key: holiday.key,
        name: holiday.name,
        date: holiday.date,
        policy: holiday.policy,
        reason: 'Skipped: not a promotion',
      });
      continue;
    }
    if (holiday.policy === 'greeting_only') {
      omitted.push({
        key: holiday.key,
        name: holiday.name,
        date: holiday.date,
        policy: holiday.policy,
        reason: holiday.note || 'Greeting only, not a promotion',
      });
      continue;
    }
    eligible.push({ ...holiday, score: scoreHoliday(holiday, weights) });
  }

  const clustered = cluster(eligible, weights.mergeWithinDays);
  const monthList = monthsInWindow(start, end);
  const selected: PlannedCampaign[] = [];

  for (const month of monthList) {
    const ranked = clustered
      .filter((item) => item.occursOn.slice(0, 7) === month)
      .sort(
        (a, b) => b.score - a.score || a.occursOn.localeCompare(b.occursOn)
      );
    let poolForMonth = ranked;
    if (!poolForMonth.length) {
      const date = fillerDate(month, start, end);
      if (!date) {
        continue;
      }
      const seasonal = filler(month, date);
      poolForMonth = [
        toPlanned([{ ...seasonal, score: scoreHoliday(seasonal, weights) }]),
      ];
    }
    selected.push(poolForMonth[0]);
    if (
      poolForMonth[1] &&
      poolForMonth[1].score >= weights.secondSlotMinScore &&
      weights.maxPerMonth >= 2
    ) {
      selected.push(poolForMonth[1]);
    }
  }

  const used = new Set(selected.flatMap((item) => item.sourceKeys));
  for (const holiday of eligible) {
    if (used.has(holiday.key)) {
      continue;
    }
    omitted.push({
      key: holiday.key,
      name: holiday.name,
      date: holiday.date,
      policy: holiday.policy,
      reason:
        'Held back so the month stays on its strongest brunch occasions',
    });
  }

  omitted.sort((a, b) => a.date.localeCompare(b.date));
  selected.sort((a, b) => a.occursOn.localeCompare(b.occursOn));

  return {
    version: weights.version,
    campaigns: selected,
    omitted,
  };
}
