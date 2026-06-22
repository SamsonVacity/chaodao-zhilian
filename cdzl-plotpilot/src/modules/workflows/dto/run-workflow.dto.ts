import {
  IsString,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class RunWorkflowDto {
  @IsUUID()
  @IsOptional()
  chapterId?: string;

  @IsString()
  @IsOptional()
  context?: any;
}
