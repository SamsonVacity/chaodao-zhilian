import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';
export class CreateGenerationRunDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsOptional() chapterTitle?: string;
  @IsString() @IsNotEmpty() runType: string;
  @IsString() @IsOptional() promptNodeKey?: string;
  @IsInt() @IsOptional() promptVersion?: number;
  @IsString() @IsOptional() inputParams?: string;
}
