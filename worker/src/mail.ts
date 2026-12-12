/**
 * Envío de correo. Vía principal: SMTP del buzón de IONOS (info@alamia.es) con
 * TCP sockets de Cloudflare. Reserva: Cloudflare Email Sending (binding EMAIL),
 * porque desde diciembre de 2026 IONOS no acepta conexiones desde Workers.
 *
 * En el plan Free la reserva solo entrega a direcciones verificadas en la
 * cuenta (info@alamia.es): los correos a clientes siguen dependiendo de IONOS.
 *
 * IONOS solo acepta como remitente el buzón autenticado, así que el `from`
 * siempre es SMTP_USER; el nombre visible sí cambia según el correo.
 */

import { WorkerMailer } from 'worker-mailer';

type EmailBinding = {
  send(message: {
    from: { name: string; email: string };
    to: string;
    replyTo?: string;
    subject: string;
    html: string;
  }): Promise<unknown>;
};

export type MailEnv = {
  EMAIL?: EmailBinding;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  ENVIRONMENT?: string;
};

export type Mail = {
  to: string;
  subject: string;
  html: string;
  fromName: string;
  replyTo?: string;
};

export const isMailConfigured = (env: MailEnv): boolean => Boolean(env.SMTP_USER && env.SMTP_PASS);

type Credenciales = { username: string; password: string };

/** Envía en orden por una sola conexión. `alEntregar` se llama tras cada correo aceptado. */
const enviarPorIonos = async (
  env: MailEnv,
  credentials: Credenciales,
  mails: Mail[],
  alEntregar: () => void
): Promise<void> => {
  const port = Number(env.SMTP_PORT) || 465;
  const mailer = await WorkerMailer.connect({
    host: env.SMTP_HOST || 'smtp.ionos.es',
    port,
    // 465 = TLS directo; 587 = STARTTLS.
    secure: port === 465,
    startTls: port !== 465,
    credentials,
    authType: ['plain', 'login'],
    // Corto: quien rellena el formulario espera esto antes de pasar a la reserva.
    socketTimeoutMs: 5_000,
    responseTimeoutMs: 15_000,
  });

  try {
    for (const mail of mails) {
      await mailer.send({
        from: { name: mail.fromName, email: credentials.username },
        to: mail.to,
        reply: mail.replyTo,
        subject: mail.subject,
        html: mail.html,
      });
      alEntregar();
    }
  } finally {
    // Lo entregado ya está entregado: un cierre fallido no es un fallo de envío.
    await mailer.close().catch(() => {});
  }
};

/**
 * Envía uno o varios correos por IONOS y, si falla, los que falten por la
 * reserva de Cloudflare. Lanza si no hay configuración o si alguno no sale.
 */
export const sendMail = async (env: MailEnv, mails: Mail | Mail[]): Promise<void> => {
  if (!env.SMTP_USER || !env.SMTP_PASS) throw new Error('SMTP no configurado');
  const credentials = { username: env.SMTP_USER, password: env.SMTP_PASS };

  // Los correos de staging se distinguen en la bandeja de entrada.
  const prefijo = env.ENVIRONMENT === 'staging' ? '[staging] ' : '';
  const pendientes = (Array.isArray(mails) ? mails : [mails]).map((mail) => ({
    ...mail,
    subject: `${prefijo}${mail.subject}`,
  }));

  try {
    await enviarPorIonos(env, credentials, [...pendientes], () => pendientes.shift());
    return;
  } catch (error) {
    if (!env.EMAIL) throw error;
    console.error('[correo] IONOS ha fallado; se usa la reserva de Cloudflare', error);
  }

  let fallo: unknown;
  for (const mail of pendientes) {
    try {
      await env.EMAIL.send({
        from: { name: mail.fromName, email: credentials.username },
        to: mail.to,
        replyTo: mail.replyTo,
        subject: mail.subject,
        html: mail.html,
      });
    } catch (error) {
      // Se sigue con el resto: el aviso interno debe salir aunque falle el del cliente.
      console.error('[correo] la reserva de Cloudflare también ha fallado', error);
      fallo = error;
    }
  }
  if (fallo) throw fallo;
};
