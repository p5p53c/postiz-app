import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { Response } from 'express';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { BrunchService } from '@gitroom/nestjs-libraries/brunch/brunch.service';
import {
  BrunchQcDto,
  BrunchTickDto,
  CreateBrunchAssetDto,
  GenerateBrunchPlanDto,
  UpsertBrunchClientDto,
} from '@gitroom/nestjs-libraries/dtos/brunch/brunch.dto';

@ApiTags('Brunch')
@Controller('/brunch')
export class BrunchController {
  constructor(private _brunch: BrunchService) {}

  @Get('/client')
  client(@GetOrgFromRequest() org: Organization) {
    return this._brunch.getClient(org.id);
  }

  @Put('/client')
  saveClient(
    @GetOrgFromRequest() org: Organization,
    @Body() body: UpsertBrunchClientDto
  ) {
    return this._brunch.saveClient(org.id, body);
  }

  @Get('/assets')
  assets(@GetOrgFromRequest() org: Organization) {
    return this._brunch.listDishPhotos(org.id);
  }

  @Post('/assets')
  addAsset(
    @GetOrgFromRequest() org: Organization,
    @Body() body: CreateBrunchAssetDto
  ) {
    return this._brunch.addDishPhoto(org.id, body);
  }

  @Get('/calendar/preview')
  preview(
    @GetOrgFromRequest() org: Organization,
    @Query('start') start: string
  ) {
    return this._brunch.previewPlan(org.id, start);
  }

  @Get('/calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  async ics(@GetOrgFromRequest() org: Organization, @Res() res: Response) {
    try {
      const body = await this._brunch.ics(org.id);
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.send(body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(400).json({
          message: (err as Error).message || 'Could not build the calendar.',
        });
      }
    }
  }

  @Get('/campaigns')
  campaigns(@GetOrgFromRequest() org: Organization) {
    return this._brunch.listCampaigns(org.id);
  }

  @Post('/plan')
  plan(
    @GetOrgFromRequest() org: Organization,
    @Body() body: GenerateBrunchPlanDto
  ) {
    return this._brunch.generatePlan(org.id, body);
  }

  @Get('/campaigns/:id')
  campaign(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._brunch.getCampaign(org.id, id);
  }

  @Post('/campaigns/:id/send')
  send(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._brunch.sendProposal(org.id, id);
  }

  @Post('/campaigns/:id/pipeline')
  pipeline(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._brunch.runPipeline(org.id, id);
  }

  @Post('/campaigns/:id/qc')
  qc(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: BrunchQcDto
  ) {
    return this._brunch.qc(org.id, id, body.pass, body.note);
  }

  // n8n (or any cron) calls this. State stays in Postgres; the caller only
  // decides when the clock runs.
  @Post('/tick')
  tick(@GetOrgFromRequest() org: Organization, @Body() body: BrunchTickDto) {
    const now = body?.now ? new Date(body.now) : new Date();
    return this._brunch.tick(org.id, now);
  }
}
