import { Inject, Injectable } from '@nestjs/common';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { WorkspaceDto } from '../dtos/WorkspaceResponse.dto';
import { WorkspaceTransformer } from '../transformers/WorkspaceTransformer';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { PublicFileUrl } from '@/modules/Attachments/PublicFileUrl';
import { WorkspacesFinancialsService } from './WorkspacesFinancials.service';
import { OrgFinancialTotalsMap } from '@/modules/Analytics/Analytics.constants';

@Injectable()
export class GetWorkspacesService {
  constructor(
    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    private readonly transformer: TransformerInjectable,

    private readonly publicFileUrl: PublicFileUrl,

    private readonly workspacesFinancials: WorkspacesFinancialsService,
  ) {}

  /**
   * Returns all workspaces (organizations) the given user belongs to,
   * including their metadata, build status, and financial data.
   * @param includeInactive - Whether to include inactive workspaces (default: false)
   * @param currentOrganizationId - Current org ID to sort first (only when includeInactive is false)
   */
  async getWorkspaces(
    userId: number,
    includeInactive: boolean = false,
    currentOrganizationId?: string,
  ): Promise<WorkspaceDto[]> {
    const memberships = await this.userTenantModel
      .query()
      .where('userId', userId)
      .withGraphFetched('tenant.metadata');

    // Get user's default tenant ID
    const user = await this.systemUserModel
      .query()
      .select('defaultTenantId')
      .where('id', userId)
      .first();

    const defaultTenantId = user?.defaultTenantId;

    // Links to the workspace logos.
    const logoUris: Record<string, string> = {};
    memberships
      .filter((m) => m.tenant?.metadata?.logoKey)
      .forEach((membership) => {
        logoUris[membership.tenant.organizationId] =
          this.publicFileUrl.getLogoUrl(membership.tenant.metadata.logoKey);
      });

    // Compute the financial totals (assets/liabilities) of the ready organizations.
    const financialTotals = await this.getFinancialTotals(memberships);

    return this.transformer.transform(memberships, new WorkspaceTransformer(), {
      defaultTenantId,
      includeInactive,
      currentOrganizationId,
      logoUris,
      financialTotals,
    });
  }

  /**
   * Computes the financial totals of the ready organizations.
   * @param {UserTenant[]} memberships
   * @returns {Promise<OrgFinancialTotalsMap>}
   */
  private async getFinancialTotals(
    memberships: UserTenant[],
  ): Promise<OrgFinancialTotalsMap> {
    const organizationIds = memberships
      .map((membership) => membership.tenant)
      .filter(
        (tenant) =>
          tenant &&
          tenant.isReady &&
          !tenant.isBuildRunning &&
          !tenant.isDeleting &&
          tenant.isActive,
      )
      .map((tenant) => tenant.organizationId);

    if (organizationIds.length === 0) {
      return new Map();
    }
    return this.workspacesFinancials.getTotals(organizationIds);
  }
}
