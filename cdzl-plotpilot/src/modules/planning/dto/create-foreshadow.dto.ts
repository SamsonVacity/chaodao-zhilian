import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreateForeshadowDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() description?: string;
  @IsUUID() @IsNotEmpty() plantChapterId: string;
  @IsString() @IsNotEmpty() plantChapterTitle: string;
  @IsUUID() @IsOptional() revealChapterId?: string;
  @IsString() @IsOptional() revealChapterTitle?: string;
  @IsString() @IsOptional() severity?: string;
}

export class UpdateForeshadowDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() description?: string;
  @IsUUID() @IsOptional() revealChapterId?: string;
  @IsString() @IsOptional() revealChapterTitle?: string;
  @IsString() @IsOptional() status?: string;
  @IsString() @IsOptional() severity?: string;
}
