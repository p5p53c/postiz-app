export interface BrunchStyle {
  version: string;
  templateVersion: string;
  background: string;
  accent: string;
  ink: string;
  paper: string;
  saturation: number;
  brightness: number;
  safeZoneRatio: number;
  feed: { width: number; height: number };
  story: { width: number; height: number };
}

export const brunchStyleV1: BrunchStyle = {
  version: 'brunch-v1',
  templateVersion: 'layout-v1',
  background: '#F6F1E7',
  accent: '#C46B3A',
  ink: '#2C2416',
  paper: '#FFFDF8',
  saturation: 1.04,
  brightness: 1.02,
  safeZoneRatio: 0.06,
  feed: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

export function styleFromBrand(
  brand?: { background?: string; accent?: string; ink?: string } | null
): BrunchStyle {
  if (!brand) {
    return brunchStyleV1;
  }
  return {
    ...brunchStyleV1,
    background: brand.background || brunchStyleV1.background,
    accent: brand.accent || brunchStyleV1.accent,
    ink: brand.ink || brunchStyleV1.ink,
  };
}

// Words are never drawn by the image model. This prompt is what a scene
// adapter receives; the layout template paints the type afterwards.
export function scenePromptV1(theme: string, accent: string) {
  return [
    `Place the photographed dish in a ${theme} brunch setting.`,
    'Do not redraw, replace, or retouch the food itself. Keep the subject at a low redraw strength.',
    `Use brand accent ${accent}. Do not paint any words; the layout template adds typography.`,
  ].join(' ');
}
