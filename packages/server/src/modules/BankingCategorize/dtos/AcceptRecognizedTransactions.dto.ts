import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';

export class AcceptRecognizedTransactionsDto {
  @ApiPropertyOptional({
    description: 'Only accept recognized transactions of this bank account',
    example: 1,
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  accountId?: number;

  @ApiPropertyOptional({
    description: 'Only accept these uncategorized transactions',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  uncategorizedTransactionIds?: Array<number>;

  @ApiPropertyOptional({
    description: 'Transactions to leave out (e.g. ones that failed before)',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  skipIds?: Array<number>;

  @ApiPropertyOptional({
    description: 'Maximum number of transactions to accept in this call',
    example: 50,
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
