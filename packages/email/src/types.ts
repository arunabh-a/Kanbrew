export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string | string[];
}

export interface SendEmailResult {
  success: true;
  id: string | undefined;
}

export interface RenderedEmail {
  html: string;
  text: string;
}
