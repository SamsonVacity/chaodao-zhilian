import { IsString, IsOptional, IsUUID, IsInt, IsArray, IsNotEmpty, IsObject, Min } from 'class-validator';

export class UpsertContractDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsOptional() bookPromise?: string;
  @IsString() @IsOptional() coreQuestion?: string;
  @IsArray() @IsOptional() themeAnchors?: string[];
  @IsArray() @IsOptional() forbiddenEarlyResolutions?: string[];
  @IsObject() @IsOptional() revealBudget?: Record<string, any>;
}

export class GetBudgetDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class EvaluateChapterDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsString() @IsOptional() chapterContent?: string;
}

export class MergeStorylinesDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsArray() @IsNotEmpty() storylineIds: string[];
}

export class CreateStorylineDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() storylineId: string;
  @IsString() @IsNotEmpty() canonicalId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() type?: string;
  @IsString() @IsOptional() status?: string;
  @IsInt() @Min(1) startChapter: number;
  @IsInt() @Min(1) @IsOptional() estimatedEndChapter?: number;
}
