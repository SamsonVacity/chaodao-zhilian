import { IsString, IsOptional, IsUUID, IsBoolean, IsObject, IsNotEmpty } from 'class-validator';

export class CreateOnboardingStageDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() stageKey: string;
  @IsString() @IsNotEmpty() stageName: string;
  @IsOptional() stageOrder?: number;
}

export class UpdateStageDataDto {
  @IsObject() @IsOptional() inputData?: Record<string, any>;
  @IsObject() @IsOptional() outputData?: Record<string, any>;
}

export class StageGenerateDto {
  @IsObject() @IsOptional() context?: Record<string, any>;
}

export class SkipStageDto {
  @IsBoolean() @IsOptional() isSkipped?: boolean;
}

export class CompleteStageDto {
  @IsObject() @IsOptional() outputData?: Record<string, any>;
}
