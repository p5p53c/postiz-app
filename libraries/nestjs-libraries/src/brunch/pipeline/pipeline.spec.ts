import sharp from 'sharp';
import { passthroughStage } from '@gitroom/nestjs-libraries/brunch/pipeline/adapters';
import { runImagePipeline } from '@gitroom/nestjs-libraries/brunch/pipeline/pipeline';
import { brunchStyleV1 } from '@gitroom/nestjs-libraries/brunch/style/brunch-v1';

async function sourcePhoto() {
  const raw = Buffer.alloc(900 * 700 * 3);
  for (let i = 0; i < raw.length; i++) {
    raw[i] = (i * 17) % 255;
  }
  return sharp(raw, { raw: { width: 900, height: 700, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe('brunch image pipeline', () => {
  it('lays a real photo into feed and story sizes without redrawing it', async () => {
    const output = await runImagePipeline({
      source: await sourcePhoto(),
      restaurantName: 'Corner Table',
      lines: [
        'One last long-weekend brunch',
        'Eggs benedict',
        'Come hungry',
        'Book a table',
      ],
      priceLabel: '$24',
      format: 'carousel_story',
      style: brunchStyleV1,
      scenePrompt: 'keep the dish',
      cutout: passthroughStage,
      scene: passthroughStage,
    });

    expect(output.version).toBe('pipeline-v1');
    expect(output.fidelity).toBe('passthrough');
    expect(output.cutout).toBe('passthrough');
    expect(output.scene).toBe('passthrough');

    const feed = output.assets.filter((asset) => asset.kind === 'feed');
    const slides = output.assets.filter((asset) => asset.kind === 'carousel');
    const stories = output.assets.filter((asset) => asset.kind === 'story');
    const alternates = output.assets.filter((asset) => asset.kind === 'alternate');
    expect(feed).toHaveLength(1);
    expect(slides).toHaveLength(3);
    expect(stories).toHaveLength(2);
    expect(alternates).toHaveLength(2);

    expect(feed[0].width).toBe(1080);
    expect(feed[0].height).toBe(1350);
    expect(stories[0].width).toBe(1080);
    expect(stories[0].height).toBe(1920);
    expect(feed[0].qc.pass).toBe(true);
    expect(feed[0].qc.fidelityVeto).toBe(false);
    expect(feed[0].qc.humanReview).toBe('pending');
    expect(stories[0].qc.pass).toBe(true);
    expect(feed[0].slogan).toBe('One last long-weekend brunch');
  });
});
