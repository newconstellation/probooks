import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';
import { parseBoolean } from '@/utils/parse-boolean';
import {
  JOB_STATUSES,
  JobStatus,
  LABOR_ENTRY_TYPES,
  LaborEntryType,
} from '../constants';

export class CommandJobDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ description: 'Job name', example: 'Kitchen remodel' })
  name: string;

  @ToNumber()
  @IsInt()
  @ApiProperty({ description: 'The client (customer) the job is for' })
  clientId: number;

  @IsOptional()
  @IsIn(JOB_STATUSES)
  @ApiProperty({ enum: JOB_STATUSES, required: false })
  status?: JobStatus;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Billable rate per hour', required: false })
  hourlyRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Billable rate per day', required: false })
  dayRate?: number | null;

  @IsOptional()
  @Transform(({ value }) => parseBoolean(value, false))
  @IsBoolean()
  @ApiProperty({ description: 'Whether overtime is billed', required: false })
  overtimeBillable?: boolean;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'Overtime rate per hour. Defaults to 1.5x the hourly rate.',
    required: false,
  })
  overtimeRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Billable rate per week', required: false })
  weekRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Per diem rate per day', required: false })
  perDiemRate?: number | null;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'Double time rate per hour. Defaults to 2x the hourly rate.',
    required: false,
  })
  doubleTimeRate?: number | null;

  @IsOptional()
  @IsDateString()
  @ApiProperty({ required: false })
  deadline?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @ApiProperty({ required: false })
  notes?: string | null;
}

export class CreateJobDto extends CommandJobDto {}
export class EditJobDto extends CommandJobDto {}

export class GetJobsQueryDto {
  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({ required: false })
  clientId?: number;

  @IsOptional()
  @IsIn(JOB_STATUSES)
  @ApiProperty({ enum: JOB_STATUSES, required: false })
  status?: JobStatus;
}

export class CommandLaborEntryDto {
  @IsDateString()
  @ApiProperty({ example: '2026-11-21' })
  date: string;

  @IsIn(LABOR_ENTRY_TYPES)
  @ApiProperty({ enum: LABOR_ENTRY_TYPES })
  entryType: LaborEntryType;

  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'Regular hours, or days/weeks for a day or week rate entry',
  })
  quantity: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Overtime hours', required: false })
  overtimeHours?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: "Rate for this entry. Defaults to the job's rate.",
    required: false,
  })
  rate?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: "Overtime rate. Defaults to the job's overtime rate.",
    required: false,
  })
  overtimeRate?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Double time hours', required: false })
  doubleTimeHours?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: "Double time rate. Defaults to the job's double time rate.",
    required: false,
  })
  doubleTimeRate?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({ description: 'Per diem days', required: false })
  perDiemDays?: number;

  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: "Per diem rate. Defaults to the job's per diem rate.",
    required: false,
  })
  perDiemRate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @ApiProperty({ required: false })
  description?: string | null;
}

export class InvoiceDetailsDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ description: 'Invoice number', required: false })
  invoiceNo?: string;

  @IsOptional()
  @IsDateString()
  @ApiProperty({ required: false })
  invoiceDate?: string;

  @IsOptional()
  @IsDateString()
  @ApiProperty({ required: false })
  dueDate?: string;
}

export class CreateLaborEntryDto extends CommandLaborEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @ApiProperty({
    description:
      'A unique id the client app gives the entry (ProBooks mobile). Sending the same id again returns the entry created the first time.',
    required: false,
  })
  clientRef?: string;
}

export class InvoiceJobDto {
  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description:
      "An open invoice of the job's client to add the lines to. Leave empty to create a new draft invoice.",
    required: false,
  })
  invoiceId?: number;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @ApiProperty({
    description:
      'Only bill these labor entries. When neither laborEntryIds nor expenseIds is given, all unbilled labor and expenses are billed.',
    required: false,
    type: [Number],
  })
  laborEntryIds?: number[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @ApiProperty({
    description: 'Only bill these reimbursable expenses.',
    required: false,
    type: [Number],
  })
  expenseIds?: number[];
}
export class EditLaborEntryDto extends CommandLaborEntryDto {}
