import { Controller, Get, Param } from '@nestjs/common';
import { WorkbenchService } from './workbench.service';

@Controller('novels')
export class WorkbenchController {
  constructor(private readonly workbenchService: WorkbenchService) {}

  @Get(':novelId/workbench-context')
  getContext(@Param('novelId') novelId: string) {
    return this.workbenchService.getWorkbenchContext(novelId);
  }
}
