import { PdfPages } from './PdfPages.service';
import { Module } from '@nestjs/common';
import { ChromiumlyHtmlConvert } from './ChromiumlyHtmlConvert.service';
import { ChromiumlyTenancy } from './ChromiumlyTenancy.service';

@Module({
  providers: [PdfPages, ChromiumlyHtmlConvert, ChromiumlyTenancy],
  exports: [PdfPages, ChromiumlyHtmlConvert, ChromiumlyTenancy],
})
export class ChromiumlyTenancyModule {}
