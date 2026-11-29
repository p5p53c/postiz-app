import {
  applyDecision,
  campaignSchedule,
  canTransition,
  isUnconfirmed,
} from '@gitroom/nestjs-libraries/brunch/campaign/campaign.state';

describe('brunch campaign state', () => {
  it('places publish seven days before a 9:00 local holiday', () => {
    const schedule = campaignSchedule('2026-09-07', -240);
    expect(schedule.occursOn.toISOString()).toBe('2026-09-07T13:00:00.000Z');
    expect(schedule.firstReminderAt.toISOString()).toBe(
      '2026-08-17T13:00:00.000Z'
    );
    expect(schedule.secondReminderAt.toISOString()).toBe(
      '2026-08-24T13:00:00.000Z'
    );
    expect(schedule.confirmDeadlineAt.toISOString()).toBe(
      '2026-08-29T13:00:00.000Z'
    );
    expect(schedule.queueAt.toISOString()).toBe('2026-08-30T13:00:00.000Z');
    expect(schedule.publishAt.toISOString()).toBe('2026-08-31T13:00:00.000Z');
    expect(schedule.reportAt.toISOString()).toBe('2026-09-07T13:00:00.000Z');
  });

  it('refuses to schedule a campaign the customer has not finished', () => {
    expect(canTransition('sent', 'scheduled')).toBe(false);
    expect(canTransition('in_review', 'published')).toBe(false);
    expect(canTransition('materials_ready', 'scheduled')).toBe(false);
    expect(canTransition('final_confirmed', 'scheduled')).toBe(true);
    expect(canTransition('scheduled', 'published')).toBe(true);
    expect(isUnconfirmed('materials_ready')).toBe(true);
    expect(isUnconfirmed('approved')).toBe(true);
    expect(isUnconfirmed('final_confirmed')).toBe(false);
    expect(isUnconfirmed('scheduled')).toBe(false);
    expect(isUnconfirmed('skipped')).toBe(false);
  });

  it('approves a proposal, counts revision rounds, and stops at three', () => {
    const approved = applyDecision({
      status: 'sent',
      decision: 'approve',
      round: 0,
      maxRounds: 3,
      needsSupport: false,
    });
    expect(approved).toMatchObject({ ok: true, status: 'approved', round: 0 });

    let round = 0;
    let status = 'in_review';
    for (let i = 0; i < 3; i++) {
      const next = applyDecision({
        status,
        decision: 'changes',
        round,
        maxRounds: 3,
        needsSupport: false,
      });
      expect(next.ok).toBe(true);
      expect(next.needsSupport).toBe(false);
      round = next.round;
      status = 'in_review';
    }
    expect(round).toBe(3);
    const capped = applyDecision({
      status: 'in_review',
      decision: 'changes',
      round,
      maxRounds: 3,
      needsSupport: false,
    });
    expect(capped.needsSupport).toBe(true);
    expect(capped.status).toBe('changes_requested');
    expect(capped.round).toBe(3);

    const duringSupport = applyDecision({
      status: 'changes_requested',
      decision: 'approve',
      round: 3,
      maxRounds: 3,
      needsSupport: true,
    });
    expect(duringSupport.status).toBe('approved');
  });

  it('only final-confirms from materials_ready', () => {
    expect(
      applyDecision({
        status: 'sent',
        decision: 'final_confirm',
        round: 0,
        maxRounds: 3,
        needsSupport: false,
      }).ok
    ).toBe(false);
    expect(
      applyDecision({
        status: 'materials_ready',
        decision: 'final_confirm',
        round: 1,
        maxRounds: 3,
        needsSupport: false,
      })
    ).toMatchObject({ ok: true, status: 'final_confirmed' });
  });
});
