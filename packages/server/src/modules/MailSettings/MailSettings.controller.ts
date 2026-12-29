import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { CompanyMailer } from './CompanyMailer.service';
import {
  MailSettingsResponseDto,
  SaveMailSettingsDto,
  SendTestMailResponseDto,
} from './dtos/MailSettings.dto';
import { MailSettingsService } from './MailSettings.service';

@Controller('mail-settings')
@ApiTags('Mail Settings')
@UseGuards(AuthorizationGuard, PermissionGuard)
export class MailSettingsController {
  constructor(
    private readonly mailSettings: MailSettingsService,
    private readonly companyMailer: CompanyMailer,
  ) {}

  @Get()
  @RequirePermission('Mutate', AbilitySubject.Preferences)
  @ApiOperation({ summary: "Get the company's email settings" })
  @ApiResponse({ status: 200, type: MailSettingsResponseDto })
  public getSettings(): Promise<MailSettingsResponseDto> {
    return this.mailSettings.getSettings();
  }

  @Put()
  @RequirePermission('Mutate', AbilitySubject.Preferences)
  @ApiOperation({ summary: "Check and save the company's email settings" })
  @ApiBody({ type: SaveMailSettingsDto })
  @ApiResponse({ status: 200, type: MailSettingsResponseDto })
  public async saveSettings(
    @Body() body: SaveMailSettingsDto,
  ): Promise<MailSettingsResponseDto> {
    await this.mailSettings.save(body);

    return this.mailSettings.getSettings();
  }

  @Delete()
  @RequirePermission('Mutate', AbilitySubject.Preferences)
  @ApiOperation({ summary: "Disconnect the company's email account" })
  @ApiResponse({ status: 200 })
  public async removeSettings(): Promise<void> {
    await this.mailSettings.remove();
  }

  @Post('test')
  @RequirePermission('Mutate', AbilitySubject.Preferences)
  @ApiOperation({ summary: 'Send a test email with the saved settings' })
  @ApiResponse({ status: 201, type: SendTestMailResponseDto })
  public async sendTest(): Promise<SendTestMailResponseDto> {
    return { sentTo: await this.companyMailer.sendTest() };
  }
}
