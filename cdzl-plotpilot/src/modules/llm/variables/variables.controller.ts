import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { VariablesService } from './variables.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';

@Controller('variables')
@UseGuards(JwtAuthGuard)
export class VariablesController {
  constructor(private readonly variablesService: VariablesService) {}

  @Get()
  async findAll() {
    return this.variablesService.findAll();
  }

  @Get(':name')
  async findOne(@Param('name') name: string) {
    return this.variablesService.findOne(name);
  }

  @Post(':name')
  async createOrUpdate(
    @Param('name') name: string,
    @Body() data: any,
  ) {
    return this.variablesService.createOrUpdate(name, data);
  }

  @Delete(':name')
  async remove(@Param('name') name: string) {
    await this.variablesService.remove(name);
    return { message: `Variable "${name}" deleted` };
  }
}
