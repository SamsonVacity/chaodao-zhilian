import { IsString, IsOptional, IsUUID, IsInt, IsObject, IsNotEmpty, IsBoolean, Min } from 'class-validator';

export class GetStateDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class GetActionsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class GateCheckDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsString() @IsNotEmpty() outline: string;
}

export class ApplyPatchDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsObject() @IsNotEmpty() patch: Record<string, any>;
}

export class ReplayDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class CreateEvolutionActionDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsString() @IsNotEmpty() actionType: string;
  @IsObject() @IsOptional() payload?: Record<string, any>;
  @IsOptional() confidence?: number;
}
