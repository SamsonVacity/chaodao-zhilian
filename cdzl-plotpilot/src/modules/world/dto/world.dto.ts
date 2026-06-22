import { IsString, IsNumber, IsOptional, IsObject, IsArray } from 'class-validator';

export class UpsertSettingDto {
  @IsString() category: string;
  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsObject() details?: Record<string, any>;
  @IsOptional() @IsNumber() chapterIntroduced?: number;
}

export class AddRelationDto {
  @IsString() entityId: string;
  @IsString() entityType: string;
  @IsString() targetId: string;
  @IsString() targetType: string;
  @IsString() relation: string;
}

export class AddChronicleDto {
  @IsString() eventName: string;
  @IsNumber() chapterNumber: number;
  @IsOptional() @IsString() timeline?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() participants?: string[];
  @IsOptional() @IsString() significance?: string;
}

export class UpsertCastDto {
  @IsString() characterId: string;
  @IsString() characterName: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() archetype?: string;
  @IsOptional() @IsString() introduction?: string;
  @IsOptional() @IsObject() arc?: Record<string, any>;
  @IsOptional() @IsObject() traits?: Record<string, any>;
  @IsOptional() @IsString() status?: string;
}
