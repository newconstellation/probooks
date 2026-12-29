import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MAIL_PORTS } from '../constants';

const isFilled = (_: unknown, value: unknown) => !!value;

export class SaveMailSettingsDto {
  @ApiProperty({
    description: 'The address this company sends from.',
    example: 'billing@example.com',
  })
  @IsEmail()
  @MaxLength(255)
  fromAddress: string;

  @ApiProperty({
    description: 'The sender name. Leave out to use the company name.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fromName?: string;

  @ApiProperty({ example: 'smtp.gmail.com' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @Matches(/^[a-z0-9.-]+$/i)
  smtpHost: string;

  @ApiProperty({ example: 587, enum: MAIL_PORTS })
  @IsIn(MAIL_PORTS)
  smtpPort: number;

  @ApiProperty({
    description: 'The sign-in name, when it is not the sending address.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  smtpUsername?: string;

  @ApiProperty({
    description: 'The mail password. Leave out to keep the saved one.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  password?: string;

  @ApiProperty({
    description: 'Gets a blind copy of every email sent to clients.',
    required: false,
  })
  @ValidateIf((o) => isFilled(o, o.copyTo))
  @IsEmail()
  @MaxLength(255)
  copyTo?: string;

  @ApiProperty({
    description: 'Closes the default message of every email to clients.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  signature?: string;
}

export class MailSettingsResponseDto {
  @ApiProperty({ description: 'Whether this company has its own email set up' })
  connected: boolean;

  @ApiProperty()
  fromAddress: string;

  @ApiProperty()
  fromName: string;

  @ApiProperty()
  smtpHost: string;

  @ApiProperty()
  smtpPort: number;

  @ApiProperty()
  smtpUsername: string;

  @ApiProperty()
  copyTo: string;

  @ApiProperty()
  signature: string;
}

export class SendTestMailResponseDto {
  @ApiProperty({ description: 'Where the test email went' })
  sentTo: string;
}
