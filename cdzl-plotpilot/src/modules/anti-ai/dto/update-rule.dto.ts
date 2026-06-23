import { IsString, IsOptional, IsIn, IsInt, Min, Max } from 'class-validator';

export class UpdateRuleDto {
  @IsString()
  @IsOptional()
  pattern?: string;

  @IsIn(['low', 'medium', 'high', 'critical'])
  @IsOptional()
  severity?: string;

  @IsIn(['cliche', 'behavior', 'voice', 'structure'])
  @IsOptional()
  category?: string;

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
