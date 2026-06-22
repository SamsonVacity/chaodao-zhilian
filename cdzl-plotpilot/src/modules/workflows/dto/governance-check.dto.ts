import {
  IsString,
  IsOptional,
  IsUUID,
  IsNotEmpty,
} from 'class-validator';

export class RunGovernanceCheckDto {
  @IsUUID()
  @IsNotEmpty()
  chapterId: string;

  @IsUUID()
  @IsOptional()
  ruleId?: string;

  @IsString()
  @IsOptional()
  checkType?: string;

  @IsString()
  @IsOptional()
  content?: string;
}
