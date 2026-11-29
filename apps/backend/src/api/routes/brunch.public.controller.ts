import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BrunchService } from '@gitroom/nestjs-libraries/brunch/brunch.service';
import { BrunchDecisionDto } from '@gitroom/nestjs-libraries/dtos/brunch/brunch.dto';

@ApiTags('Brunch')
@Controller('/public/brunch')
export class BrunchPublicController {
  constructor(private _brunch: BrunchService) {}

  @Get('/approval/:token')
  view(@Param('token') token: string) {
    return this._brunch.publicView(token);
  }

  @Post('/approval/:token')
  decide(@Param('token') token: string, @Body() body: BrunchDecisionDto) {
    return this._brunch.decide(token, body);
  }
}
