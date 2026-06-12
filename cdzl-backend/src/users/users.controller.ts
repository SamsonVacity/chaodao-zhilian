import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from './entities/user.entity';
import { PaginationDto, paginate, PaginatedResult } from '../common/dto/pagination.dto';

class UpdateUserDto {
  nickname?: string;
  avatar?: string;
  role?: UserRole;
  isActive?: boolean;
}

class CreateUserDto {
  username: string;
  email: string;
  password: string;
  role?: UserRole;
  nickname?: string;
}

@ApiTags('用户管理')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class UsersController {
  constructor(private usersService: UsersService) {}

  private requireAdmin(user: any) {
    if (!user || user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('仅管理员可执行此操作');
    }
  }

  @Get()
  @ApiOperation({ summary: '获取用户列表（管理员）' })
  @ApiQuery({ name: 'keyword', required: false, description: '搜索关键词（用户名/邮箱/昵称）' })
  @ApiQuery({ name: 'role', required: false, enum: UserRole })
  @ApiQuery({ name: 'isActive', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async findAll(
    @Query() pagination: PaginationDto,
    @Query('keyword') keyword?: string,
    @Query('role') role?: UserRole,
    @Query('isActive') isActive?: string,
    @CurrentUser() currentUser?: any,
  ): Promise<PaginatedResult<any>> {
    this.requireAdmin(currentUser);

    const { page = 1, limit = 20 } = pagination;
    const isActiveBool = isActive === 'true' ? true : isActive === 'false' ? false : undefined;

    const result = await this.usersService.findUsers({
      keyword,
      role,
      isActive: isActiveBool,
      page,
      limit,
    });

    return paginate(result.items, result.total, page, limit);
  }

  @Post()
  @ApiOperation({ summary: '创建用户（管理员）' })
  async createUser(
    @Body() dto: CreateUserDto,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);
    const user = await this.usersService.create(dto as any);
    const { password, refreshToken, ...safeUser } = user as any;
    return safeUser;
  }

  @Get(':id')
  @ApiOperation({ summary: '获取用户信息' })
  async getUser(
    @Param('id') id: string,
    @CurrentUser() currentUser?: any,
  ) {
    // Admin can see anyone; users can see themselves
    if (currentUser?.role !== UserRole.ADMIN && currentUser?.id !== id) {
      throw new ForbiddenException('无权查看其他用户信息');
    }

    const user = await this.usersService.findById(id);
    if (!user) {
      throw new ForbiddenException('用户不存在');
    }

    const { password, refreshToken, ...safeUser } = user as any;
    return safeUser;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新用户信息（管理员）' })
  async updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);

    const user = await this.usersService.update(id, dto);
    const { password, refreshToken, ...safeUser } = user as any;
    return safeUser;
  }

  @Patch(':id/role')
  @ApiOperation({ summary: '更新用户角色（管理员）' })
  async updateRole(
    @Param('id') id: string,
    @Body('role') role: UserRole,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);
    return this.usersService.update(id, { role } as any);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户（管理员）' })
  async toggleStatus(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);
    return this.usersService.update(id, { isActive } as any);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除用户（管理员）' })
  async deleteUser(
    @Param('id') id: string,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);

    if (currentUser.id === id) {
      throw new ForbiddenException('不能删除自己');
    }

    await this.usersService.remove(id);
    return { message: '用户已删除' };
  }
}
