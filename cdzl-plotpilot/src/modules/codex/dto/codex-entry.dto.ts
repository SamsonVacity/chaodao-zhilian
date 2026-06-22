import { IsString, IsOptional, IsUUID, IsBoolean, IsInt, IsArray, IsNotEmpty, Min, Max } from 'class-validator';

export class CreateCodexEntryDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() entryType: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() content: string;
  @IsString() @IsOptional() category?: string;
  @IsArray() @IsOptional() tags?: string[];
  @IsInt() @Min(0) @IsOptional() priority?: number;
  @IsBoolean() @IsOptional() isActive?: boolean;
  @IsString() @IsOptional() source?: string;
}

export class UpdateCodexEntryDto {
  @IsString() @IsOptional() entryType?: string;
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() content?: string;
  @IsString() @IsOptional() category?: string;
  @IsArray() @IsOptional() tags?: string[];
  @IsInt() @Min(0) @IsOptional() priority?: number;
  @IsBoolean() @IsOptional() isActive?: boolean;
  @IsString() @IsOptional() source?: string;
}

export class SearchCodexDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsOptional() query?: string;
  @IsString() @IsOptional() entryType?: string;
  @IsString() @IsOptional() category?: string;
  @IsArray() @IsOptional() tags?: string[];
}
