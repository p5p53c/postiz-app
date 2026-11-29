import { builtinHolidays } from '@gitroom/nestjs-libraries/brunch/calendar/holidays.ca';
import {
  HolidaySource,
  buildCampaignPlan,
} from '@gitroom/nestjs-libraries/brunch/calendar/calendar.engine';

describe('brunch calendar engine', () => {
  it('builds the Sep 2026 to Feb 2027 Ontario plan from the pilot example', () => {
    const plan = buildCampaignPlan({
      start: '2026-09-01',
      province: 'ON',
      sources: builtinHolidays,
    });

    expect(plan.version).toBe('calendar-v1');
    expect(plan.campaigns.map((item) => item.key)).toEqual([
      'labour-day-2026',
      'thanksgiving-2026',
      'black-friday-2026',
      'christmas-2026',
      'new-year-2027',
      'valentines-2027',
      'family-day-2027+pancake-day-2027',
    ]);
    expect(plan.campaigns.map((item) => item.theme)).toEqual([
      'One last long-weekend brunch',
      'The family-table Thanksgiving brunch',
      'The shopping-weekend energy stop',
      'Holiday drinks and the Christmas brunch table',
      'The first brunch of the year',
      'A table for two',
      'Family Day brunch / Pancake Day',
    ]);
    expect(plan.campaigns[1].materialFormat).toBe('carousel_story');
    expect(plan.campaigns[0].materialFormat).toBe('feed_story');

    const counts: Record<string, number> = {};
    for (const campaign of plan.campaigns) {
      const month = campaign.occursOn.slice(0, 7);
      counts[month] = (counts[month] || 0) + 1;
    }
    expect(counts).toEqual({
      '2026-09': 1,
      '2026-10': 1,
      '2026-11': 1,
      '2026-12': 1,
      '2027-01': 1,
      '2027-02': 2,
    });

    const remembrance = plan.omitted.find(
      (item) => item.key === 'remembrance-day-2026'
    );
    expect(remembrance?.policy).toBe('greeting_only');
    expect(
      plan.campaigns.some((item) => item.key.includes('remembrance'))
    ).toBe(false);
    expect(
      plan.campaigns.some((item) => item.key.includes('truth-and-reconciliation'))
    ).toBe(false);
  });

  it('does not schedule Family Day in Quebec and still keeps Pancake Day', () => {
    const plan = buildCampaignPlan({
      start: '2027-02-01',
      months: 1,
      province: 'QC',
      sources: builtinHolidays,
    });

    expect(plan.campaigns.map((item) => item.key).sort()).toEqual([
      'pancake-day-2027',
      'valentines-2027',
    ]);
    expect(
      plan.omitted.some((item) => item.key === 'family-day-2027')
    ).toBe(true);
  });

  it('drops skip policies and never promotes them', () => {
    const sources: HolidaySource[] = [
      {
        key: 'keep',
        name: 'Keep',
        date: '2026-04-10',
        provinces: ['*'],
        layer: 'food',
        relevance: 0.9,
        commercial: 0.9,
        policy: 'promote',
        theme: 'Keep this',
        materialFormat: 'feed_story',
        standalone: true,
      },
      {
        key: 'drop',
        name: 'Drop',
        date: '2026-04-18',
        provinces: ['*'],
        layer: 'statutory',
        relevance: 0.9,
        commercial: 0.9,
        policy: 'skip',
        theme: 'Do not sell this',
        materialFormat: 'feed_story',
        standalone: true,
      },
    ];
    const plan = buildCampaignPlan({
      start: '2026-04-01',
      months: 1,
      province: 'ON',
      sources,
    });
    expect(plan.campaigns.map((item) => item.key)).toEqual(['keep']);
    expect(plan.omitted.find((item) => item.key === 'drop')?.reason).toBe(
      'Skipped: not a promotion'
    );
  });

  it('adds a restaurant node beside the month leader when it scores high enough', () => {
    const plan = buildCampaignPlan({
      start: '2026-09-01',
      months: 1,
      province: 'ON',
      sources: builtinHolidays,
      ownNodes: [
        {
          date: '2026-09-20',
          title: 'Anniversary brunch',
          theme: 'Ten years of the same corner table',
        },
      ],
    });
    expect(plan.campaigns.map((item) => item.key)).toEqual([
      'labour-day-2026',
      'own-2026-09-20-anniversary-brunch',
    ]);
  });

  it('ignores local events unless the client turns that source on', () => {
    const localEvents = [
      { date: '2026-09-18', title: 'Winterlicious-style popup' },
    ];
    const off = buildCampaignPlan({
      start: '2026-09-01',
      months: 1,
      province: 'ON',
      sources: builtinHolidays,
      localEvents,
      includeLocalEvents: false,
    });
    const on = buildCampaignPlan({
      start: '2026-09-01',
      months: 1,
      province: 'ON',
      sources: builtinHolidays,
      localEvents,
      includeLocalEvents: true,
    });
    expect(off.campaigns).toHaveLength(1);
    expect(on.campaigns.map((item) => item.title)).toContain(
      'Winterlicious-style popup'
    );
  });
});
