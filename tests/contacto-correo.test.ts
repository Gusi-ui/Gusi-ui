import { beforeEach, describe, expect, it, vi } from 'vitest';

// IONOS simulado: `worker-mailer` abre sockets de Cloudflare que no existen en Node.
const ionos = vi.hoisted(() => ({ connect: vi.fn(), send: vi.fn(), close: vi.fn() }));
vi.mock('worker-mailer', () => ({ WorkerMailer: { connect: ionos.connect } }));

import worker from '../worker/src/index';
import { sendMail, type Mail } from '../worker/src/mail';

const SMTP = { SMTP_USER: 'info@alamia.es', SMTP_PASS: 'x' };
const aviso: Mail = { to: 'info@alamia.es', subject: 'Aviso', html: '<p>a</p>', fromName: 'Web' };
const cliente: Mail = {
  to: 'ana@example.com',
  subject: 'Gracias',
  html: '<p>b</p>',
  fromName: 'Web',
};

/** KV en memoria con lo que usa el Worker. */
const crearKv = () => {
  const datos = new Map<string, { valor: string; ttl?: number }>();
  return {
    datos,
    get: async (k: string) => JSON.parse(datos.get(k)?.valor ?? 'null'),
    put: async (k: string, valor: string, o?: { expirationTtl?: number }) => {
      datos.set(k, { valor, ttl: o?.expirationTtl });
    },
  };
};

/** Binding de Cloudflare que, como el real, solo admite info@alamia.es. */
const crearReserva = () => {
  const enviados: Array<Record<string, unknown>> = [];
  return {
    enviados,
    send: async (m: Record<string, unknown>) => {
      if (m.to !== 'info@alamia.es') throw new Error('E_RECIPIENT_NOT_ALLOWED');
      enviados.push(m);
      return { messageId: '1' };
    },
  };
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  ionos.send.mockReset().mockResolvedValue(undefined);
  ionos.close.mockReset().mockResolvedValue(undefined);
  ionos.connect.mockReset().mockResolvedValue({ send: ionos.send, close: ionos.close });
});

describe('sendMail', () => {
  it('no usa la reserva si IONOS funciona', async () => {
    const EMAIL = crearReserva();
    await sendMail({ ...SMTP, EMAIL }, aviso);
    expect(ionos.send).toHaveBeenCalledTimes(1);
    expect(EMAIL.enviados).toHaveLength(0);
  });

  it('envía por Cloudflare si IONOS no conecta', async () => {
    ionos.connect.mockRejectedValue(new Error('Socket timeout!'));
    const EMAIL = crearReserva();
    await sendMail(
      { ...SMTP, EMAIL, ENVIRONMENT: 'staging' },
      { ...aviso, replyTo: 'ana@example.com' }
    );
    expect(EMAIL.enviados).toEqual([
      {
        from: { name: 'Web', email: 'info@alamia.es' },
        to: 'info@alamia.es',
        replyTo: 'ana@example.com',
        subject: '[staging] Aviso',
        html: '<p>a</p>',
      },
    ]);
  });

  it('no repite por la reserva lo que IONOS ya entregó', async () => {
    ionos.send.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('cortado'));
    const EMAIL = crearReserva();
    await sendMail({ ...SMTP, EMAIL }, [aviso, { ...aviso, subject: 'Segundo' }]);
    expect(EMAIL.enviados.map((m) => m.subject)).toEqual(['Segundo']);
  });

  it('un cierre fallido tras entregar no provoca duplicados', async () => {
    ionos.close.mockRejectedValue(new Error('cierre'));
    const EMAIL = crearReserva();
    await sendMail({ ...SMTP, EMAIL }, aviso);
    expect(EMAIL.enviados).toHaveLength(0);
  });

  it('entrega el aviso interno aunque el del cliente falle, y lanza', async () => {
    ionos.connect.mockRejectedValue(new Error('Socket timeout!'));
    const EMAIL = crearReserva();
    await expect(sendMail({ ...SMTP, EMAIL }, [cliente, aviso])).rejects.toThrow();
    expect(EMAIL.enviados.map((m) => m.to)).toEqual(['info@alamia.es']);
  });

  it('sin reserva, lanza el error de IONOS', async () => {
    ionos.connect.mockRejectedValue(new Error('Socket timeout!'));
    await expect(sendMail(SMTP, aviso)).rejects.toThrow('Socket timeout!');
  });
});

describe('POST /api/contacto', () => {
  const enviar = (env: Record<string, unknown>, extra = {}) =>
    worker.fetch(
      new Request('https://alamia.es/api/contacto', {
        method: 'POST',
        headers: { Origin: 'https://alamia.es', 'CF-Connecting-IP': '203.0.113.7' },
        body: JSON.stringify({
          name: 'Ana Pérez',
          email: 'ana@example.com',
          service: 'web',
          message: 'Quiero una web nueva',
          ...extra,
        }),
      }),
      env,
      {}
    );
  const guardados = (kv: ReturnType<typeof crearKv>) =>
    [...kv.datos].filter(([k]) => k.startsWith('contacto:')).map(([, v]) => v);

  it('guarda el mensaje 90 días aunque fallen los dos envíos', async () => {
    ionos.connect.mockRejectedValue(new Error('Socket timeout!'));
    const kv = crearKv();
    const res = await enviar({ ...SMTP, REVIEWS_KV: kv });
    expect(res.status).toBe(500);
    expect(guardados(kv)).toHaveLength(1);
    expect(guardados(kv)[0].ttl).toBe(90 * 24 * 3600);
    expect(JSON.parse(guardados(kv)[0].valor)).toMatchObject({
      nombre: 'Ana Pérez',
      email: 'ana@example.com',
      servicio: 'web',
      mensaje: 'Quiero una web nueva',
    });
  });

  it('responde 200 si la reserva entrega el aviso', async () => {
    ionos.connect.mockRejectedValue(new Error('Socket timeout!'));
    const EMAIL = crearReserva();
    const res = await enviar({ ...SMTP, REVIEWS_KV: crearKv(), EMAIL });
    expect(res.status).toBe(200);
    expect(EMAIL.enviados).toHaveLength(1);
  });

  it('envía el correo aunque no se pueda guardar la copia', async () => {
    const kv = crearKv();
    kv.put = async () => {
      throw new Error('KV caído');
    };
    expect((await enviar({ ...SMTP, REVIEWS_KV: kv })).status).toBe(200);
    expect(ionos.send).toHaveBeenCalledTimes(1);
  });

  it('no guarda el spam que cae en el campo trampa', async () => {
    const kv = crearKv();
    await enviar({ ...SMTP, REVIEWS_KV: kv }, { _gotcha: 'bot' });
    expect(guardados(kv)).toHaveLength(0);
  });
});
