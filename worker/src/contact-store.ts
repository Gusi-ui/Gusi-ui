/**
 * Copia de cada mensaje del formulario en KV, para no perderlo si falla el
 * correo. Caduca sola (la política de privacidad fija un máximo de 12 meses).
 */

const DIAS_CONSERVACION = 90;

export type MensajeContacto = {
  nombre: string;
  email: string;
  servicio: string;
  mensaje: string;
};

type Kv = {
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};

/** No lanza: si KV falla, el correo debe intentarse igualmente. */
export const guardarMensajeContacto = async (
  kv: Kv | undefined,
  mensaje: MensajeContacto
): Promise<void> => {
  if (!kv) return;
  const fecha = new Date().toISOString();
  try {
    // La fecha en la clave ordena los mensajes en el panel de KV.
    await kv.put(
      `contacto:${fecha}:${crypto.randomUUID()}`,
      JSON.stringify({ fecha, ...mensaje }),
      { expirationTtl: DIAS_CONSERVACION * 24 * 3600 }
    );
  } catch (error) {
    console.error('[contacto] no se pudo guardar la copia', error);
  }
};
