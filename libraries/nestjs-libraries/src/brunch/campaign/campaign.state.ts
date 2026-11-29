// Campaign state machine from plan section 4.
// draft → sent → in_review → changes_requested ⇄ in_review → approved →
// generating → materials_ready → final_confirmed → scheduled → published → reported
// Any state that is not yet final_confirmed skips at the D-9 deadline.
// Nothing in sent/in_review can jump to scheduled: unconfirmed work is never posted.

export const MAX_REVISION_ROUNDS = 3;

export const UNCONFIRMED_STATUSES = [
  'draft',
  'sent',
  'in_review',
  'changes_requested',
  'approved',
  'generating',
  'materials_ready',
] as const;

const EDGES: Record<string, string[]> = {
  draft: ['sent', 'skipped'],
  sent: ['in_review', 'approved', 'changes_requested', 'skipped'],
  in_review: ['changes_requested', 'approved', 'skipped'],
  changes_requested: ['in_review', 'approved', 'generating', 'skipped'],
  approved: ['generating', 'skipped'],
  generating: ['materials_ready', 'approved', 'skipped'],
  materials_ready: ['final_confirmed', 'changes_requested', 'skipped'],
  final_confirmed: ['scheduled'],
  scheduled: ['published'],
  published: ['reported'],
  reported: [],
  skipped: [],
};

export function isUnconfirmed(status: string) {
  return (UNCONFIRMED_STATUSES as readonly string[]).includes(status);
}

export function canTransition(from: string, to: string) {
  return (EDGES[from] || []).includes(to);
}

export function localBreakfastUtc(
  date: string,
  offsetMinutes: number,
  hour = 9
) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(
    Date.UTC(year, month - 1, day, hour, 0) - offsetMinutes * 60 * 1000
  );
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 86400000);
}

// D-21 first email, D-14 second email, D-9 hard stop, D-8 queue, D-7 publish, D-0 report.
export function campaignSchedule(occursOn: string, offsetMinutes: number) {
  const at = localBreakfastUtc(occursOn, offsetMinutes, 9);
  return {
    occursOn: at,
    firstReminderAt: addDays(at, -21),
    secondReminderAt: addDays(at, -14),
    confirmDeadlineAt: addDays(at, -9),
    queueAt: addDays(at, -8),
    publishAt: addDays(at, -7),
    reportAt: at,
  };
}

export interface DecisionResult {
  ok: boolean;
  status: string;
  round: number;
  needsSupport: boolean;
  message?: string;
}

export function applyDecision(input: {
  status: string;
  decision: 'approve' | 'changes' | 'final_confirm';
  round: number;
  maxRounds: number;
  needsSupport: boolean;
}): DecisionResult {
  const { status, decision, round, maxRounds } = input;
  let needsSupport = input.needsSupport;

  if (decision === 'final_confirm') {
    if (status !== 'materials_ready') {
      return {
        ok: false,
        status,
        round,
        needsSupport,
        message: 'Materials are not ready for a final confirmation.',
      };
    }
    if (!canTransition(status, 'final_confirmed')) {
      return {
        ok: false,
        status,
        round,
        needsSupport,
        message: 'Final confirmation is not available from this state.',
      };
    }
    return { ok: true, status: 'final_confirmed', round, needsSupport: false };
  }

  if (decision === 'approve') {
    if (!['sent', 'in_review', 'changes_requested'].includes(status)) {
      return {
        ok: false,
        status,
        round,
        needsSupport,
        message: 'This campaign is not waiting for a proposal approval.',
      };
    }
    return { ok: true, status: 'approved', round, needsSupport: false };
  }

  if (
    !['sent', 'in_review', 'changes_requested', 'materials_ready'].includes(
      status
    )
  ) {
    return {
      ok: false,
      status,
      round,
      needsSupport,
      message: 'Changes cannot be requested in this state.',
    };
  }

  if (needsSupport) {
    return {
      ok: false,
      status,
      round,
      needsSupport: true,
      message:
        'The revision cap was reached. Email support has this round; nothing is published without a confirmation.',
    };
  }

  const nextRound = round + 1;
  if (nextRound > maxRounds) {
    needsSupport = true;
    return {
      ok: true,
      status: 'changes_requested',
      round,
      needsSupport,
      message:
        'Three revision rounds are the limit. Email support will follow up. Unconfirmed work is not published.',
    };
  }

  if (!canTransition(status, 'changes_requested')) {
    return {
      ok: false,
      status,
      round,
      needsSupport,
      message: 'Changes cannot be requested in this state.',
    };
  }

  return {
    ok: true,
    status: 'changes_requested',
    round: nextRound,
    needsSupport: false,
  };
}
