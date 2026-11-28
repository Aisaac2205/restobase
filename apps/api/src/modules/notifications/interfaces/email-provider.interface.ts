export interface EmailAttachment {
  filename: string;
  content: string;
  contentType?: string;
  contentId?: string;
}

export interface EmailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}

export interface EmailSendResult {
  id: string;
}

export interface EmailProvider {
  isConfigured(): boolean;
  getFromAddress(): string | null;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
