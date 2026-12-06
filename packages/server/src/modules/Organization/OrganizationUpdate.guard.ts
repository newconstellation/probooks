import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { getAbilityForRole } from '@/modules/Roles/TenantAbilities';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { PreferencesAction } from '@/modules/Settings/Settings.types';

/**
 * Guards the company settings update. The company owner may always update it,
 * including during onboarding before the company database is built. Anyone
 * else needs the "Preferences > Mutate" permission on their role.
 */
@Injectable()
export class OrganizationUpdateGuard implements CanActivate {
  constructor(
    private readonly cls: ClsService,

    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,

    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,
  ) {}

  async canActivate(_context: ExecutionContext): Promise<boolean> {
    const userId = this.cls.get<number>('userId');
    const organizationId = this.cls.get<string>('organizationId');

    const tenant = await this.tenantModel.query().findOne({ organizationId });
    const membership = tenant
      ? await this.userTenantModel
          .query()
          .findOne({ userId, tenantId: tenant.id })
      : null;

    if (membership?.role === 'owner') {
      return true;
    }
    const tenantUser = await this.tenantUserModel()
      .query()
      .findOne('systemUserId', userId)
      .withGraphFetched('role.permissions');

    const ability = tenantUser?.role
      ? getAbilityForRole(tenantUser.role)
      : null;

    if (!ability?.can(PreferencesAction.Mutate, AbilitySubject.Preferences)) {
      throw new ForbiddenException(
        'You do not have permission to change the company settings.',
      );
    }
    return true;
  }
}
