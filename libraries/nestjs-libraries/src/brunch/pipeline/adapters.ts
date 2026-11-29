export interface StageContext {
  prompt: string;
}

export interface StageAdapter {
  id: string;
  run(buffer: Buffer, ctx: StageContext): Promise<Buffer>;
}

export const passthroughStage: StageAdapter = {
  id: 'passthrough',
  async run(buffer) {
    return buffer;
  },
};

export async function removeBgCutout(buffer: Buffer) {
  const key = process.env.REMOVE_BG_API_KEY;
  if (!key) {
    throw new Error('REMOVE_BG_API_KEY is not set');
  }
  const form = new FormData();
  form.append(
    'image_file',
    new Blob([new Uint8Array(buffer)], { type: 'image/jpeg' }),
    'dish.jpg'
  );
  form.append('size', 'auto');
  const response = await fetch('https://api.remove.bg/v1.0/removebg', {
    method: 'POST',
    headers: { 'X-Api-Key': key },
    body: form,
  });
  if (!response.ok) {
    throw new Error(`remove.bg failed (${response.status})`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function httpScene(buffer: Buffer, prompt: string) {
  const endpoint = process.env.BRUNCH_SCENE_ENDPOINT;
  if (!endpoint) {
    throw new Error('BRUNCH_SCENE_ENDPOINT is not set');
  }
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (process.env.BRUNCH_SCENE_API_KEY) {
    headers.authorization = `Bearer ${process.env.BRUNCH_SCENE_API_KEY}`;
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      imageBase64: buffer.toString('base64'),
      prompt,
      fidelity: 'low-redraw-subject',
    }),
  });
  if (!response.ok) {
    throw new Error(`scene endpoint failed (${response.status})`);
  }
  const body = (await response.json()) as { imageBase64?: string };
  if (!body.imageBase64) {
    throw new Error('scene endpoint returned no image');
  }
  return Buffer.from(body.imageBase64, 'base64');
}

export function resolveCutout(): StageAdapter {
  if ((process.env.BRUNCH_CUTOUT_PROVIDER || 'passthrough') === 'removebg') {
    return { id: 'removebg', run: (buffer) => removeBgCutout(buffer) };
  }
  return passthroughStage;
}

export function resolveScene(): StageAdapter {
  if ((process.env.BRUNCH_SCENE_PROVIDER || 'passthrough') === 'http') {
    return {
      id: 'http',
      run: (buffer, ctx) => httpScene(buffer, ctx.prompt),
    };
  }
  return passthroughStage;
}
