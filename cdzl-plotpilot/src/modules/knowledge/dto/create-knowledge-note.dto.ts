import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreateKnowledgeNoteDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() content?: string;
  @IsString() @IsOptional() tags?: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() source?: string;
}

export class UpdateKnowledgeNoteDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() content?: string;
  @IsString() @IsOptional() tags?: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() source?: string;
}
