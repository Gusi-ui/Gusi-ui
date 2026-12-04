import { describe, it, expect } from 'vitest';
import { handleContexto, signSession, verifySession } from '../worker/src/contexto';

const PASSWORD = 'clave-de-prueba';
const PATH = 'contexto-test123';
const BASE = `https://alamia.es/${PATH}/`;

const memoryKv = (initial: Record<string, string> = {}) => {
  const store = new Map(Object.entries(initial));
  return {
    store,
    async get(key: string, type?: string) {
      const value = store.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  };
};

const DOCS = JSON.stringify([
  { slug: 'briefing', title: 'Briefing', content: 'Hola <script>alert(1)</script> & co', updated: '2026-12-04' },
  { slug: 'tono', title: 'Tono', content: 'Cercano', updated: '2026-12-04' },
]);

const makeEnv = (kvData: Record<string, string> = { 'contexto:docs': DOCS }) => ({
  CONTEXTO_PATH: PATH,
  CONTEXTO_PASSWORD: PASSWORD,
  REVIEWS_KV: memoryKv(kvData),
});

const call = (env: any, url: string, init?: RequestInit) => {
  const request = new Request(url, init);
  return handleContexto(request, env, new URL(url));
};

const login = (env: any, password: string, hash = '', ip = '1.2.3.4') =>
  call(env, BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': ip },
    body: new URLSearchParams({ password, hash }).toString(),
  });

const cookieFrom = (res: Response) => (res.headers.get('Set-Cookie') ?? '').split(';')[0];

describe('sesión firmada', () => {
  it('acepta una firma válida y vigente', async () => {
    const token = await signSession(PASSWORD, 2_000);
    expect(await verifySession(PASSWORD, token, 1_000)).toBe(true);
  });

  it('rechaza una sesión caducada', async () => {
    const token = await signSession(PASSWORD, 2_000);
    expect(await verifySession(PASSWORD, token, 3_000)).toBe(false);
  });

  it('rechaza una sesión manipulada o firmada con otra contraseña', async () => {
    const token = await signSession(PASSWORD, 2_000);
    const [, sig] = token.split('.');
    expect(await verifySession(PASSWORD, `9999999999999.${sig}`, 1_000)).toBe(false);
    expect(await verifySession('otra', token, 1_000)).toBe(false);
    expect(await verifySession(PASSWORD, 'basura', 1_000)).toBe(false);
  });
});

describe('handleContexto', () => {
  it('no intercepta otras rutas', async () => {
    expect(await call(makeEnv(), 'https://alamia.es/servicios/')).toBeNull();
    expect(await call(makeEnv(), `https://alamia.es/${PATH}-x/`)).toBeNull();
  });

  it('la ruta no existe si faltan los secrets', async () => {
    expect(await call({ REVIEWS_KV: memoryKv() }, BASE)).toBeNull();
    expect(await call({ CONTEXTO_PATH: PATH, REVIEWS_KV: memoryKv() }, BASE)).toBeNull();
  });

  it('sin barra final redirige con 301', async () => {
    const res = await call(makeEnv(), `https://alamia.es/${PATH}`);
    expect(res?.status).toBe(301);
    expect(res?.headers.get('Location')).toBe(`/${PATH}/`);
  });

  it('sin sesión muestra el formulario y ningún documento', async () => {
    const res = (await call(makeEnv(), BASE))!;
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('type="password"');
    expect(html).not.toContain('Cercano');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  });

  it('contraseña incorrecta devuelve 401 sin cookie', async () => {
    const res = (await login(makeEnv(), 'mala'))!;
    expect(res.status).toBe(401);
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(await res.text()).toContain('Contraseña incorrecta');
  });

  it('contraseña correcta fija la cookie y conserva el documento del enlace', async () => {
    const res = (await login(makeEnv(), PASSWORD, '#tono'))!;
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`/${PATH}/#tono`);
    const cookie = res.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/^__Host-ctx=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Max-Age=43200');
  });

  it('descarta fragmentos con caracteres raros', async () => {
    const res = (await login(makeEnv(), PASSWORD, '#"><script>'))!;
    expect(res.headers.get('Location')).toBe(`/${PATH}/`);
  });

  it('con sesión muestra los documentos escapados', async () => {
    const env = makeEnv();
    const cookie = cookieFrom((await login(env, PASSWORD))!);
    const res = (await call(env, BASE, { headers: { Cookie: cookie } }))!;
    const html = await res.text();
    expect(html).toContain('id="briefing"');
    expect(html).toContain('Cercano');
    expect(html).toContain('Hola &lt;script&gt;alert(1)&lt;/script&gt; &amp; co');
    expect(html).not.toContain('<script>alert(1)');
  });

  it('una cookie manipulada vuelve al formulario', async () => {
    const res = (await call(makeEnv(), BASE, { headers: { Cookie: '__Host-ctx=9999999999999.abc' } }))!;
    expect(await res.text()).toContain('type="password"');
  });

  it('KV vacío o corrupto no rompe la página', async () => {
    for (const data of [{}, { 'contexto:docs': '{no json' }]) {
      const env = makeEnv(data);
      const cookie = cookieFrom((await login(env, PASSWORD))!);
      const res = (await call(env, BASE, { headers: { Cookie: cookie } }))!;
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('No hay documentos');
    }
  });

  it('bloquea tras 10 fallos por hora desde la misma IP', async () => {
    const env = makeEnv();
    for (let i = 0; i < 10; i++) expect((await login(env, 'mala'))!.status).toBe(401);
    expect((await login(env, PASSWORD))!.status).toBe(429);
    expect((await login(env, PASSWORD, '', '5.6.7.8'))!.status).toBe(303);
  });
});
