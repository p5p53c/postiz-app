import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { BrunchRepository } from '@gitroom/nestjs-libraries/database/prisma/brunch/brunch.repository';
import { EmailService } from '@gitroom/nestjs-libraries/services/email.service';
import { MediaService } from '@gitroom/nestjs-libraries/database/prisma/media/media.service';
import { UploadFactory } from '@gitroom/nestjs-libraries/upload/upload.factory';
import {
  CreateBrunchAssetDto,
  GenerateBrunchPlanDto,
  UpsertBrunchClientDto,
} from '@gitroom/nestjs-libraries/dtos/brunch/brunch.dto';
import { builtinHolidays } from '@gitroom/nestjs-libraries/brunch/calendar/holidays.ca';
import {
  OwnNode,
  PlannedCampaign,
  buildCampaignPlan,
} from '@gitroom/nestjs-libraries/brunch/calendar/calendar.engine';
import { campaignsToIcs } from '@gitroom/nestjs-libraries/brunch/calendar/ics';
import {
  applyDecision,
  campaignSchedule,
  canTransition,
  isUnconfirmed,
} from '@gitroom/nestjs-libraries/brunch/campaign/campaign.state';
import {
  Brief,
  BriefInput,
  deterministicBrief,
  normalizeBrief,
} from '@gitroom/nestjs-libraries/brunch/brief/brief';
import {
  reviseLocally,
  selectBriefAdapter,
} from '@gitroom/nestjs-libraries/brunch/brief/brief.adapter';
import {
  materialsEmail,
  proposalEmail,
  publishFailedEmail,
  reminderEmail,
  revisionEmail,
  skippedEmail,
  supportEmail,
} from '@gitroom/nestjs-libraries/brunch/emails';
import { readImageBytes } from '@gitroom/nestjs-libraries/brunch/images';
import { pendingMetrics } from '@gitroom/nestjs-libraries/brunch/metrics';
import {
  resolveCutout,
  resolveScene,
} from '@gitroom/nestjs-libraries/brunch/pipeline/adapters';
import { runImagePipeline } from '@gitroom/nestjs-libraries/brunch/pipeline/pipeline';
import { BrunchPublisher } from '@gitroom/nestjs-libraries/brunch/publisher';
import { scenePromptV1, styleFromBrand } from '@gitroom/nestjs-libraries/brunch/style/brunch-v1';
import { BRUNCH_VERSIONS } from '@gitroom/nestjs-libraries/brunch/versions';

const DEFAULT_BRAND = {
  ink: '#2C2416',
  accent: '#C46B3A',
  background: '#F6F1E7',
};

@Injectable()
export class BrunchService {
  private _logger = new Logger(BrunchService.name);

  constructor(
    private _repo: BrunchRepository,
    private _email: EmailService,
    private _media: MediaService,
    private _publisher: BrunchPublisher
  ) {}

  getClient(organizationId: string) {
    return this._repo.getClient(organizationId);
  }

  async saveClient(organizationId: string, dto: UpsertBrunchClientDto) {
    const existing = await this._repo.getClient(organizationId);
    const integrationId = dto.integrationId?.trim() || null;
    if (integrationId) {
      const integration = await this._repo.findIntegration(
        organizationId,
        integrationId
      );
      if (!integration) {
        throw new BadRequestException(
          'That channel is not connected to this workspace.'
        );
      }
    }
    return this._repo.upsertClient(
      organizationId,
      {
        name: dto.name.trim(),
        contactEmail: dto.contactEmail.trim(),
        city: dto.city?.trim() || '',
        province: (dto.province || existing?.province || 'ON').toUpperCase(),
        timezoneOffsetMinutes:
          dto.timezoneOffsetMinutes ??
          existing?.timezoneOffsetMinutes ??
          -300,
        tone: dto.tone?.trim() || '',
        taboos: dto.taboos?.trim() || '',
        signatureDishes: (dto.signatureDishes || [])
          .map((dish) => dish.trim())
          .filter(Boolean),
        brandColors:
          (existing?.brandColors as Prisma.InputJsonValue) || DEFAULT_BRAND,
        reservationUrl: dto.reservationUrl?.trim() || '',
        integrationId,
        bilingual: dto.bilingual ?? existing?.bilingual ?? false,
        includeLocalEvents:
          dto.includeLocalEvents ?? existing?.includeLocalEvents ?? false,
        ownNodes: (dto.ownNodes || []) as unknown as Prisma.InputJsonValue,
        localEvents: (dto.localEvents ||
          []) as unknown as Prisma.InputJsonValue,
        qcOwner: dto.qcOwner?.trim() || '',
      },
      existing?.id
    );
  }

