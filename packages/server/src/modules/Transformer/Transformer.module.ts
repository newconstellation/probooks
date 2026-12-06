import { Global, Module } from '@nestjs/common';
import { TransformerInjectable } from './TransformerInjectable.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { PublicFileUrl } from '../Attachments/PublicFileUrl';

@Global()
@Module({
  providers: [TransformerInjectable, PublicFileUrl],
  exports: [TransformerInjectable],
  imports: [TenancyModule],
})
export class TransformerModule {}
