import {
  IsString,
  IsOptional,
  IsObject,
  IsBoolean,
  IsInt,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

export class CreateGovernanceRuleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  ruleType: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsObject()
  @IsNotEmpty()
  ruleDefinition: any;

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
