import { IsString, IsOptional, IsUUID, IsObject, IsInt, IsNotEmpty } from 'class-validator';

export class IndexChapterDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsNotEmpty() chapterId: string;
}

export class SearchManuscriptDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() q: string;
  @IsString() @IsOptional() entryType?: string;
}

export class ReindexNovelDto {
  @IsUUID() @IsNotEmpty() novelId: string;
}
