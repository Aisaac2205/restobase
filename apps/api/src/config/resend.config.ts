import { registerAs } from '@nestjs/config';

export interface ResendConfig {
  apiKey: string;
  from: string;
  appUrl: string;
  isConfigured: boolean;
}

export default registerAs('resend', (): ResendConfig => {
  const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
  const from = (process.env.RESEND_FROM ?? '').trim();
  const rawAppUrl = (process.env.APP_URL ?? process.env.BETTER_AUTH_URL ?? '').trim();
  const appUrl = rawAppUrl.replace(/\/+$/, '');

  return {
    apiKey,
    from,
    appUrl,
    isConfigured: apiKey.length > 0 && from.length > 0,
  };
});
