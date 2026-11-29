export function proposalEmail(input: {
  restaurantName: string;
  theme: string;
  occursOn: string;
  concept: string;
  approvalUrl: string;
  deadline: string;
}) {
  return {
    subject: `${input.restaurantName}: ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">Three weeks out from <strong>${escapeHtml(
        input.occursOn
      )}</strong>, here is the campaign we would like to run.</p>
      <p style="margin:0 0 8px;font-size:20px;"><strong>${escapeHtml(input.theme)}</strong></p>
      <p style="margin:0 0 16px;">${escapeHtml(input.concept)}</p>
      <p style="margin:0 0 16px;"><a href="${escapeAttr(
        input.approvalUrl
      )}" style="display:inline-block;background:#C46B3A;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;">Review and confirm</a></p>
      <p style="margin:0;color:#5c5346;">Please confirm the idea and, later, the finished pictures by ${escapeHtml(
        input.deadline
      )}. If we do not have both by then, we skip this occasion. We will not post anything you have not confirmed.</p>`
    ),
  };
}

export function reminderEmail(input: {
  restaurantName: string;
  theme: string;
  approvalUrl: string;
  deadline: string;
}) {
  return {
    subject: `Still open: ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">We still need a yes on <strong>${escapeHtml(
        input.theme
      )}</strong>.</p>
      <p style="margin:0 0 16px;">The last moment to confirm is ${escapeHtml(
        input.deadline
      )}. After that this occasion is skipped and the next one starts on time.</p>
      <p style="margin:0;"><a href="${escapeAttr(
        input.approvalUrl
      )}" style="display:inline-block;background:#C46B3A;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;">Open the approval page</a></p>`
    ),
  };
}

export function revisionEmail(input: {
  restaurantName: string;
  theme: string;
  approvalUrl: string;
  round: number;
}) {
  return {
    subject: `Updated: ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">Round ${input.round} of 3 is ready for <strong>${escapeHtml(
        input.theme
      )}</strong>.</p>
      <p style="margin:0;"><a href="${escapeAttr(
        input.approvalUrl
      )}" style="display:inline-block;background:#C46B3A;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;">See the new version</a></p>`
    ),
  };
}

export function supportEmail(input: {
  restaurantName: string;
  theme: string;
  approvalUrl: string;
}) {
  return {
    subject: `${input.theme} needs a person`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">We have used the three revision rounds on <strong>${escapeHtml(
        input.theme
      )}</strong>. A person will follow up by email. There is no phone line; the thread stays on email so it can be traced.</p>
      <p style="margin:0 0 12px;">You can still approve the current version. If it is not confirmed by the deadline, we skip the occasion.</p>
      <p style="margin:0;"><a href="${escapeAttr(
        input.approvalUrl
      )}">Open the current version</a></p>`
    ),
  };
}

export function materialsEmail(input: {
  restaurantName: string;
  theme: string;
  approvalUrl: string;
  deadline: string;
}) {
  return {
    subject: `Pictures ready: ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">The pictures for <strong>${escapeHtml(
        input.theme
      )}</strong> are ready. They use your photograph, with the holiday line set in the template.</p>
      <p style="margin:0 0 16px;">Please confirm them by ${escapeHtml(
        input.deadline
      )}. Without that confirmation they stay off Instagram.</p>
      <p style="margin:0;"><a href="${escapeAttr(
        input.approvalUrl
      )}" style="display:inline-block;background:#C46B3A;color:#fff;text-decoration:none;padding:12px 18px;border-radius:6px;">Confirm the pictures</a></p>`
    ),
  };
}

export function skippedEmail(input: {
  restaurantName: string;
  theme: string;
  reason: string;
  nextTheme?: string;
}) {
  return {
    subject: `Skipped: ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">We skipped <strong>${escapeHtml(
        input.theme
      )}</strong>. ${escapeHtml(input.reason)}</p>
      <p style="margin:0;">${
        input.nextTheme
          ? `Next up: ${escapeHtml(input.nextTheme)}.`
          : 'The next occasion will start on its own schedule.'
      }</p>`
    ),
  };
}

export function publishFailedEmail(input: {
  restaurantName: string;
  theme: string;
  detail: string;
}) {
  return {
    subject: `Instagram did not accept ${input.theme}`,
    html: shell(
      input.restaurantName,
      `<p style="margin:0 0 12px;">The confirmed campaign <strong>${escapeHtml(
        input.theme
      )}</strong> did not publish.</p>
      <p style="margin:0;">${escapeHtml(input.detail)}</p>`
    ),
  };
}

function shell(restaurant: string, body: string) {
  return `<div style="background:#f6f1e7;padding:24px;font-family:Georgia,serif;color:#2c2416;">
    <div style="max-width:560px;margin:0 auto;background:#fffdf8;padding:24px;border-radius:8px;">
      <p style="margin:0 0 16px;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;">${escapeHtml(
        restaurant
      )}</p>
      ${body}
    </div>
  </div>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value: string) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}
