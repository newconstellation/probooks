import { CreateWorkspaceService } from './CreateWorkspace.service';
import { WorkspacesError } from '../Workspaces.constants';

describe('CreateWorkspaceService', () => {
  const buildService = (ownedMembership: unknown) => {
    const findOne = jest.fn().mockResolvedValue(ownedMembership);
    const userTenantModel = { query: () => ({ findOne }) } as any;
    const systemKnex = {
      transaction: jest.fn().mockRejectedValue(new Error('reached build')),
    } as any;
    const service = new CreateWorkspaceService(
      userTenantModel,
      systemKnex,
      {} as any,
      { emitAsync: jest.fn() } as any,
      { add: jest.fn() } as any,
    );
    return { service, findOne, systemKnex };
  };

  it('refuses to create a company for a user who owns none (invited member)', async () => {
    const { service, findOne, systemKnex } = buildService(undefined);

    await expect(
      service.createWorkspace(7, { name: 'Sneaky Co' } as any),
    ).rejects.toMatchObject({ errorType: WorkspacesError.NOT_WORKSPACE_OWNER });
    expect(findOne).toHaveBeenCalledWith({ userId: 7, role: 'owner' });
    expect(systemKnex.transaction).not.toHaveBeenCalled();
  });

  it('lets a company owner create another company', async () => {
    const { service, systemKnex } = buildService({ userId: 1, role: 'owner' });

    await expect(
      service.createWorkspace(1, { name: 'New Co' } as any),
    ).rejects.toThrow('reached build');
    expect(systemKnex.transaction).toHaveBeenCalled();
  });
});
