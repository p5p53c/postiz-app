import { readFile } from 'fs/promises';
import { join } from 'path';
import { isSafePublicHttpsUrl } from '@gitroom/nestjs-libraries/dtos/webhooks/webhook.url.validator';
import { ssrfSafeDispatcher } from '@gitroom/nestjs-libraries/dtos/webhooks/ssrf.safe.dispatcher';

export async function readImageBytes(path: string) {
  if (path.startsWith('data:')) {
    const encoded = path.split(',')[1] || '';
    return Buffer.from(encoded, 'base64');
  }

  const marker = '/uploads/';
  const index = path.indexOf(marker);
  if (index >= 0 && process.env.UPLOAD_DIRECTORY) {
    const relative = path.slice(index + marker.length);
    return readFile(join(process.env.UPLOAD_DIRECTORY, relative));
  }

  if (path.startsWith('/') && !path.startsWith('//')) {
    return readFile(path);
  }

  if (path.startsWith('https://')) {
    if (!(await isSafePublicHttpsUrl(path))) {
      throw new Error('The dish photo URL is not a public https address');
    }
    const response = await fetch(path, {
      // @ts-ignore undici dispatcher
      dispatcher: ssrfSafeDispatcher,
    });
    if (!response.ok) {
      throw new Error('The dish photo could not be read');
    }
    return Buffer.from(await response.arrayBuffer());
  }

  throw new Error(
    'The dish photo is not in the media library. Upload it there first, then attach that file.'
  );
}
