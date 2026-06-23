import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { VariablesService, VariableContext } from './variables.service';

@Controller('variables')
export class VariablesController {
  constructor(private readonly variablesService: VariablesService) {}

  @Get()
  async findAll(@CurrentUser('id') uid: string) {
    return this.variablesService.findAll(uid);
  }

  @Get('by-scope')
  async getByScope(@CurrentUser('id') uid: string) {
    return this.variablesService.getVariablesByScope(uid);
  }

  @Get(':name')
  async findOne(@Param('name') name: string, @CurrentUser('id') uid: string) {
    return this.variablesService.findOne(uid, name);
  }

  @Post(':name')
  async createOrUpdate(
    @Param('name') name: string,
    @Body() data: any,
    @CurrentUser('id') uid: string,
  ) {
    return this.variablesService.createOrUpdate(uid, name, data);
  }

  @Delete(':name')
  async remove(@Param('name') name: string, @CurrentUser('id') uid: string) {
    await this.variablesService.remove(uid, name);
    return { message: `Variable "${name}" deleted` };
  }

  // ======================== P1 补强 API ========================

  @Post('resolve')
  async resolveTemplate(@Body() body: { template: string; context?: VariableContext }, @CurrentUser('id') uid: string) {
    const resolved = await this.variablesService.resolveTemplate(uid, body.template, body.context || {});
    return { resolved };
  }

  @Post('resolve-batch')
  async resolveTemplates(@Body() body: { templates: Record<string, string>; context?: VariableContext }, @CurrentUser('id') uid: string) {
    const resolved = await this.variablesService.resolveTemplates(uid, body.templates, body.context || {});
    return { resolved };
  }

  @Post('validate')
  async validateTemplate(@Body() body: { template: string }, @CurrentUser('id') uid: string) {
    return this.variablesService.validateTemplate(uid, body.template);
  }

  @Post('extract-placeholders')
  extractPlaceholders(@Body() body: { template: string }) {
    return { placeholders: this.variablesService.extractPlaceholders(body.template) };
  }

  @Post('bulk-import')
  async bulkImport(@Body() body: { variables: any[] }, @CurrentUser('id') uid: string) {
    return this.variablesService.bulkImport(uid, body.variables || []);
  }

  @Get('export/all')
  async exportAll(@CurrentUser('id') uid: string) {
    return this.variablesService.exportAll(uid);
  }
}
