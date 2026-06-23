import { IsArray, IsNotEmpty, IsUUID, IsInt, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ReorderItem {
  @IsUUID()
  @IsNotEmpty()
  id: string;

  @IsInt()
  @Min(0)
  sort_order: number;
}

export class ReorderNodesDto {
  @IsArray()
  @IsNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ReorderItem)
  updates: ReorderItem[];
}
