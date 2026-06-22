import { IsString, IsOptional, IsUUID, IsNotEmpty, IsInt, Min, Max, IsArray, IsBoolean } from 'class-validator';

export class CreateMemoryDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsOptional() memoryType?: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() content: string;
  @IsInt() @Min(0) @Max(10) @IsOptional() importance?: number;
  @IsArray() @IsString({ each: true }) @IsOptional() tags?: string[];
  @IsUUID() @IsOptional() sourceChapterId?: string;
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedCharacterIds?: string[];
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedLocationIds?: string[];
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedPropIds?: string[];
}

export class UpdateMemoryDto {
  @IsString() @IsOptional() memoryType?: string;
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() content?: string;
  @IsInt() @Min(0) @Max(10) @IsOptional() importance?: number;
  @IsArray() @IsString({ each: true }) @IsOptional() tags?: string[];
  @IsUUID() @IsOptional() sourceChapterId?: string;
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedCharacterIds?: string[];
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedLocationIds?: string[];
  @IsArray() @IsUUID('all', { each: true }) @IsOptional() relatedPropIds?: string[];
}

export class SearchMemoryDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() query: string;
  @IsInt() @Min(1) @Max(50) @IsOptional() topK?: number;
}

export class RecallMemoryDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() context: string;
  @IsInt() @Min(1) @Max(50) @IsOptional() topK?: number;
  @IsInt() @Min(0) @Max(10) @IsOptional() minImportance?: number;
}
