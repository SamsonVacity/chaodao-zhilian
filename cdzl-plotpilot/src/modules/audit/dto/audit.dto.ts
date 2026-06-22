import { IsString, IsNumber, IsOptional, IsIn } from 'class-validator';

export class RunAuditDto {
  @IsNumber() chapterNumber: number;
  @IsString() chapterContent: string;
  @IsOptional() @IsIn(['FULL', 'PROSE', 'CHARACTER', 'PLOT']) auditType?: string;
}

export class AntiAIDto {
  @IsNumber() chapterNumber: number;
  @IsString() chapterContent: string;
}

export class ClicheScanDto {
  @IsNumber() chapterNumber: number;
  @IsString() chapterContent: string;
}

export class ConflictDiagnosticDto {
  @IsNumber() chapterNumber: number;
  @IsString() chapterContent: string;
}
