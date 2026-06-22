import { IsString, IsOptional, IsUUID, IsInt, IsArray, IsNotEmpty, IsObject, Min } from 'class-validator';

export class RememberDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() entityId: string;
  @IsString() @IsNotEmpty() entityType: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsString() @IsNotEmpty() content: string;
  @IsString() @IsNotEmpty() kind: string;
  @IsInt() @Min(1) @IsOptional() importance?: number;
}

export class GetAtomsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsOptional() entityId?: string;
  @IsInt() @Min(1) @IsOptional() chapterNumber?: number;
  @IsString() @IsOptional() kind?: string;
}

export class GetProjectionDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() characterId: string;
  @IsInt() @Min(1) chapterNumber: number;
}

export class CompileContextDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsInt() @Min(1) chapterNumber: number;
  @IsArray() @IsOptional() characterIds?: string[];
}

export class ImportLegacyDto {
  @IsUUID() @IsNotEmpty() novelId: string;
}
