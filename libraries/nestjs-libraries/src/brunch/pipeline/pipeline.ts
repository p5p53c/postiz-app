import sharp from 'sharp';
import { BRUNCH_VERSIONS } from '@gitroom/nestjs-libraries/brunch/versions';
import { BrunchStyle } from '@gitroom/nestjs-libraries/brunch/style/brunch-v1';
import { StageAdapter } from '@gitroom/nestjs-libraries/brunch/pipeline/adapters';

export interface QcCheck {
  id: string;
  pass: boolean;
  detail: string;
}

export interface QcReport {
  pass: boolean;
  fidelity: 'passthrough' | 'generated';
  fidelityVeto: boolean;
  humanReview: 'pending';
  checks: QcCheck[];
}

export interface RenderedAsset {
  kind: 'feed' | 'carousel' | 'story' | 'alternate';
  buffer: Buffer;
  width: number;
  height: number;
  slogan: string;
  qc: QcReport;
}

export interface PipelineOutput {
  version: string;
  cutout: string;
  scene: string;
  scenePrompt: string;
  fidelity: 'passthrough' | 'generated';
  assets: RenderedAsset[];
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clip(value: string, max: number) {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) {
    return clean;
  }
  return `${clean.slice(0, max - 1).trim()}…`;
}

async function grade(buffer: Buffer, style: BrunchStyle) {
  return sharp(buffer)
    .rotate()
    .flatten({ background: style.background })
    .modulate({
      saturation: style.saturation,
      brightness: style.brightness,
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}

function feedSvg(
  style: BrunchStyle,
  restaurant: string,
  slogan: string,
  priceLabel?: string
) {
  const width = style.feed.width;
  const height = style.feed.height - style.feed.width;
  const price = priceLabel
    ? `<rect x="${width - 220}" y="36" width="160" height="64" rx="8" fill="${style.accent}"/><text x="${
        width - 140
      }" y="78" text-anchor="middle" font-family="Georgia, serif" font-size="28" fill="${style.paper}">${escapeXml(
        clip(priceLabel, 8)
      )}</text>`
    : '';
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="${style.background}"/>
  <text x="72" y="100" font-family="Georgia, serif" font-size="32" fill="${style.ink}">${escapeXml(
    clip(restaurant, 32)
  )}</text>
  <text x="72" y="168" font-family="Georgia, serif" font-size="48" fill="${style.accent}">${escapeXml(
    clip(slogan, 42)
  )}</text>
  ${price}
</svg>`);
}

function storySvg(style: BrunchStyle, restaurant: string, slogan: string) {
  const { width, height } = style.story;
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="${height - 340}" width="${width}" height="340" fill="${style.ink}" fill-opacity="0.72"/>
  <text x="72" y="${height - 230}" font-family="Georgia, serif" font-size="32" fill="${style.paper}">${escapeXml(
    clip(restaurant, 32)
  )}</text>
  <text x="72" y="${height - 150}" font-family="Georgia, serif" font-size="46" fill="${style.background}">${escapeXml(
    clip(slogan, 42)
  )}</text>
</svg>`);
}

async function renderFeed(
  graded: Buffer,
  style: BrunchStyle,
  restaurant: string,
  slogan: string,
  priceLabel: string | undefined,
  position: 'centre' | 'north'
) {
  const photo = await sharp(graded)
    .resize(style.feed.width, style.feed.width, { fit: 'cover', position })
    .jpeg({ quality: 88 })
    .toBuffer();
  return sharp({
    create: {
      width: style.feed.width,
      height: style.feed.height,
      channels: 3,
      background: style.background,
    },
  })
    .composite([
      { input: photo, top: 0, left: 0 },
      {
        input: feedSvg(style, restaurant, slogan, priceLabel),
        top: style.feed.width,
        left: 0,
      },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function renderStory(
  graded: Buffer,
  style: BrunchStyle,
  restaurant: string,
  slogan: string,
  position: 'centre' | 'north'
) {
  const photo = await sharp(graded)
    .resize(style.story.width, style.story.height, { fit: 'cover', position })
    .jpeg({ quality: 88 })
    .toBuffer();
  return sharp(photo)
    .composite([
      { input: storySvg(style, restaurant, slogan), top: 0, left: 0 },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function qc(
  buffer: Buffer,
  width: number,
  height: number,
  slogan: string,
  fidelity: 'passthrough' | 'generated',
  style: BrunchStyle
): Promise<QcReport> {
  const meta = await sharp(buffer).metadata();
  const inset = Math.round(height * style.safeZoneRatio);
  const textTop = height === style.story.height ? height - 230 : style.feed.width + 100;
  const checks: QcCheck[] = [
    {
      id: 'dimensions',
      pass: meta.width === width && meta.height === height,
      detail: `${meta.width || 0}x${meta.height || 0}`,
    },
    {
      id: 'filesize',
      pass: buffer.length > 8000,
      detail: `${buffer.length} bytes`,
    },
    {
      id: 'type',
      pass: meta.format === 'jpeg',
      detail: meta.format || 'unknown',
    },
    {
      id: 'slogan',
      pass: slogan.length > 0 && slogan.length <= 42,
      detail: slogan,
    },
    {
      id: 'safe-zone',
      pass: textTop >= inset && 72 >= Math.round(width * style.safeZoneRatio),
      detail: `text top ${textTop}, inset ${inset}`,
    },
    {
      id: 'fidelity',
      pass: fidelity === 'passthrough',
      detail:
        fidelity === 'passthrough'
          ? 'Scene stage did not redraw the dish.'
          : 'Scene stage replaced pixels. A person has to pass the dish before this can publish.',
    },
  ];
  const technical = checks
    .filter((check) => check.id !== 'fidelity')
    .every((check) => check.pass);
  return {
    pass: technical,
    fidelity,
    fidelityVeto: fidelity !== 'passthrough',
    humanReview: 'pending',
    checks,
  };
}

export async function runImagePipeline(input: {
  source: Buffer;
  restaurantName: string;
  lines: string[];
  priceLabel?: string;
  format: 'feed_story' | 'carousel_story';
  style: BrunchStyle;
  scenePrompt: string;
  cutout: StageAdapter;
  scene: StageAdapter;
}): Promise<PipelineOutput> {
  const cut = await input.cutout.run(input.source, { prompt: '' });
  const scene = await input.scene.run(cut, { prompt: input.scenePrompt });
  const fidelity: 'passthrough' | 'generated' =
    input.scene.id === 'passthrough' && input.cutout.id === 'passthrough'
      ? 'passthrough'
      : 'generated';
  const graded = await grade(scene, input.style);
  const lines = input.lines.map((line) => clip(line || input.lines[0] || 'Brunch', 42));
  const primary = lines[0] || 'Brunch';
  const restaurant = input.restaurantName || 'Brunch';

  const assets: RenderedAsset[] = [];
  const push = async (
    kind: RenderedAsset['kind'],
    buffer: Buffer,
    width: number,
    height: number,
    slogan: string
  ) => {
    assets.push({
      kind,
      buffer,
      width,
      height,
      slogan,
      qc: await qc(buffer, width, height, slogan, fidelity, input.style),
    });
  };

  const feed = await renderFeed(
    graded,
    input.style,
    restaurant,
    primary,
    input.priceLabel,
    'centre'
  );
  await push(
    'feed',
    feed,
    input.style.feed.width,
    input.style.feed.height,
    primary
  );

  if (input.format === 'carousel_story') {
    for (let index = 1; index < 4; index++) {
      const slide = await renderFeed(
        graded,
        input.style,
        restaurant,
        lines[index] || primary,
        index === 3 ? input.priceLabel : undefined,
        index % 2 === 0 ? 'north' : 'centre'
      );
      await push(
        'carousel',
        slide,
        input.style.feed.width,
        input.style.feed.height,
        lines[index] || primary
      );
    }
  }

  const storyA = await renderStory(
    graded,
    input.style,
    restaurant,
    primary,
    'centre'
  );
  await push(
    'story',
    storyA,
    input.style.story.width,
    input.style.story.height,
    primary
  );
  const storyB = await renderStory(
    graded,
    input.style,
    restaurant,
    lines[1] || primary,
    'north'
  );
  await push(
    'story',
    storyB,
    input.style.story.width,
    input.style.story.height,
    lines[1] || primary
  );

  const altA = await renderFeed(
    graded,
    input.style,
    restaurant,
    lines[2] || primary,
    undefined,
    'north'
  );
  await push(
    'alternate',
    altA,
    input.style.feed.width,
    input.style.feed.height,
    lines[2] || primary
  );
  const altB = await renderFeed(
    graded,
    input.style,
    restaurant,
    lines[3] || primary,
    input.priceLabel,
    'centre'
  );
  await push(
    'alternate',
    altB,
    input.style.feed.width,
    input.style.feed.height,
    lines[3] || primary
  );

  return {
    version: BRUNCH_VERSIONS.pipeline,
    cutout: input.cutout.id,
    scene: input.scene.id,
    scenePrompt: input.scenePrompt,
    fidelity,
    assets,
  };
}
