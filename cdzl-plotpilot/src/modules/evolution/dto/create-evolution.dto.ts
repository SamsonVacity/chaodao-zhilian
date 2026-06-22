import { IsString, IsOptional, IsUUID, IsNotEmpty, IsObject, IsBoolean, IsInt, Min } from 'class-validator';

export class CreateEvolutionDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() branchType?: string;
  @IsUUID() @IsOptional() parentBranchId?: string;
  @IsString() @IsOptional() divergencePoint?: string;
  @IsObject() @IsOptional() branchSnapshot?: Record<string, any>;
}

export class UpdateEvolutionDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() branchType?: string;
  @IsString() @IsOptional() divergencePoint?: string;
  @IsObject() @IsOptional() branchSnapshot?: Record<string, any>;
}

export class CreateEvolutionNodeDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsOptional() nodeType?: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() description?: string;
  @IsObject() @IsOptional() changes?: Record<string, any>;
  @IsUUID() @IsOptional() parentNodeId?: string;
  @IsInt() @Min(0) @IsOptional() orderIndex?: number;
}
