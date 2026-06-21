import { IsString, IsOptional, IsUUID, IsNumber, Min, Max, IsNotEmpty } from 'class-validator';

export class CreateTripleDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() subject: string;
  @IsString() @IsNotEmpty() predicate: string;
  @IsString() @IsNotEmpty() object: string;
  @IsNumber() @Min(0) @Max(1) @IsOptional() confidence?: number;
  @IsString() @IsOptional() source?: string;
}

export class UpdateTripleDto {
  @IsString() @IsOptional() subject?: string;
  @IsString() @IsOptional() predicate?: string;
  @IsString() @IsOptional() object?: string;
  @IsNumber() @Min(0) @Max(1) @IsOptional() confidence?: number;
  @IsString() @IsOptional() source?: string;
  @IsString() @IsOptional() status?: string;
}
