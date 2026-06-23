import { IsString, IsOptional, IsUUID, IsNotEmpty, IsInt } from 'class-validator';

export class CreateSnapshotDto {
  @IsUUID() @IsNotEmpty() novelId: string;

  @IsInt() @IsOptional() chapterNumber?: number;

  @IsString() @IsNotEmpty() snapshotType: string;

  @IsString() @IsNotEmpty() dataJson: string;
}

export class UpdateSnapshotDto {
  @IsInt() @IsOptional() chapterNumber?: number;

  @IsString() @IsOptional() snapshotType?: string;

  @IsString() @IsOptional() dataJson?: string;
}
