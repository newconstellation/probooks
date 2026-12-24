import { forwardRef, Module } from '@nestjs/common';
import { CreateStripeAccountLinkService } from './CreateStripeAccountLink';
import { CreateStripeAccountService } from './CreateStripeAccountService';
import { StripePaymentApplication } from './StripePaymentApplication';
import { ExchangeStripeOAuthTokenService } from './ExchangeStripeOauthToken';
import { SeedStripeAccountsOnOAuthGrantedSubscriber } from './subscribers/SeedStripeAccounts';
import { StripeWebhooksSubscriber } from './subscribers/StripeWebhooksSubscriber';
import { StripeIntegrationController } from './StripePayment.controller';
import { StripePaymentWebhooksController } from './StripePaymentWebhooks.controller';
import { StripePaymentService } from './StripePaymentService';
import { GetStripeAuthorizationLinkService } from './GetStripeAuthorizationLink';
import { AccountsModule } from '../Accounts/Accounts.module';
import { CreatePaymentReceiveStripePayment } from './CreatePaymentReceivedStripePayment';
import { SaleInvoicesModule } from '../SaleInvoices/SaleInvoices.module';
import { PaymentsReceivedModule } from '../PaymentReceived/PaymentsReceived.module';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import {
  ConnectOwnStripeAccountService,
  RemoveStripeWebhookOnDeleteSubscriber,
} from './ConnectOwnStripeAccount';
import { StripeSecretCrypto } from './StripeSecretCrypto';
import { StripeCompanyWebhooksController } from './StripeCompanyWebhooks.controller';

@Module({
  imports: [
    TenancyModule,
    AccountsModule,
    PaymentsReceivedModule,
    forwardRef(() => SaleInvoicesModule),
  ],
  providers: [
    StripePaymentService,
    StripeSecretCrypto,
    GetStripeAuthorizationLinkService,
    CreateStripeAccountLinkService,
    CreateStripeAccountService,
    StripePaymentApplication,
    ExchangeStripeOAuthTokenService,
    CreatePaymentReceiveStripePayment,
    SeedStripeAccountsOnOAuthGrantedSubscriber,
    StripeWebhooksSubscriber,
    ConnectOwnStripeAccountService,
    RemoveStripeWebhookOnDeleteSubscriber,
  ],
  exports: [
    StripePaymentService,
    GetStripeAuthorizationLinkService,
    ConnectOwnStripeAccountService,
  ],
  controllers: [
    StripeIntegrationController,
    StripePaymentWebhooksController,
    StripeCompanyWebhooksController,
  ],
})
export class StripePaymentModule {}
