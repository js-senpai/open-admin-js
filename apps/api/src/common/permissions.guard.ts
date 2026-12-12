import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { REQUIRE_PERMISSION, REQUIRE_ROLE } from "./permission.decorator";
import { hasExactPermission } from "./permission-policy";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permission = this.reflector.getAllAndOverride<string>(REQUIRE_PERMISSION, [context.getHandler(), context.getClass()]);
    const role = this.reflector.getAllAndOverride<string>(REQUIRE_ROLE, [context.getHandler(), context.getClass()]);
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (role !== undefined && !user?.roles?.includes(role)) throw new ForbiddenException({ message: "Missing role", code: "ROLE_DENIED" });
    if (permission !== undefined && !hasExactPermission(user?.permissions, permission)) {
      throw new ForbiddenException({ message: "Missing permission", code: "PERMISSION_DENIED", details: { permission } });
    }
    return true;
  }
}
