// Version fingerprint stored on every campaign (plan section 7).
// Changing a prompt, style, or template means bumping the version here.
// Historical campaigns keep the version they were built with.
export const BRUNCH_VERSIONS = {
  prompt: 'brief-v1',
  style: 'brunch-v1',
  template: 'layout-v1',
  pipeline: 'pipeline-v1',
  calendar: 'calendar-v1',
  report: 'report-v1',
} as const;
