import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { BankingReconciliationApplication } from './BankingReconciliationApplication.service';
import { GetBankReconciliationsQueryDto } from './dtos/GetBankReconciliationsQuery.dto';
import { CreateBankReconciliationDto } from './dtos/CreateBankReconciliation.dto';
import { CreateBankReconciliationResponseDto } from './dtos/CreateBankReconciliationResponse.dto';
import { UpdateBankReconciliationDto } from './dtos/UpdateBankReconciliation.dto';
import { FinishBankReconciliationDto } from './dtos/FinishBankReconciliation.dto';
import { UndoBankReconciliationDto } from './dtos/UndoBankReconciliation.dto';
import {
  BankReconciliationDetailResponseDto,
  BankReconciliationsListResponseDto,
} from './dtos/BankReconciliationMeta.dto';

import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
@Controller('banking/reconciliations')
@ApiTags('Banking Reconciliation')
@ApiCommonHeaders()
export class BankingReconciliationController {
  constructor(private readonly application: BankingReconciliationApplication) {}

  @Get()
  @ApiOperation({ summary: 'Retrieve the bank account reconciliations.' })
  @ApiResponse({
    status: 200,
    description: 'Reconciliations retrieved successfully.',
    type: BankReconciliationsListResponseDto,
  })
  public getBankReconciliations(
    @Query() query: GetBankReconciliationsQueryDto,
  ) {
    return this.application.getBankReconciliations(query);
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Reconcile', AbilitySubject.Cashflow)
  @Post()
  @ApiOperation({ summary: 'Start a new bank reconciliation.' })
  @ApiResponse({
    status: 201,
    description: 'Reconciliation created successfully.',
    type: CreateBankReconciliationResponseDto,
  })
  public async createBankReconciliation(
    @Body() reconciliationDTO: CreateBankReconciliationDto,
  ): Promise<CreateBankReconciliationResponseDto> {
    const reconciliationId =
      await this.application.createBankReconciliation(reconciliationDTO);

    return { id: reconciliationId };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve the given bank reconciliation.' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Reconciliation retrieved successfully.',
    type: BankReconciliationDetailResponseDto,
  })
  public getBankReconciliation(@Param('id') reconciliationId: number) {
    return this.application.getBankReconciliation(reconciliationId);
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Reconcile', AbilitySubject.Cashflow)
  @Put(':id')
  @ApiOperation({ summary: 'Update the given bank reconciliation draft.' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Reconciliation updated successfully.',
    type: BankReconciliationDetailResponseDto,
  })
  public updateBankReconciliation(
    @Param('id') reconciliationId: number,
    @Body() reconciliationDTO: UpdateBankReconciliationDto,
  ) {
    return this.application.updateBankReconciliation(
      reconciliationId,
      reconciliationDTO,
    );
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Reconcile', AbilitySubject.Cashflow)
  @Post(':id/finish')
  @ApiOperation({ summary: 'Finish the given bank reconciliation.' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Reconciliation completed successfully.',
    type: BankReconciliationDetailResponseDto,
  })
  public finishBankReconciliation(
    @Param('id') reconciliationId: number,
    @Body() reconciliationDTO: FinishBankReconciliationDto,
  ) {
    return this.application.finishBankReconciliation(
      reconciliationId,
      reconciliationDTO,
    );
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Reconcile', AbilitySubject.Cashflow)
  @Post(':id/undo')
  @ApiOperation({ summary: 'Undo the given bank reconciliation.' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Reconciliation undone successfully.',
    type: BankReconciliationDetailResponseDto,
  })
  public undoBankReconciliation(
    @Param('id') reconciliationId: number,
    @Body() undoDTO: UndoBankReconciliationDto,
  ) {
    return this.application.undoBankReconciliation(reconciliationId, undoDTO);
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Reconcile', AbilitySubject.Cashflow)
  @Delete(':id')
  @ApiOperation({ summary: 'Delete the given draft/voided reconciliation.' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Reconciliation deleted successfully.',
  })
  public deleteBankReconciliation(@Param('id') reconciliationId: number) {
    return this.application.deleteBankReconciliation(reconciliationId);
  }
}
