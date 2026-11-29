import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

const clientSelect = {
  id: true,
  organizationId: true,
  name: true,
  city: true,
  province: true,
  timezoneOffsetMinutes: true,
  contactEmail: true,
  tone: true,
  taboos: true,
  signatureDishes: true,
  brandColors: true,
  reservationUrl: true,
  integrationId: true,
  bilingual: true,
  includeLocalEvents: true,
  ownNodes: true,
  localEvents: true,
  qcOwner: true,
} satisfies Prisma.BrunchClientSelect;

const campaignSelect = {
  id: true,
  organizationId: true,
  clientId: true,
  status: true,
  holidayKey: true,
  title: true,
  theme: true,
  occursOn: true,
  materialFormat: true,
  policy: true,
  brief: true,
  revisionRound: true,
  maxRevisions: true,
  needsSupport: true,
  promptVersion: true,
  styleVersion: true,
  templateVersion: true,
  pipelineVersion: true,
  calendarVersion: true,
  sceneAdapter: true,
  firstReminderAt: true,
  secondReminderAt: true,
  confirmDeadlineAt: true,
  queueAt: true,
  publishAt: true,
  reportAt: true,
  secondReminderSent: true,
  skippedReason: true,
  pipelineError: true,
  qcNote: true,
  report: true,
  chosenDirection: true,
  magicToken: true,
  postId: true,
  storyPostId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BrunchCampaignSelect;

@Injectable()
export class BrunchRepository {
  constructor(private _prisma: PrismaService) {}

  getClient(organizationId: string) {
    return this._prisma.brunchClient.findFirst({
      where: { organizationId, deletedAt: null },
      select: clientSelect,
    });
  }

  upsertClient(
    organizationId: string,
    data: Prisma.BrunchClientCreateWithoutOrganizationInput,
    existingId?: string
  ) {
    if (existingId) {
      return this._prisma.brunchClient.update({
        where: { id: existingId },
        data,
        select: clientSelect,
      });
    }
    return this._prisma.brunchClient.create({
      data: { ...data, organization: { connect: { id: organizationId } } },
      select: clientSelect,
    });
  }

  findIntegration(organizationId: string, id: string) {
    return this._prisma.integration.findFirst({
      where: { id, organizationId, deletedAt: null, disabled: false },
      select: { id: true, providerIdentifier: true },
    });
  }

  addDishPhoto(input: {
    organizationId: string;
    clientId: string;
    dishName: string;
    angle: string;
    path: string;
    mediaId?: string;
  }) {
    return this._prisma.brunchAsset.create({
      data: {
        organizationId: input.organizationId,
        clientId: input.clientId,
        kind: 'dish',
        dishName: input.dishName,
        angle: input.angle,
        path: input.path,
        mediaId: input.mediaId || null,
      },
      select: {
        id: true,
        dishName: true,
        angle: true,
        path: true,
        mediaId: true,
        kind: true,
      },
    });
  }

  listDishPhotos(clientId: string) {
    return this._prisma.brunchAsset.findMany({
      where: { clientId, kind: 'dish' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        dishName: true,
        angle: true,
        path: true,
        mediaId: true,
      },
    });
  }

  listCampaigns(organizationId: string) {
    return this._prisma.brunchCampaign.findMany({
      where: { organizationId },
      orderBy: { occursOn: 'asc' },
      select: {
        id: true,
        status: true,
        holidayKey: true,
        title: true,
        theme: true,
        occursOn: true,
        materialFormat: true,
        revisionRound: true,
        needsSupport: true,
        confirmDeadlineAt: true,
        publishAt: true,
        skippedReason: true,
        pipelineError: true,
      },
    });
  }

  getCampaign(organizationId: string, id: string) {
    return this._prisma.brunchCampaign.findFirst({
      where: { id, organizationId },
      select: {
        ...campaignSelect,
        approvals: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            round: true,
            decision: true,
            blockKey: true,
            notes: true,
            createdAt: true,
          },
        },
        assets: {
          where: { kind: { not: 'dish' } },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            kind: true,
            path: true,
            width: true,
            height: true,
            qc: true,
            metadata: true,
          },
        },
        publications: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            platform: true,
            postType: true,
            status: true,
            scheduledFor: true,
            attempts: true,
            lastError: true,
            graphMediaId: true,
            postId: true,
            publishedAt: true,
          },
        },
      },
    });
  }

  getByToken(token: string) {
    return this._prisma.brunchCampaign.findFirst({
      where: { magicToken: token },
      select: {
        ...campaignSelect,
        client: { select: clientSelect },
        assets: {
          where: { kind: { not: 'dish' } },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            kind: true,
            path: true,
            width: true,
            height: true,
          },
        },
      },
    });
  }

  existingKeys(clientId: string) {
    return this._prisma.brunchCampaign.findMany({
      where: { clientId },
      select: { holidayKey: true },
    });
  }

  createCampaign(data: Prisma.BrunchCampaignCreateWithoutClientInput & { clientId: string }) {
    const { clientId, ...rest } = data;
    return this._prisma.brunchCampaign.create({
      data: { ...rest, client: { connect: { id: clientId } } },
      select: { id: true, holidayKey: true, title: true, occursOn: true },
    });
  }

  updateCampaign(
    id: string,
    data: Prisma.BrunchCampaignUpdateInput
  ) {
    return this._prisma.brunchCampaign.update({
      where: { id },
      data,
      select: campaignSelect,
    });
  }

  addApproval(input: {
    campaignId: string;
    round: number;
    decision: string;
    blockKey?: string;
    notes?: string;
  }) {
    return this._prisma.brunchApproval.create({
      data: {
        campaignId: input.campaignId,
        round: input.round,
        decision: input.decision,
        blockKey: input.blockKey || '',
        notes: input.notes || '',
      },
      select: { id: true, round: true, decision: true, createdAt: true },
    });
  }

  async replaceGeneratedAssets(
    campaignId: string,
    assets: Prisma.BrunchAssetCreateManyInput[]
  ) {
    await this._prisma.brunchAsset.deleteMany({
      where: {
        campaignId,
        kind: { in: ['feed', 'carousel', 'story', 'alternate'] },
      },
    });
    if (!assets.length) {
      return;
    }
    await this._prisma.brunchAsset.createMany({ data: assets });
  }

  generatedAssets(campaignId: string) {
    return this._prisma.brunchAsset.findMany({
      where: {
        campaignId,
        kind: { in: ['feed', 'carousel', 'story', 'alternate'] },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        kind: true,
        path: true,
        mediaId: true,
        width: true,
        height: true,
        qc: true,
      },
    });
  }

  addPublication(data: Prisma.BrunchPublicationCreateWithoutCampaignInput & { campaignId: string }) {
    const { campaignId, ...rest } = data;
    return this._prisma.brunchPublication.create({
      data: { ...rest, campaign: { connect: { id: campaignId } } },
      select: { id: true, postType: true, status: true, postId: true },
    });
  }

  updatePublication(id: string, data: Prisma.BrunchPublicationUpdateInput) {
    return this._prisma.brunchPublication.update({
      where: { id },
      data,
      select: {
        id: true,
        status: true,
        postId: true,
        postType: true,
        graphMediaId: true,
        lastError: true,
        alerted: true,
      },
    });
  }

  publications(campaignId: string) {
    return this._prisma.brunchPublication.findMany({
      where: { campaignId },
      select: {
        id: true,
        postType: true,
        status: true,
        postId: true,
        attempts: true,
        lastError: true,
        alerted: true,
        graphMediaId: true,
      },
    });
  }

  campaignVersions(id: string) {
    return this._prisma.brunchCampaign.findUnique({
      where: { id },
      select: {
        promptVersion: true,
        styleVersion: true,
        templateVersion: true,
        pipelineVersion: true,
        calendarVersion: true,
        sceneAdapter: true,
      },
    });
  }

  postSummary(id: string) {
    return this._prisma.post.findUnique({
      where: { id },
      select: {
        id: true,
        state: true,
        releaseId: true,
        releaseURL: true,
        error: true,
      },
    });
  }

  nextCampaignTheme(organizationId: string, after: Date) {
    return this._prisma.brunchCampaign.findFirst({
      where: {
        organizationId,
        occursOn: { gt: after },
        status: { not: 'skipped' },
      },
      orderBy: { occursOn: 'asc' },
      select: { theme: true, occursOn: true },
    });
  }
}