  async addDishPhoto(organizationId: string, dto: CreateBrunchAssetDto) {
    const client = await this.requireClient(organizationId);
    return this._repo.addDishPhoto({
      organizationId,
      clientId: client.id,
      dishName: dto.dishName.trim(),
      angle: dto.angle || 'other',
      path: dto.path.trim(),
      mediaId: dto.mediaId,
    });
  }

  async listDishPhotos(organizationId: string) {
    const client = await this._repo.getClient(organizationId);
    if (!client) {
      return [];
    }
    return this._repo.listDishPhotos(client.id);
  }

  async previewPlan(organizationId: string, start: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '')) {
      throw new BadRequestException('start must be a YYYY-MM-DD date.');
    }
    const client = await this.requireClient(organizationId);
    return buildCampaignPlan({
      start,
      province: client.province,
      sources: builtinHolidays,
      ownNodes: asNodes(client.ownNodes),
      localEvents: asNodes(client.localEvents),
      includeLocalEvents: client.includeLocalEvents,
    });
  }

  async generatePlan(organizationId: string, dto: GenerateBrunchPlanDto) {
    const client = await this.requireClient(organizationId);
    const plan = await this.previewPlan(organizationId, dto.start);
    const existing = new Set(
      (await this._repo.existingKeys(client.id)).map((row) => row.holidayKey)
    );
    const created: { id: string; holidayKey: string; title: string }[] = [];
    for (const item of plan.campaigns) {
      if (existing.has(item.key)) {
        continue;
      }
      const schedule = campaignSchedule(
        item.occursOn,
        client.timezoneOffsetMinutes
      );
      const brief = await this.makeBrief(client, item);
      const row = await this._repo.createCampaign({
        clientId: client.id,
        organizationId,
        status: 'draft',
        holidayKey: item.key,
        title: item.title,
        theme: item.theme,
        occursOn: schedule.occursOn,
        materialFormat: item.materialFormat,
        policy: 'promote',
        brief: brief as unknown as Prisma.InputJsonValue,
        revisionRound: 0,
        maxRevisions: 3,
        promptVersion: BRUNCH_VERSIONS.prompt,
        styleVersion: BRUNCH_VERSIONS.style,
        templateVersion: BRUNCH_VERSIONS.template,
        pipelineVersion: BRUNCH_VERSIONS.pipeline,
        calendarVersion: plan.version,
        sceneAdapter: 'passthrough',
        magicToken: randomBytes(24).toString('hex'),
        ...schedule,
      });
      created.push(row);
    }
    return {
      created,
      omitted: plan.omitted,
      kept: [...existing],
    };
  }

  async listCampaigns(organizationId: string) {
    return this._repo.listCampaigns(organizationId);
  }

  async getCampaign(organizationId: string, id: string) {
    const campaign = await this._repo.getCampaign(organizationId, id);
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    return this.present(campaign);
  }

  async ics(organizationId: string) {
    const rows = await this._repo.listCampaigns(organizationId);
    return campaignsToIcs(
      rows.map((row) => ({
        id: row.id,
        occursOn: row.occursOn,
        title: row.title,
        theme: row.theme,
        status: row.status,
      }))
    );
  }

  async sendProposal(organizationId: string, id: string) {
    const client = await this.requireClient(organizationId);
    const campaign = await this.requireCampaign(organizationId, id);
    const due = await this.expireIfNeeded(campaign, client, new Date());
    if (due.status === 'skipped') {
      return this.present(due);
    }
    if (campaign.status !== 'draft') {
      throw new BadRequestException('This proposal was already sent.');
    }
    const brief =
      asBrief(campaign.brief) ||
      (await this.makeBrief(client, {
        key: campaign.holidayKey,
        title: campaign.title,
        theme: campaign.theme,
        occursOn: campaign.occursOn.toISOString().slice(0, 10),
        materialFormat: campaign.materialFormat as 'feed_story',
        score: 0,
        layer: 'food',
        policy: 'promote',
        sourceKeys: [campaign.holidayKey],
        dishesHint: [],
      }));
    const updated = await this._repo.updateCampaign(campaign.id, {
      status: 'sent',
      brief: brief as unknown as Prisma.InputJsonValue,
    });
    await this.send(
      client.contactEmail,
      proposalEmail({
        restaurantName: client.name,
        theme: campaign.theme,
        occursOn: this.localLabel(
          campaign.occursOn,
          client.timezoneOffsetMinutes
        ),
        concept: brief.concept,
        approvalUrl: this.approvalUrl(updated.magicToken),
        deadline: this.localLabel(
          campaign.confirmDeadlineAt,
          client.timezoneOffsetMinutes
        ),
      })
    );
    return this.present(updated);
  }

  async runPipeline(organizationId: string, id: string) {
    const client = await this.requireClient(organizationId);
    const campaign = await this.requireCampaign(organizationId, id);
    if (
      !['approved', 'generating', 'changes_requested'].includes(campaign.status)
    ) {
      throw new BadRequestException(
        'Pictures are made after the proposal is approved.'
      );
    }
    const photos = await this._repo.listDishPhotos(client.id);
    if (!photos.length) {
      throw new BadRequestException(
        'Add a real dish photo from the media library before generating pictures. The pipeline will not invent a plate of food.'
      );
    }
    const brief = asBrief(campaign.brief);
    const wanted = brief?.dishes.find((dish) => dish.photoAvailable)?.name;
    const photo =
      photos.find(
        (item) => item.dishName.toLowerCase() === (wanted || '').toLowerCase()
      ) || photos[0];
    const source = await readImageBytes(photo.path);
    const style = styleFromBrand(
      client.brandColors as { background?: string; accent?: string; ink?: string }
    );
    const lines = [
      brief?.theme || campaign.theme,
      photo.dishName || brief?.dishes[0]?.name || campaign.title,
      brief?.concept || campaign.theme,
      brief?.cta || client.reservationUrl || 'Book a table',
    ];
    const cutout = resolveCutout();
    const scene = resolveScene();
    let output;
    try {
      output = await runImagePipeline({
        source,
        restaurantName: client.name,
        lines,
        format:
          campaign.materialFormat === 'carousel_story'
            ? 'carousel_story'
            : 'feed_story',
        style,
        scenePrompt: scenePromptV1(campaign.theme, style.accent),
        cutout,
        scene,
      });
    } catch (err) {
      const message = (err as Error).message || 'Picture pipeline failed';
      await this._repo.updateCampaign(campaign.id, { pipelineError: message });
      throw new BadRequestException(message);
    }

    const stored = [];
    for (const asset of output.assets) {
      const file = await this.storeRender(
        organizationId,
        asset.kind,
        asset.buffer
      );
      stored.push({
        organizationId,
        clientId: client.id,
        campaignId: campaign.id,
        kind: asset.kind,
        dishName: photo.dishName,
        path: file.path,
        mediaId: file.mediaId,
        width: asset.width,
        height: asset.height,
        metadata: {
          slogan: asset.slogan,
          scene: output.scene,
          cutout: output.cutout,
          scenePrompt: output.scenePrompt,
          pipeline: output.version,
        },
        qc: asset.qc as unknown as Prisma.InputJsonValue,
      });
    }
    await this._repo.replaceGeneratedAssets(campaign.id, stored);
    const technicalPass = output.assets.every((asset) => asset.qc.pass);
    const nextStatus = technicalPass ? 'generating' : campaign.status;
    if (technicalPass && !canTransition(campaign.status, 'generating') && campaign.status !== 'generating') {
      throw new BadRequestException(
        'The pictures were made but the campaign cannot move into review from its current state.'
      );
    }
    const updated = await this._repo.updateCampaign(campaign.id, {
      status: nextStatus,
      sceneAdapter: output.scene,
      pipelineError: technicalPass
        ? null
        : 'Automatic checks failed (size, dimensions, or template text). The pictures were kept for inspection.',
    });
    return this.present(updated);
  }

  async qc(
    organizationId: string,
    id: string,
    pass: boolean,
    note?: string
  ) {
    const client = await this.requireClient(organizationId);
    const campaign = await this.requireCampaign(organizationId, id);
    if (campaign.status !== 'generating') {
      throw new BadRequestException(
        'QC happens after the pictures have been generated.'
      );
    }
    if (!pass) {
      const updated = await this._repo.updateCampaign(campaign.id, {
        qcNote: note || 'Rejected in QC',
        pipelineError: note || 'A person rejected the pictures.',
      });
      return this.present(updated);
    }
    const assets = await this._repo.generatedAssets(campaign.id);
    if (!assets.length || assets.some((asset) => !qcPassed(asset.qc))) {
      throw new BadRequestException(
        'Automatic checks have not passed, so QC cannot sign off yet.'
      );
    }
    const updated = await this._repo.updateCampaign(campaign.id, {
      status: 'materials_ready',
      qcNote: note || '',
      pipelineError: null,
    });
    await this.send(
      client.contactEmail,
      materialsEmail({
        restaurantName: client.name,
        theme: campaign.theme,
        approvalUrl: this.approvalUrl(updated.magicToken),
        deadline: this.localLabel(
          campaign.confirmDeadlineAt,
          client.timezoneOffsetMinutes
        ),
      })
    );
    return this.present(updated);
  }

  async tick(organizationId: string, now = new Date()) {
    const client = await this._repo.getClient(organizationId);
    if (!client) {
      return { actions: [] as { id: string; action: string }[] };
    }
    const rows = await this._repo.listCampaigns(organizationId);
    const actions: { id: string; action: string }[] = [];
    for (const row of rows) {
      try {
        const action = await this.advanceOne(client, row.id, now);
        if (action) {
          actions.push({ id: row.id, action });
        }
      } catch (err) {
        this._logger.warn(
          `Brunch tick failed for ${row.id}: ${(err as Error).message}`
        );
        actions.push({ id: row.id, action: 'error' });
      }
    }
    return { actions };
  }

  async publicView(token: string) {
    const campaign = await this._repo.getByToken(token);
    if (!campaign || campaign.client.organizationId !== campaign.organizationId) {
      throw new NotFoundException('This approval link is not valid.');
    }
    const current = await this.expireIfNeeded(campaign, campaign.client, new Date());
    let status = current.status;
    if (status === 'sent' && canTransition('sent', 'in_review')) {
      const opened = await this._repo.updateCampaign(current.id, {
        status: 'in_review',
      });
      status = opened.status;
      return this.publicPayload({ ...current, ...opened, client: campaign.client, assets: campaign.assets });
    }
    const fresh = await this._repo.getByToken(token);
    return this.publicPayload(fresh || { ...current, client: campaign.client, assets: campaign.assets });
  }

  async decide(
    token: string,
    input: {
      decision: 'approve' | 'changes' | 'final_confirm';
      notes?: string;
      blockKey?: string;
      visualDirectionId?: string;
    }
  ) {
    const loaded = await this._repo.getByToken(token);
    if (!loaded) {
      throw new NotFoundException('This approval link is not valid.');
    }
    const campaign = await this.expireIfNeeded(loaded, loaded.client, new Date());
    if (campaign.status === 'skipped') {
      throw new BadRequestException(
        'This occasion was skipped because it was not confirmed in time.'
      );
    }
    const result = applyDecision({
      status: campaign.status,
      decision: input.decision,
      round: campaign.revisionRound,
      maxRounds: campaign.maxRevisions,
      needsSupport: campaign.needsSupport,
    });
    if (!result.ok) {
      throw new BadRequestException(result.message || 'That action is not available.');
    }
    await this._repo.addApproval({
      campaignId: campaign.id,
      round: result.round,
      decision: input.decision,
      blockKey: input.blockKey,
      notes: input.notes,
    });

    if (input.decision === 'changes') {
      const brief = asBrief(campaign.brief);
      const revised = brief
        ? await this.reviseBrief(brief, input.notes || '', input.blockKey)
        : null;
      const wasMaterials = campaign.status === 'materials_ready';
      await this._repo.updateCampaign(campaign.id, {
        status: result.needsSupport ? 'changes_requested' : result.status,
        revisionRound: result.round,
        needsSupport: result.needsSupport,
        brief: (revised || brief) as unknown as Prisma.InputJsonValue,
      });
      if (result.needsSupport) {
        await this.send(
          loaded.client.contactEmail,
          supportEmail({
            restaurantName: loaded.client.name,
            theme: campaign.theme,
            approvalUrl: this.approvalUrl(campaign.magicToken),
          })
        );
      } else if (wasMaterials) {
        await this.runPipeline(campaign.organizationId, campaign.id);
      } else {
        await this._repo.updateCampaign(campaign.id, { status: 'in_review' });
        await this.send(
          loaded.client.contactEmail,
          revisionEmail({
            restaurantName: loaded.client.name,
            theme: revised?.theme || campaign.theme,
            approvalUrl: this.approvalUrl(campaign.magicToken),
            round: result.round,
          })
        );
      }
      return this.publicView(token);
    }

    if (input.decision === 'approve') {
      const brief = asBrief(campaign.brief);
      if (brief && input.visualDirectionId) {
        brief.selectedDirection = input.visualDirectionId;
      }
      await this._repo.updateCampaign(campaign.id, {
        status: 'approved',
        needsSupport: false,
        chosenDirection: input.visualDirectionId || campaign.chosenDirection,
        brief: brief as unknown as Prisma.InputJsonValue,
      });
      try {
        await this.runPipeline(campaign.organizationId, campaign.id);
      } catch (err) {
        this._logger.warn(
          `Pipeline after approval failed: ${(err as Error).message}`
        );
      }
      return this.publicView(token);
    }

    await this._repo.updateCampaign(campaign.id, {
      status: 'final_confirmed',
      needsSupport: false,
    });
    if (campaign.queueAt <= new Date()) {
      try {
        await this.queuePublication(campaign.organizationId, campaign.id);
      } catch (err) {
        this._logger.warn(
          `Queue after confirmation failed: ${(err as Error).message}`
        );
      }
    }
    return this.publicView(token);
  }

  private async advanceOne(
    client: NonNullable<Awaited<ReturnType<BrunchRepository['getClient']>>>,
    id: string,
    now: Date
  ) {
    const campaign = await this._repo.getCampaign(client.organizationId, id);
    if (!campaign) {
      return null;
    }
    const expired = await this.expireIfNeeded(campaign, client, now);
    if (expired.status === 'skipped' && campaign.status !== 'skipped') {
      return 'skipped';
    }
    if (expired.status === 'draft' && expired.firstReminderAt <= now) {
      await this.sendProposal(client.organizationId, expired.id);
      return 'sent';
    }
    if (
      ['sent', 'in_review', 'changes_requested'].includes(expired.status) &&
      !expired.secondReminderSent &&
      expired.secondReminderAt <= now
    ) {
      await this._repo.updateCampaign(expired.id, { secondReminderSent: true });
      await this.send(
        client.contactEmail,
        reminderEmail({
          restaurantName: client.name,
          theme: expired.theme,
          approvalUrl: this.approvalUrl(expired.magicToken),
          deadline: this.localLabel(
            expired.confirmDeadlineAt,
            client.timezoneOffsetMinutes
          ),
        })
      );
      return 'reminded';
    }
    if (expired.status === 'approved') {
      await this.runPipeline(client.organizationId, expired.id);
      return 'generating';
    }
    if (expired.status === 'final_confirmed' && expired.queueAt <= now) {
      await this.queuePublication(client.organizationId, expired.id);
      return 'scheduled';
    }
    if (expired.status === 'scheduled') {
      await this.syncPublications(client, expired.id);
      return 'synced';
    }
    if (expired.status === 'published' && expired.reportAt <= now) {
      await this.writeReport(expired.id);
      return 'reported';
    }
    return null;
  }

  private async queuePublication(organizationId: string, id: string) {
    const client = await this.requireClient(organizationId);
    const campaign = await this.requireCampaign(organizationId, id);
    if (!['final_confirmed', 'scheduled'].includes(campaign.status)) {
      throw new BadRequestException(
        'Only a confirmed campaign can be scheduled.'
      );
    }
    const existing = await this._repo.publications(campaign.id);
    if (existing.some((row) => row.postId)) {
      return this.syncPublications(client, campaign.id);
    }
    if (!client.integrationId) {
      if (!existing.some((row) => row.status === 'waiting_integration')) {
        await this._repo.addPublication({
          campaignId: campaign.id,
          organizationId,
          platform: 'instagram',
          postType: 'post',
          scheduledFor: campaign.publishAt,
          status: 'waiting_integration',
          attempts: 0,
        });
      }
      return;
    }
    const attempts = existing.reduce((sum, row) => sum + row.attempts, 0);
    if (attempts >= 3) {
      return;
    }
    const integration = await this._repo.findIntegration(
      organizationId,
      client.integrationId
    );
    if (!integration) {
      throw new BadRequestException(
        'The Instagram channel linked to this restaurant is no longer available.'
      );
    }
    const assets = await this._repo.generatedAssets(campaign.id);
    const brief = asBrief(campaign.brief);
    const caption = [
      brief?.captions[0] || campaign.theme,
      '',
      (brief?.hashtags || []).join(' '),
    ]
      .join('\n')
      .trim();
    const madeWithAi = campaign.sceneAdapter !== 'passthrough';
    try {
      const scheduled = await this._publisher.schedule({
        organizationId,
        integration,
        caption,
        assets,
        publishAt: campaign.publishAt,
        madeWithAi,
      });
      let feedId: string | null = null;
      let storyId: string | null = null;
      for (const post of scheduled.posts) {
        if (post.postType === 'post' && !feedId) {
          feedId = post.postId;
        }
        if (post.postType === 'story' && !storyId) {
          storyId = post.postId;
        }
        await this._repo.addPublication({
          campaignId: campaign.id,
          organizationId,
          platform: 'instagram',
          postType: post.postType,
          scheduledFor: scheduled.scheduledFor,
          status: 'queued',
          attempts: 1,
          postId: post.postId,
          receipt: { madeWithAi } as Prisma.InputJsonValue,
        });
      }
      await this._repo.updateCampaign(campaign.id, {
        status: 'scheduled',
        postId: feedId,
        storyPostId: storyId,
        pipelineError: null,
      });
    } catch (err) {
      const message = (err as Error).message || 'Could not schedule the post';
      await this._repo.addPublication({
        campaignId: campaign.id,
        organizationId,
        platform: 'instagram',
        postType: 'post',
        scheduledFor: campaign.publishAt,
        status: 'failed',
        attempts: 1,
        lastError: message,
      });
      await this._repo.updateCampaign(campaign.id, { pipelineError: message });
      throw new BadRequestException(message);
    }
  }

  private async syncPublications(
    client: { name: string; contactEmail: string; organizationId: string },
    id: string
  ) {
    const publications = await this._repo.publications(id);
    if (!publications.length) {
      return;
    }
    let allPublished = true;
    for (const publication of publications) {
      if (!publication.postId) {
        allPublished = false;
        continue;
      }
      const post = await this._repo.postSummary(publication.postId);
      if (!post) {
        allPublished = false;
        continue;
      }
      if (post.state === 'PUBLISHED') {
        await this._repo.updatePublication(publication.id, {
          status: 'published',
          graphMediaId: post.releaseId,
          publishedAt: new Date(),
          receipt: {
            releaseURL: post.releaseURL,
            releaseId: post.releaseId,
          } as Prisma.InputJsonValue,
        });
      } else if (post.state === 'ERROR') {
        allPublished = false;
        await this._repo.updatePublication(publication.id, {
          status: 'failed',
          lastError: post.error || 'Instagram returned an error',
          alerted: true,
        });
        if (!publication.alerted) {
          const campaign = await this._repo.getCampaign(client.organizationId, id);
          await this.send(
            client.contactEmail,
            publishFailedEmail({
              restaurantName: client.name,
              theme: campaign?.theme || 'the campaign',
              detail: post.error || 'Instagram returned an error',
            })
          );
        }
      } else {
        allPublished = false;
      }
    }
    if (allPublished) {
      await this._repo.updateCampaign(id, { status: 'published' });
    }
  }

  private async writeReport(id: string) {
    const publications = await this._repo.publications(id);
    const current = await this._repo.campaignVersions(id);
    const metrics = await pendingMetrics.load({
      graphMediaIds: publications
        .map((row) => row.graphMediaId)
        .filter((value): value is string => !!value),
    });
    const campaign = await this._repo.updateCampaign(id, {
      status: 'reported',
      report: {
        version: BRUNCH_VERSIONS.report,
        fingerprint: {
          prompt: current?.promptVersion,
          style: current?.styleVersion,
          template: current?.templateVersion,
          pipeline: current?.pipelineVersion,
          calendar: current?.calendarVersion,
          scene: current?.sceneAdapter,
        },
        metrics,
        metricsProvider: pendingMetrics.id,
        note: 'Reach, likes, saves, and profile visits are filled by a metrics provider once the Instagram media id has seven days of insights. The fingerprint above is what later reports compare.',
      } as unknown as Prisma.InputJsonValue,
    });
    return campaign;
  }

  private async expireIfNeeded<
    T extends {
      id: string;
      organizationId: string;
      status: string;
      theme: string;
      occursOn: Date;
      confirmDeadlineAt: Date;
    },
  >(campaign: T, contact: { contactEmail: string; name: string }, now: Date) {
    if (!isUnconfirmed(campaign.status) || campaign.confirmDeadlineAt > now) {
      return campaign;
    }
    if (!canTransition(campaign.status, 'skipped')) {
      return campaign;
    }
    const next = await this._repo.nextCampaignTheme(
      campaign.organizationId,
      campaign.occursOn
    );
    const updated = await this._repo.updateCampaign(campaign.id, {
      status: 'skipped',
      skippedReason:
        'The D-9 deadline passed before the proposal and the pictures were both confirmed. Nothing was published.',
    });
    await this.send(
      contact.contactEmail,
      skippedEmail({
        restaurantName: contact.name,
        theme: campaign.theme,
        reason:
          'The confirmation deadline passed, so this occasion was skipped.',
        nextTheme: next?.theme,
      })
    );
    return { ...campaign, ...updated };
  }

  private async makeBrief(
    client: NonNullable<Awaited<ReturnType<BrunchRepository['getClient']>>>,
    planned: PlannedCampaign
  ) {
    const photos = await this._repo.listDishPhotos(client.id);
    const named = asStrings(client.signatureDishes);
    const dishes = (
      named.length ? named : [...new Set(photos.map((photo) => photo.dishName))]
    )
      .filter(Boolean)
      .map((name) => ({
        name,
        photoAvailable: photos.some(
          (photo) => photo.dishName.toLowerCase() === name.toLowerCase()
        ),
      }));
    for (const hint of planned.dishesHint) {
      if (!dishes.some((dish) => dish.name.toLowerCase() === hint.toLowerCase())) {
        dishes.push({
          name: hint,
          photoAvailable: photos.some(
            (photo) => photo.dishName.toLowerCase() === hint.toLowerCase()
          ),
        });
      }
    }
    const input: BriefInput = {
      restaurantName: client.name,
      city: client.city,
      province: client.province,
      tone: client.tone,
      taboos: client.taboos,
      theme: planned.theme,
      title: planned.title,
      occursOn: planned.occursOn,
      reservationUrl: client.reservationUrl,
      dishes,
      bilingual: client.bilingual,
    };
    const fallback = deterministicBrief(input);
    try {
      const raw = await selectBriefAdapter().generate(input);
      return normalizeBrief(raw, fallback) || fallback;
    } catch (err) {
      this._logger.warn(`Brief model failed: ${(err as Error).message}`);
      return fallback;
    }
  }

  private async reviseBrief(brief: Brief, notes: string, blockKey?: string) {
    const local = reviseLocally(brief, notes, blockKey);
    try {
      const raw = await selectBriefAdapter().revise(brief, notes, blockKey);
      return normalizeBrief(raw, local) || local;
    } catch (err) {
      this._logger.warn(`Brief revise failed: ${(err as Error).message}`);
      return local;
    }
  }

  private async storeRender(organizationId: string, kind: string, buffer: Buffer) {
    const path = await UploadFactory.createStorage().uploadSimple(
      `data:image/jpeg;base64,${buffer.toString('base64')}`
    );
    const media = await this._media.saveFile(
      organizationId,
      `brunch-${kind}.jpg`,
      path,
      `brunch-${kind}.jpg`
    );
    return { path: media.path, mediaId: media.id };
  }

  private async requireClient(organizationId: string) {
    const client = await this._repo.getClient(organizationId);
    if (!client) {
      throw new BadRequestException(
        'Save the restaurant profile before building a plan.'
      );
    }
    return client;
  }

  private async requireCampaign(organizationId: string, id: string) {
    const campaign = await this._repo.getCampaign(organizationId, id);
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    return campaign;
  }

  private present<T extends { magicToken: string }>(campaign: T) {
    const { magicToken, ...rest } = campaign;
    return { ...rest, approvalUrl: this.approvalUrl(magicToken) };
  }

  private publicPayload(campaign: {
    status: string;
    title: string;
    theme: string;
    occursOn: Date;
    brief: Prisma.JsonValue;
    revisionRound: number;
    maxRevisions: number;
    needsSupport: boolean;
    confirmDeadlineAt: Date;
    chosenDirection: string | null;
    materialFormat: string;
    assets?: { kind: string; path: string; width: number; height: number }[];
    client: { name: string; city: string };
    skippedReason?: string | null;
    pipelineError?: string | null;
  }) {
    const status = campaign.status;
    return {
      restaurantName: campaign.client.name,
      city: campaign.client.city,
      status,
      title: campaign.title,
      theme: campaign.theme,
      occursOn: campaign.occursOn,
      materialFormat: campaign.materialFormat,
      brief: campaign.brief,
      revisionRound: campaign.revisionRound,
      maxRevisions: campaign.maxRevisions,
      needsSupport: campaign.needsSupport,
      deadline: campaign.confirmDeadlineAt,
      chosenDirection: campaign.chosenDirection,
      materials: campaign.assets || [],
      skippedReason: campaign.skippedReason || null,
      canApprove: ['sent', 'in_review', 'changes_requested'].includes(status),
      canRequestChanges:
        ['sent', 'in_review', 'changes_requested', 'materials_ready'].includes(
          status
        ) && !campaign.needsSupport,
      canFinalConfirm: status === 'materials_ready',
    };
  }

  private approvalUrl(token: string) {
    const base = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
    return `${base}/brunch/approve/${token}`;
  }

  private localLabel(date: Date, offsetMinutes: number) {
    return new Date(date.getTime() + offsetMinutes * 60 * 1000)
      .toISOString()
      .slice(0, 16)
      .replace('T', ' ');
  }

  private async send(to: string, mail: { subject: string; html: string }) {
    try {
      await this._email.sendEmail(to, mail.subject, mail.html, 'bottom');
    } catch (err) {
      this._logger.warn(`Brunch email failed: ${(err as Error).message}`);
    }
  }
}

function asStrings(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function asNodes(value: Prisma.JsonValue | null | undefined): OwnNode[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return [];
    }
    const row = item as { date?: string; title?: string; theme?: string };
    if (!row.date || !row.title) {
      return [];
    }
    return [{ date: row.date, title: row.title, theme: row.theme }];
  });
}

function asBrief(value: Prisma.JsonValue | null | undefined): Brief | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as unknown as Brief;
}

function qcPassed(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return (value as { pass?: boolean }).pass === true;
}
