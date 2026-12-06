import {
  Body,
  Controller,
  Delete,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { castArray, omit } from 'lodash';
import { BankingCategorizeApplication } from './BankingCategorize.application';
import { CategorizeBankTransactionRouteDto } from './dtos/CategorizeBankTransaction.dto';
import { AcceptRecognizedTransactionsDto } from './dtos/AcceptRecognizedTransactions.dto';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';

import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
@Controller('banking/categorize')
@ApiTags('Banking Categorization')
@ApiCommonHeaders()
export class BankingCategorizeController {
  constructor(
    private readonly bankingCategorizeApplication: BankingCategorizeApplication,
  ) {}

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Create', AbilitySubject.Cashflow)
  @Post()
  @ApiOperation({ summary: 'Categorize bank transactions.' })
  @ApiBody({ type: CategorizeBankTransactionRouteDto })
  @ApiResponse({
    status: 200,
    description: 'The bank transactions have been categorized successfully.',
  })
  public categorizeTransaction(
    @Body() body: CategorizeBankTransactionRouteDto,
  ) {
    return this.bankingCategorizeApplication.categorizeTransaction(
      castArray(body.uncategorizedTransactionIds),
      omit(body, 'uncategorizedTransactionIds'),
    );
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Create', AbilitySubject.Cashflow)
  @Post('/recognized/accept')
  @ApiOperation({
    summary:
      'Accept recognized bank transactions: categorize them with what their bank rule assigned.',
  })
  @ApiBody({ type: AcceptRecognizedTransactionsDto })
  @ApiResponse({
    status: 200,
    description:
      'Returns how many were accepted, which failed, and how many are left.',
  })
  public acceptRecognizedTransactions(
    @Body() body: AcceptRecognizedTransactionsDto,
  ) {
    return this.bankingCategorizeApplication.acceptRecognizedTransactions(body);
  }

  @Delete('/bulk')
  @ApiOperation({ summary: 'Uncategorize bank transactions in bulk.' })
  @ApiQuery({
    name: 'uncategorizedTransactionIds',
    required: true,
    type: [Number],
    isArray: true,
    description: 'Array of uncategorized transaction IDs to uncategorize',
  })
  @ApiResponse({
    status: 200,
    description: 'The bank transactions have been uncategorized successfully.',
  })
  public uncategorizeTransactionsBulk(
    @Query('uncategorizedTransactionIds')
    uncategorizedTransactionIds: number[] | number,
  ) {
    const ids = castArray(uncategorizedTransactionIds).map((id) => Number(id));
    return this.bankingCategorizeApplication.uncategorizeTransactionsBulk(ids);
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Create', AbilitySubject.Cashflow)
  @Delete('/:id')
  @ApiOperation({ summary: 'Uncategorize a bank transaction.' })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'Uncategorized transaction ID to uncategorize',
  })
  @ApiResponse({
    status: 200,
    description: 'The bank transaction has been uncategorized successfully.',
  })
  public uncategorizeTransaction(
    @Param('id') uncategorizedTransactionId: number,
  ) {
    return this.bankingCategorizeApplication.uncategorizeTransaction(
      Number(uncategorizedTransactionId),
    );
  }
}
