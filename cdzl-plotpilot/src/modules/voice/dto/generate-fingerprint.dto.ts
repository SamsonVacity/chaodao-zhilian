import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

export class GenerateFingerprintDto {
  @IsString()
  @IsOptional()
  fingerprinterVersion?: string;

  @IsString()
  @IsOptional()
  sampleIds?: string;
}
