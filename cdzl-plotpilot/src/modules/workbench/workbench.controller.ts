import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkbenchService } from './workbench.service';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class WorkbenchController {
  constructor(private readonly workbenchService: WorkbenchService) {}

  @Get(':novelId/workbench-context')
  getContext(@Param('novelId') novelId: string) {
    return this.workbenchService.getWorkbenchContext(novelId);
  }
}
