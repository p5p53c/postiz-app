import {
  applyFeedback,
  buildHashtags,
  deterministicBrief,
} from '@gitroom/nestjs-libraries/brunch/brief/brief';

describe('brunch brief', () => {
  const input = {
    restaurantName: 'Corner Table',
    city: 'Toronto',
    province: 'ON',
    tone: 'warm',
    taboos: 'no fake scarcity',
    theme: 'One last long-weekend brunch',
    title: 'Labour Day',
    occursOn: '2026-09-07',
    reservationUrl: 'https://example.com/book',
    dishes: [
      { name: 'eggs benedict', photoAvailable: true },
      { name: 'pumpkin pancake', photoAvailable: false },
    ],
    bilingual: false,
  };

  it('returns two captions, two directions, and ten hashtags', () => {
    const brief = deterministicBrief(input);
    expect(brief.version).toBe('brief-v1');
    expect(brief.captions).toHaveLength(2);
    expect(brief.visualDirections).toHaveLength(2);
    expect(brief.hashtags).toHaveLength(10);
    expect(brief.missingPhotos).toEqual(['pumpkin pancake']);
    expect(brief.cta).toContain('https://example.com/book');
    expect(brief.frenchCaption).toBeUndefined();
    expect(buildHashtags('Toronto', 'ON')[7]).toBe('#torontobrunch');
  });

  it('adds a French line only when bilingual is on, and folds a caption note', () => {
    const brief = deterministicBrief({ ...input, bilingual: true });
    expect(brief.frenchCaption).toContain('Corner Table');
    const revised = applyFeedback(brief, 'Mention the patio.', 'caption');
    expect(revised.captions[1]).toBe('Mention the patio.');
    expect(revised.revisionNotes).toContain('Mention the patio.');
  });
});
