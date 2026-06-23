import {
  IsString,
  IsOptional,
  IsUUID,
  IsNotEmpty,
} from 'class-validator';

export class CreateBranchDto {
  @IsUUID() @IsNotEmpty()
  novelId: string;

  @IsString() @IsNotEmpty()
  name: string;

  @IsUUID() @IsNotEmpty()
  headId: string;

  @IsUUID() @IsOptional()
  storylineId?: string;
}
