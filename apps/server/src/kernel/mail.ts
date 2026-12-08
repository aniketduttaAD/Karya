import { createTransport } from 'nodemailer';
import { mail } from './config.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export function mailer() {
  const config = mail();
  // without SMTP the job fails and retries, so no message is silently dropped
  const transport = config.host
    ? createTransport({
        host: config.host,
        port: config.port,
        ...(config.user ? { auth: { user: config.user, pass: config.password ?? '' } } : {}),
      })
    : undefined;
  return async (message: Mail) => {
    if (!transport) throw new Error('SMTP_HOST is not set');
    await transport.sendMail({ from: config.from, ...message });
  };
}
