import { IsString, IsOptional, IsUUID, IsInt, IsArray, IsNotEmpty, IsObject, Min } from 'class-validator';

// ======================== Existing DTOs (preserved) ========================

export class CreateNarrativeAnalysisDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsNotEmpty() analysisType: string;
}

export class CreateBeatDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsNotEmpty() beatType: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @Min(0) @IsOptional() orderIndex?: number;
  @IsString() @IsOptional() emotionalTone?: string;
  @IsInt() @Min(0) @IsOptional() intensity?: number;
  @IsOptional() isGenerated?: boolean;
}

export class UpdateBeatDto {
  @IsString() @IsOptional() beatType?: string;
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @Min(0) @IsOptional() orderIndex?: number;
  @IsString() @IsOptional() emotionalTone?: string;
  @IsInt() @Min(0) @IsOptional() intensity?: number;
}

export class GenerateBeatsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsNotEmpty() chapterId: string;
}

export class ReorderBeatsDto {
  @IsUUID() @IsNotEmpty() chapterId: string;
  @IsArray() @IsNotEmpty() beatOrder: string[];
}

// ======================== New DTOs for narrative intelligence layer ========================

export class ExtractFactsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsString() @IsNotEmpty() content: string;
}

export class GetFactsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) @IsOptional() chapterNumber?: number;
}

export class CloseDebtDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsNotEmpty() debtId: string;
}

export class GetStateLockDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class BuildStateLockDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}
