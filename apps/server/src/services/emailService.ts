import nodemailer, { type Transporter } from 'nodemailer';

export interface VerificationEmailPayload {
  to: string;
  displayName: string;
  token: string;
  verifyUrl: string;
}

export interface PasswordResetEmailPayload {
  to: string;
  displayName: string;
  token: string;
  resetUrl: string;
}

export interface NewLeadEmailPayload {
  to: string;
  storeName: string;
  authorName: string;
  message: string;
  contactEmail: string | null;
  shareEmail: boolean;
}

export interface EmailService {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
  sendNewLeadEmail(payload: NewLeadEmailPayload): Promise<void>;
}

export function createEmailService(env: NodeJS.ProcessEnv = process.env): EmailService {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim() || 'SaaS Town <noreply@saastown.local>';

  let transporter: Transporter | null = null;
  if (host) {
    const port = Number.parseInt(env.SMTP_PORT ?? '587', 10);
    const user = env.SMTP_USER?.trim();
    const pass = env.SMTP_PASS;
    transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure: port === 465,
      auth: user && pass ? { user, pass } : undefined,
    });
  }

  return {
    async sendVerificationEmail(payload) {
      const subject = 'Confirme seu e-mail no SaaS Town';
      const text = [
        `Ola, ${payload.displayName}!`,
        '',
        'Confirme seu e-mail para liberar o cadastro de lojas no SaaS Town:',
        payload.verifyUrl,
        '',
        `Token (dev): ${payload.token}`,
      ].join('\n');

      if (transporter) {
        await transporter.sendMail({ from, to: payload.to, subject, text });
        return;
      }

      console.info(`[email:dev] To: ${payload.to} | Subject: ${subject}\n${text}`);
    },

    async sendPasswordResetEmail(payload) {
      const subject = 'Redefina sua senha no SaaS Town';
      const text = [
        `Ola, ${payload.displayName}!`,
        '',
        'Use o link abaixo para criar uma nova senha:',
        payload.resetUrl,
        '',
        `Token (dev): ${payload.token}`,
      ].join('\n');

      if (transporter) {
        await transporter.sendMail({ from, to: payload.to, subject, text });
        return;
      }

      console.info(`[email:dev] To: ${payload.to} | Subject: ${subject}\n${text}`);
    },

    async sendNewLeadEmail(payload) {
      const subject = `Novo lead privado em ${payload.storeName} — SaaS Town`;
      const contactLine =
        payload.shareEmail && payload.contactEmail
          ? `E-mail para retorno (consentido): ${payload.contactEmail}`
          : 'E-mail nao compartilhado.';
      const text = [
        `Voce recebeu um novo lead privado na loja ${payload.storeName}.`,
        `Visitante: ${payload.authorName}`,
        contactLine,
        '',
        'Mensagem:',
        payload.message,
      ].join('\n');

      if (transporter) {
        await transporter.sendMail({ from, to: payload.to, subject, text });
        return;
      }

      console.info(`[email:dev] To: ${payload.to} | Subject: ${subject}\n${text}`);
    },
  };
}
