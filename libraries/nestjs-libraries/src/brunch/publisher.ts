import { BadRequestException, Injectable } from '@nestjs/common';
import { CreationMethod } from '@prisma/client';
import { CreatePostDto } from '@gitroom/nestjs-libraries/dtos/posts/create.post.dto';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';

const INSTAGRAM = new Set(['instagram', 'instagram-standalone']);

export interface PublishAsset {
  id: string;
  kind: string;
  path: string;
  mediaId: string | null;
}

@Injectable()
export class BrunchPublisher {
  constructor(private _posts: PostsService) {}

  // Schedules through Postiz posts, which already publish to Instagram with
  // the Graph API. This adapter does not call Graph itself.
  async schedule(input: {
    organizationId: string;
    integration: { id: string; providerIdentifier: string };
    caption: string;
    assets: PublishAsset[];
    publishAt: Date;
    madeWithAi: boolean;
  }) {
    if (!INSTAGRAM.has(input.integration.providerIdentifier)) {
      throw new BadRequestException(
        'The linked channel is not an Instagram account. Connect Instagram (Facebook Business) or Instagram Standalone first.'
      );
    }
    const feed = input.assets.filter(
      (asset) => asset.kind === 'feed' || asset.kind === 'carousel'
    );
    const stories = input.assets.filter((asset) => asset.kind === 'story');
    if (!feed.length) {
      throw new BadRequestException(
        'There is no feed picture to schedule. Run the picture pipeline first.'
      );
    }

    const when =
      input.publishAt.getTime() < Date.now() + 60 * 1000
        ? new Date(Date.now() + 5 * 60 * 1000)
        : input.publishAt;
    const settings = {
      __type: input.integration.providerIdentifier,
      made_with_ai: input.madeWithAi,
    };
    const body = {
      type: 'schedule',
      shortLink: false,
      date: when.toISOString(),
      tags: [],
      posts: [
        {
          integration: { id: input.integration.id },
          value: [
            {
              content: input.caption,
              image: feed.map((asset) => ({
                id: asset.mediaId || asset.id,
                path: asset.path,
              })),
            },
          ],
          settings: { ...settings, post_type: 'post' },
        },
        ...stories.map((asset) => ({
          integration: { id: input.integration.id },
          value: [
            {
              content: input.caption,
              image: [
                {
                  id: asset.mediaId || asset.id,
                  path: asset.path,
                },
              ],
            },
          ],
          settings: { ...settings, post_type: 'story' },
        })),
      ],
    } as CreatePostDto;

    const created = await this._posts.createPost(
      input.organizationId,
      body,
      CreationMethod.BRUNCH
    );
    return {
      scheduledFor: when,
      posts: (created || []).map((post, index) => ({
        postId: post.postId as string,
        postType: index === 0 ? 'post' : 'story',
      })),
    };
  }
}
