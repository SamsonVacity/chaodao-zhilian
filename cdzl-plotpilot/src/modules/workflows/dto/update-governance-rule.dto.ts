import {
  IsString,
  IsOptional,
  IsObject,
  IsBoolean,
  IsInt,
  MaxLength,
} from 'class-validator';

export class UpdateGovernanceRuleDto {
  @IsString()
  @IsOptional()
  @MaxLength(50)
  ruleType?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsObject()
  @IsOptional()
  ruleDefinition?: any;

  @IsString()
  @IsOptional()
  @MaxLength(20)
  severity?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsInt()
  @IsOptional()
  priority?: number;
}
