import { IsString, IsOptional, IsIn, IsInt, IsUUID, Min, Max } from 'class-validator';

export class CreateRuleDto {
  @IsUUID()
  @IsOptional()
  novelId?: string;

  @IsString()
  pattern: string;

  @IsIn(['low', 'medium', 'high', 'critical'])
  severity: string;

  @IsIn(['cliche', 'behavior', 'voice', 'structure'])
  category: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  replacementHint?: string;

  @IsInt()
  @Min(0)
  @Max(1)
  @IsOptional()
  isActive?: number;
}
