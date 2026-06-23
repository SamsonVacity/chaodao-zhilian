import { Controller, Get, Param } from '@nestjs/common';
import { TaxonomyService } from './taxonomy.service';

@Controller('api/v1/plot/taxonomy')
export class TaxonomyController {
  constructor(private readonly taxonomyService: TaxonomyService) {}

  @Get('bundles/:bundleId')
  getBundle(@Param('bundleId') bundleId: string) {
    return this.taxonomyService.getBuiltinBundle(bundleId);
  }

  @Get('opening-profiles/:profileId')
  getOpeningProfile(@Param('profileId') profileId: string) {
    return this.taxonomyService.getOpeningProfiles(profileId);
  }
}
