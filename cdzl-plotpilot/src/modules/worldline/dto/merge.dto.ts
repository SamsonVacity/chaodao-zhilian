import {
  IsString,
  IsOptional,
  IsUUID,
  IsNotEmpty,
} from 'class-validator';

export class MergeDto {
  @IsUUID() @IsNotEmpty()
  fromBranchId: string;

  @IsUUID() @IsNotEmpty()
  intoBranchId: string;

  @IsString() @IsOptional()
  strategy?: string;

  @IsString() @IsOptional()
  message?: string;
}
