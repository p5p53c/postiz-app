import { BRUNCH_VERSIONS } from '@gitroom/nestjs-libraries/brunch/versions';

export interface BriefDish {
  name: string;
  photoAvailable: boolean;
}

export interface Brief {
  version: string;
  theme: string;
  concept: string;
  visualDirections: { id: string; name: string; notes: string }[];
  captions: string[];
  // Present only when the client opts into bilingual captions.
  // TODO: have a person review French before a Quebec or Ottawa pilot.
  frenchCaption?: string;
  hashtags: string[];
  publishSuggestion: string;
  cta: string;
  dishes: BriefDish[];
  missingPhotos: string[];
  revisionNotes: string[];
  selectedDirection?: string;
}

export interface BriefInput {
  restaurantName: string;
  city: string;
  province: string;
  tone: string;
  taboos: string;
  theme: string;
  title: string;
  occursOn: string;
  reservationUrl: string;
  dishes: BriefDish[];
  bilingual: boolean;
}

export const BRIEF_SYSTEM_V1 = `You write a structured Instagram campaign brief for one Canadian brunch restaurant.
Return JSON with theme, concept, visualDirections (exactly 2 objects with id, name, notes), captions (exactly 2 English strings), hashtags (exactly 10 strings), publishSuggestion, cta, and optional frenchCaption.
Do not invent dishes that are not in the list. Do not promise discounts. Keep religious and memorial occasions free of sales language and religious symbols.
Caption length under 400 characters. Hashtags are a mix of large, mid, and local tags.`;

export function renderBriefPrompt(input: BriefInput) {
  return [
    `Restaurant: ${input.restaurantName}`,
    `City: ${input.city || 'unspecified'}, ${input.province}`,
    `Tone: ${input.tone || 'warm, unhurried, specific'}`,
    `Do not mention: ${input.taboos || 'nothing listed'}`,
    `Occasion: ${input.title} on ${input.occursOn}`,
    `Theme: ${input.theme}`,
    `Dishes: ${
      input.dishes.length
        ? input.dishes
            .map(
              (dish) =>
                `${dish.name} (${dish.photoAvailable ? 'photo on file' : 'NO PHOTO'})`
            )
            .join('; ')
        : 'none listed'
    }`,
    `Reservation link: ${input.reservationUrl || 'none'}`,
    `French caption: ${input.bilingual ? 'yes' : 'no'}`,
  ].join('\n');
}

function cityTag(city: string) {
  return city.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function buildHashtags(city: string, province: string) {
  const local = cityTag(city);
  const tags = [
    '#brunch',
    '#breakfast',
    '#foodie',
    '#weekendbrunch',
    '#brunchdate',
    '#instafood',
    '#cafe',
    local ? `#${local}brunch` : `#${province.toLowerCase()}brunch`,
    local ? `#${local}food` : '#canadianbrunch',
    local ? `#${local}eats` : '#brunchcanada',
  ];
  return [...new Set(tags)].slice(0, 10);
}

export function deterministicBrief(input: BriefInput): Brief {
  const place = input.city ? `${input.city}` : input.province;
  const dishNames = input.dishes.map((dish) => dish.name).filter(Boolean);
  const dishLine = dishNames.length
    ? dishNames.slice(0, 2).join(' and ')
    : 'the dish we photographed';
  const tone = input.tone.trim() || 'warm and specific';
  const missingPhotos = input.dishes
    .filter((dish) => dish.name && !dish.photoAvailable)
    .map((dish) => dish.name);
  const cta = input.reservationUrl
    ? `Book a table: ${input.reservationUrl}`
    : 'Tell us you are coming and we will hold a table.';
  const captions = [
    `${input.theme}. ${dishLine} at ${input.restaurantName} in ${place}. ${cta}`,
    `${input.title} is ${input.occursOn}. Come hungry, stay for the second coffee. ${cta}`,
  ];
  const brief: Brief = {
    version: BRUNCH_VERSIONS.prompt,
    theme: input.theme,
    concept: `${input.theme}, shot from the real plate, with a ${tone} voice.`,
    visualDirections: [
      {
        id: 'daylight-table',
        name: 'Daylight table',
        notes:
          'Natural light, pale plate, the dish left whole. Holiday colour stays in the background, not on the food.',
      },
      {
        id: 'close-crop',
        name: 'Close crop',
        notes:
          'Tighter frame on the same photograph. Room at the bottom for the template line and the price badge.',
      },
    ],
    captions,
    hashtags: buildHashtags(input.city, input.province),
    publishSuggestion:
      '9:00 local time, seven days before the occasion. Brunch traffic is strongest in that morning window.',
    cta,
    dishes: input.dishes,
    missingPhotos,
    revisionNotes: [],
  };
  if (input.bilingual) {
    brief.frenchCaption = `${input.theme}. Réservez une table chez ${input.restaurantName}.`;
  }
  if (input.taboos.trim()) {
    brief.revisionNotes.push(`Taboos already applied: ${input.taboos.trim()}`);
  }
  return brief;
}

export function applyFeedback(
  brief: Brief,
  notes: string,
  blockKey?: string
): Brief {
  const note = notes.trim();
  const next: Brief = {
    ...brief,
    captions: [...brief.captions],
    visualDirections: brief.visualDirections.map((item) => ({ ...item })),
    dishes: brief.dishes.map((item) => ({ ...item })),
    hashtags: [...brief.hashtags],
    missingPhotos: [...brief.missingPhotos],
    revisionNotes: [...brief.revisionNotes, note].filter(Boolean),
  };
  if (!note) {
    return next;
  }
  if (blockKey === 'theme') {
    next.theme = note;
    next.concept = `${note}. The dishes stay the ones we photographed.`;
  } else if (blockKey === 'visual' || blockKey === 'direction') {
    next.visualDirections = [
      { id: 'custom', name: 'From your note', notes: note },
      next.visualDirections[1] || next.visualDirections[0],
    ];
    next.selectedDirection = 'custom';
  } else {
    next.captions[1] = note;
  }
  return next;
}

export function normalizeBrief(value: unknown, fallback: Brief): Brief | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Partial<Brief>;
  if (
    typeof raw.theme !== 'string' ||
    typeof raw.concept !== 'string' ||
    !Array.isArray(raw.captions) ||
    raw.captions.length < 2 ||
    !Array.isArray(raw.visualDirections) ||
    raw.visualDirections.length < 2 ||
    !Array.isArray(raw.hashtags) ||
    raw.hashtags.length < 10
  ) {
    return null;
  }
  return {
    ...fallback,
    version: BRUNCH_VERSIONS.prompt,
    theme: raw.theme,
    concept: raw.concept,
    visualDirections: raw.visualDirections.slice(0, 2).map((item, index) => ({
      id: item.id || `direction-${index + 1}`,
      name: item.name || `Direction ${index + 1}`,
      notes: item.notes || '',
    })),
    captions: raw.captions.slice(0, 2).map((item) => String(item)),
    frenchCaption:
      typeof raw.frenchCaption === 'string' ? raw.frenchCaption : fallback.frenchCaption,
    hashtags: raw.hashtags.slice(0, 10).map((item) => String(item)),
    publishSuggestion:
      typeof raw.publishSuggestion === 'string'
        ? raw.publishSuggestion
        : fallback.publishSuggestion,
    cta: typeof raw.cta === 'string' ? raw.cta : fallback.cta,
    dishes: fallback.dishes,
    missingPhotos: fallback.missingPhotos,
    revisionNotes: fallback.revisionNotes,
  };
}
