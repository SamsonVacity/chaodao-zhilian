import { IsString, IsOptional, IsUUID, IsInt, IsBoolean, IsArray, IsNotEmpty, Min, Max } from 'class-validator';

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
  @IsInt() @Min(1) @Max(10) @IsOptional() intensity?: number;
  @IsArray() @IsOptional() charactersInvolved?: string[];
  @IsBoolean() @IsOptional() isGenerated?: boolean;
}

export class UpdateBeatDto {
  @IsString() @IsOptional() beatType?: string;
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @Min(0) @IsOptional() orderIndex?: number;
  @IsString() @IsOptional() emotionalTone?: string;
  @IsInt() @Min(1) @Max(10) @IsOptional() intensity?: number;
  @IsArray() @IsOptional() charactersInvolved?: string[];
  @IsBoolean() @IsOptional() isGenerated?: boolean;
}

export class GenerateBeatsDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsNotEmpty() chapterId: string;
}

export class ReorderBeatsDto {
  @IsUUID() @IsNotEmpty() chapterId: string;
  @IsArray() @IsNotEmpty() beatOrder: string[];
}
