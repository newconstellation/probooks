import { ToNumber } from '@/common/decorators/Validators';
import { DiscountType } from '@/common/types/Discount';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ItemLinkDto } from '@/modules/Items/dtos/ItemLink.dto';

export class ItemEntryBatchDto {
  @IsNotEmpty()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'The id of the batch',
    example: 1,
  })
  batchId: number;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The quantity allocated from the batch',
    example: 5,
  })
  quantity: number;
}

export class ItemEntryDto {
  @IsInt()
  @IsOptional()
  @ApiProperty({
    description: 'The index of the item entry',
    example: 1,
  })
  index: number;

  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The id of the item',
    example: 1,
  })
  itemId: number;

  @ApiProperty({
    description: 'The nested item summary',
    type: ItemLinkDto,
    required: false,
  })
  item?: ItemLinkDto;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @ApiProperty({
    description: 'The rate of the item entry',
    example: 1,
  })
  rate: number;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @ApiProperty({
    description: 'The quantity of the item entry',
    example: 1,
  })
  quantity: number;

  @IsOptional()
  @IsNotEmpty()
  @IsNumber()
  @ToNumber()
  @ApiProperty({
    description: 'The discount of the item entry',
    example: 1,
  })
  discount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  @ApiProperty({
    description: 'The type of the discount',
    example: DiscountType.Percentage,
  })
  discountType?: DiscountType = DiscountType.Percentage;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'The description of the item entry',
    example: 'This is a description',
  })
  description?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  @ApiProperty({
    description: 'The date the work of the item entry was done',
    example: '2026-01-15',
    required: false,
    nullable: true,
    type: String,
  })
  serviceDate?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  @ApiProperty({
    description: 'The time the work of the item entry started',
    example: '06:00',
    required: false,
    nullable: true,
    type: String,
  })
  workStart?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  @ApiProperty({
    description:
      'The time the work ended, on the next day when not after the start',
    example: '02:00',
    required: false,
    nullable: true,
    type: String,
  })
  workEnd?: string | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The day rate, covering the hours before overtime',
    example: 800,
    required: false,
    nullable: true,
    type: Number,
  })
  dayRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The hours after which overtime starts',
    example: 10,
    required: false,
    nullable: true,
    type: Number,
  })
  overtimeAfter?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The overtime rate per hour, 1.5x the base hour when empty',
    example: 120,
    required: false,
    nullable: true,
    type: Number,
  })
  overtimeRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The hours after which double time starts',
    example: 14,
    required: false,
    nullable: true,
    type: Number,
  })
  doubleTimeAfter?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The double time rate per hour, 2x the base hour when empty',
    example: 160,
    required: false,
    nullable: true,
    type: Number,
  })
  doubleTimeRate?: number | null;

  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    description: 'The tax code of the item entry',
    example: '123456',
  })
  taxCode?: string;

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The tax rate id of the item entry',
    example: 1,
  })
  taxRateId?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The warehouse id of the item entry',
    example: 1,
  })
  warehouseId?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'The batch id of the item entry',
    example: 1,
    required: false,
  })
  batchId?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemEntryBatchDto)
  @ApiProperty({
    description: 'The batch allocations of the item entry',
    type: [ItemEntryBatchDto],
    required: false,
  })
  batches?: ItemEntryBatchDto[];

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The project id of the item entry',
    example: 1,
  })
  projectId?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The project ref id of the item entry',
    example: 1,
  })
  projectRefId?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @IsIn(['TASK', 'BILL', 'EXPENSE'])
  @ApiProperty({
    description: 'The project ref type of the item entry',
    example: 'TASK',
  })
  projectRefType?: string;

  @IsOptional()
  @IsNotEmpty()
  @IsNumber()
  @ApiProperty({
    description: 'The project ref invoiced amount of the item entry',
    example: 100,
  })
  projectRefInvoicedAmount?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The sell account id of the item entry',
    example: 1020,
  })
  sellAccountId?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The cost account id of the item entry',
    example: 1021,
  })
  costAccountId?: number;

  // Formatted fields from transformer
  @ApiProperty({
    description: 'Formatted service date of the item entry',
    example: '2026 Jan 15',
    required: false,
  })
  serviceDateFormatted?: string;

  @ApiProperty({
    description: 'Formatted hours worked of the item entry',
    example: '6:00 AM – 2:00 AM (20 hours)',
    required: false,
  })
  workHoursFormatted?: string;

  @ApiProperty({
    description: 'How the hours worked are billed, one text per rate',
    example: ['Day rate (10 hours): $800.00'],
    required: false,
    type: [String],
  })
  workRatesFormatted?: string[];

  @ApiProperty({
    description: 'The computed amount of the item entry (quantity * rate)',
    example: 100,
    required: false,
  })
  amount?: number;

  @ApiProperty({
    description: 'Formatted quantity of the item entry',
    example: '12',
    required: false,
  })
  quantityFormatted?: string;

  @ApiProperty({
    description: 'Formatted rate of the item entry',
    example: '$10.00',
    required: false,
  })
  rateFormatted?: string;

  @ApiProperty({
    description: 'Formatted discount amount of the item entry',
    example: '$2.00',
    required: false,
  })
  discountFormatted?: string;

  @ApiProperty({
    description: 'Formatted total of the item entry',
    example: '$118.00',
    required: false,
  })
  totalFormatted?: string;
}
