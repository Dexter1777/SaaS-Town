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

export interface StoreDecisionEmailPayload {
  to: string;
  ownerName: string;
  storeName: string;
  decision: 'approved' | 'rejected';
  reason?: string;
}

export interface CommunityNotificationEmailPayload {
  to: string;
  displayName: string;
  subject: string;
  body: string;
  ctaUrl?: string;
  unsubscribeUrl: string;
  unsubscribeAllUrl?: string;
}

export interface EmailService {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
  sendNewLeadEmail(payload: NewLeadEmailPayload): Promise<void>;
  sendStoreDecisionEmail(payload: StoreDecisionEmailPayload): Promise<void>;
  sendCommunityNotificationEmail(payload: CommunityNotificationEmailPayload): Promise<void>;
}

export function createEmailService(env: NodeJS.ProcessEnv = process.env): EmailService {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim() || 'SaaS Town <noreply@saastown.local>';
  const isProduction = env.NODE_ENV === 'production';
  const allowConsoleEmail = env.ALLOW_CONSOLE_EMAIL === 'true';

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

  const deliver = async (to: string, subject: string, text: string): Promise<void> => {
    if (transporter) {
      await transporter.sendMail({ from, to, subject, text });
      return;
    }
    if (isProduction) {
      if (allowConsoleEmail) {
        // Modo beta sem SMTP: nao envia e-mail e nunca registra tokens ou corpo em log de producao
        console.info(`[email:beta-noop] Subject: ${subject}`);
        return;
      }
      throw new Error('SMTP_HOST nao configurado em producao; envio de e-mail recusado.');
    }
    console.info(`[email:dev] To: ${to} | Subject: ${subject}\n${text}`);
  };

  return {
    async sendVerificationEmail(payload) {
      const subject = 'Confirme seu e-mail no SaaS Town';
      const text = [
        `Ola, ${payload.displayName}!`,
        '',
        'Confirme seu e-mail para liberar o cadastro de lojas e voz no SaaS Town:',
        payload.verifyUrl,
        '',
        `Token (dev): ${payload.token}`,
      ].join('\n');

      await deliver(payload.to, subject, text);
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

      await deliver(payload.to, subject, text);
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

      await deliver(payload.to, subject, text);
    },

    async sendStoreDecisionEmail(payload) {
      const approved = payload.decision === 'approved';
      const subject = approved
        ? `Sua loja ${payload.storeName} foi aprovada — SaaS Town`
        : `Atualizacao sobre sua loja ${payload.storeName} — SaaS Town`;
      const text = approved
        ? [
            `Ola, ${payload.ownerName}!`,
            '',
            `Boa noticia: a loja "${payload.storeName}" foi aprovada e ja esta visivel no SaaS Town.`,
          ].join('\n')
        : [
            `Ola, ${payload.ownerName}!`,
            '',
            `A loja "${payload.storeName}" nao foi aprovada neste momento e o lote foi liberado.`,
            payload.reason ? `Motivo informado: ${payload.reason}` : '',
          ]
            .filter(Boolean)
            .join('\n');

      await deliver(payload.to, subject, text);
    },

    async sendCommunityNotificationEmail(payload) {
      const footerLines = [
        '---',
        `Para deixar de receber este tipo de e-mail: ${payload.unsubscribeUrl}`,
        payload.unsubscribeAllUrl
          ? `Para cancelar todos os e-mails de comunidade: ${payload.unsubscribeAllUrl}`
          : '',
      ].filter(Boolean);

      const text = [
        `Olá, ${payload.displayName}!`,
        '',
        payload.body,
        payload.ctaUrl ? `\nAcessar: ${payload.ctaUrl}` : '',
        '',
        ...footerLines,
      ]
        .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
        .join('\n');

      await deliver(payload.to, payload.subject, text);
    },
  };
}
