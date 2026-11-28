import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  EmailAttachment,
  EmailMessage,
  EmailProvider,
  EmailSendResult,
} from '../interfaces/email-provider.interface';
import {
  RESTOBASE_LOGO_BASE64,
  RESTOBASE_LOGO_CID,
  RESTOBASE_LOGO_FILENAME,
} from '../templates/brand-logo';

@Injectable()
export class ResendEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ResendEmailProvider.name);
  private readonly client: Resend | null;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = (this.configService.get<string>('resend.apiKey') ?? '').trim();
    this.from = (this.configService.get<string>('resend.from') ?? '').trim();

    if (apiKey && this.from) {
      this.client = new Resend(apiKey);
    } else {
      this.client = null;
      this.logger.log(
        'Resend email provider is not configured (set RESEND_API_KEY and RESEND_FROM to enable email notifications).',
      );
    }
  }

  isConfigured(): boolean {
    return this.client !== null && this.from.length > 0;
  }

  getFromAddress(): string | null {
    return this.from.length > 0 ? this.from : null;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.client || !this.from) {
      throw new Error(
        'Resend is not configured. Set RESEND_API_KEY and RESEND_FROM environment variables.',
      );
    }

    const attachments: EmailAttachment[] = [...(message.attachments ?? [])];
    if (
      message.html.includes(`cid:${RESTOBASE_LOGO_CID}`) &&
      !attachments.some((item) => item.contentId === RESTOBASE_LOGO_CID)
    ) {
      attachments.push({
        filename: RESTOBASE_LOGO_FILENAME,
        content: RESTOBASE_LOGO_BASE64,
        contentType: 'image/png',
        contentId: RESTOBASE_LOGO_CID,
      });
    }

    const { data, error } = await this.client.emails.send({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    if (error) {
      throw new Error(`Resend API error: ${error.message}`);
    }

    return { id: data?.id ?? '' };
  }
}
