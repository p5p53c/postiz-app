import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CA_PROVINCES } from '@gitroom/nestjs-libraries/brunch/calendar/holidays.ca';

export class BrunchOwnNodeDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @IsString()
  @MaxLength(120)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  theme?: string;
}

export class UpsertBrunchClientDto {
  @IsString()
  @IsDefined()
  @MaxLength(160)
  name: string;

  @IsString()
  @IsDefined()
  @MaxLength(200)
  contactEmail: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsIn([...CA_PROVINCES])
  province?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-720)
  @Max(840)
  timezoneOffsetMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  tone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  taboos?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  signatureDishes?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reservationUrl?: string;

  @IsOptional()
  @IsString()
  integrationId?: string;

  @IsOptional()
  @IsBoolean()
  bilingual?: boolean;

  @IsOptional()
  @IsBoolean()
  includeLocalEvents?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => BrunchOwnNodeDto)
  ownNodes?: BrunchOwnNodeDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => BrunchOwnNodeDto)
  localEvents?: BrunchOwnNodeDto[];

  @IsOptional()
  @IsString()
  @MaxLength(160)
  qcOwner?: string;
}

export class GenerateBrunchPlanDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start: string;
}

export class CreateBrunchAssetDto {
  @IsString()
  @MaxLength(160)
  dishName: string;

  @IsOptional()
  @IsIn(['45', 'overhead', 'other'])
  angle?: string;

  @IsString()
  @MaxLength(2000)
  path: string;

  @IsOptional()
  @IsString()
  mediaId?: string;
}

export class BrunchQcDto {
  @IsBoolean()
  pass: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class BrunchDecisionDto {
  @IsIn(['approve', 'changes', 'final_confirm'])
  decision: 'approve' | 'changes' | 'final_confirm';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  blockKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  visualDirectionId?: string;
}

export class BrunchTickDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/)
  now?: string;
}
