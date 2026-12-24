import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ConnectOwnStripeAccountBodyDto {
  @ApiProperty({
    description:
      "This company's Stripe secret key. Leave out to use the server's Stripe account.",
    example: 'sk_live_xxx',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  secretKey?: string;

  @ApiProperty({
    description: "This company's Stripe publishable key.",
    example: 'pk_live_xxx',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  publishableKey?: string;
}
