import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new JwtAuthGuard(reflector);
  });

  function createMockContext(handler: Function, classRef?: Function): ExecutionContext {
    return {
      getHandler: () => handler,
      getClass: () => classRef || handler,
      switchToHttp: () => ({
        getRequest: () => ({}),
        getResponse: () => ({}),
        getNext: () => jest.fn(),
      }),
    } as unknown as ExecutionContext;
  }

  describe('canActivate - public routes', () => {
    it('should allow access to @Public decorated methods', () => {
      const mockGetAllAndOverride = jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const context = createMockContext(class {});

      const result = guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockGetAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        expect.any(Function),
        expect.any(Function),
      ]);
    });

    it('should allow access to @Public decorated classes', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const handler = class {};
      const context = createMockContext(handler);
      expect(guard.canActivate(context)).toBe(true);
    });
  });

  // NOTE: non-public routes test requires full NestJS testing module
  // with JwtStrategy + PassportModule registration.
  // The guard's super.canActivate() triggers passport which
  // needs JwtStrategy to be registered first.

  describe('reflector integration', () => {
    it('should check both handler and class for IS_PUBLIC_KEY', () => {
      const spy = jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

      const handler = jest.fn();
      const context = createMockContext(handler);
      const result = guard.canActivate(context);

      expect(result).toBe(true);
      expect(spy).toHaveBeenCalledWith(IS_PUBLIC_KEY, [handler, handler]);
    });
  });
});
