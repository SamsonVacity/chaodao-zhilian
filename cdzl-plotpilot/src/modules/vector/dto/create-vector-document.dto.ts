import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';

export class CreateVectorDocumentDto {
  @IsUUID() @IsNotEmpty() indexId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsOptional() title?: string;
  @IsString() @IsNotEmpty() content: string;
  @IsString() @IsOptional() metadataJson?: string;
  @IsInt() @IsOptional() chunkIndex?: number;
}

export class UpdateVectorDocumentDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() content?: string;
  @IsString() @IsOptional() metadataJson?: string;
}

export class VectorSearchDto {
  @IsUUID() @IsNotEmpty() indexId: string;
  @IsString() @IsNotEmpty() query: string;
  @IsInt() @IsOptional() topK?: number;
}
