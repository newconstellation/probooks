import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { PlaidApplication } from './PlaidApplication';
import { PlaidItemDto } from './dtos/PlaidItem.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireSubscriptionFeature } from '@/modules/Subscription/decorators/RequireSubscriptionFeature.decorator';
import { SubscriptionFeature } from '@/modules/Subscription/SubscriptionFeatures';

import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
@Controller('banking/plaid')
@ApiTags('Banking Plaid')
@RequireSubscriptionFeature(SubscriptionFeature.BankFeeds)
export class BankingPlaidController {
  constructor(private readonly plaidApplication: PlaidApplication) {}

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Create', AbilitySubject.Cashflow)
  @Post('link-token')
  @ApiOperation({ summary: 'Get Plaid link token' })
  getLinkToken() {
    return this.plaidApplication.getLinkToken();
  }

  @UseGuards(AuthorizationGuard, PermissionGuard)
  @RequirePermission('Create', AbilitySubject.Cashflow)
  @Post('exchange-token')
  @ApiOperation({ summary: 'Exchange Plaid access token' })
  exchangeToken(@Body() itemDTO: PlaidItemDto) {
    return this.plaidApplication.exchangeToken(itemDTO);
  }
}
