import { IsString, IsOptional, IsUUID, IsNotEmpty, IsInt, IsIn, Min, Max } from 'class-validator';

export class CreateEventDto {
  @IsUUID() @IsNotEmpty() novelId: string;

  @IsInt() @IsOptional() chapterNumber?: number;

  @IsString() @IsNotEmpty() @IsIn(['plot', 'character', 'world', 'snapshot']) eventType: string;

  @IsString() @IsNotEmpty() title: string;

  @IsString() @IsOptional() description?: string;

  @IsInt() @Min(1) @Max(5) @IsOptional() importance?: number;

  @IsString() @IsOptional() charactersInvolved?: string;

  @IsString() @IsOptional() location?: string;

  @IsString() @IsOptional() tags?: string;
}

export class UpdateEventDto {
  @IsInt() @IsOptional() chapterNumber?: number;

  @IsString() @IsOptional() @IsIn(['plot', 'character', 'world', 'snapshot']) eventType?: string;

  @IsString() @IsOptional() title?: string;

  @IsString() @IsOptional() description?: string;

  @IsInt() @Min(1) @Max(5) @IsOptional() importance?: number;

  @IsString() @IsOptional() charactersInvolved?: string;

  @IsString() @IsOptional() location?: string;

  @IsString() @IsOptional() tags?: string;
}
