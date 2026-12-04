/**
 * Página privada de documentos de contexto.
 *
 * Ruta secreta (secret CONTEXTO_PATH) protegida con contraseña (secret
 * CONTEXTO_PASSWORD). Los textos viven en KV (clave `contexto:docs`), nunca en el
 * repo, que es público; se suben con `pnpm contexto:subir`. Sin cualquiera de los
 * dos secrets la ruta no existe y la petición sigue a la web estática (404).
 *
 * La sesión es una cookie `<caducidad>.<HMAC-SHA256>` firmada con la propia
 * contraseña: cambiar la contraseña cierra todas las sesiones abiertas.
 */

type Kv = {
  get: (key: string, type?: any) => Promise<any>;
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>;
};

export type ContextoEnv = {
  CONTEXTO_PATH?: string;
  CONTEXTO_PASSWORD?: string;
  REVIEWS_KV?: Kv;
};

type Doc = { slug: string; title: string; content: string; updated?: string };

export const COOKIE_NAME = '__Host-ctx';
export const DOCS_KEY = 'contexto:docs';
const SESSION_SECONDS = 12 * 60 * 60;
const MAX_FAILS_PER_HOUR = 10;

const encoder = new TextEncoder();

const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const hmac = async (secret: string, message: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`contexto-session:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return toBase64Url(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
};

/** Comparación en tiempo constante: se comparan los SHA-256 de ambos valores. */
const safeEqual = async (a: string, b: string): Promise<boolean> => {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
};

export const signSession = async (password: string, expiresAtMs: number): Promise<string> =>
  `${expiresAtMs}.${await hmac(password, String(expiresAtMs))}`;

export const verifySession = async (
  password: string,
  token: string,
  nowMs: number
): Promise<boolean> => {
  const [exp, sig, extra] = token.split('.');
  if (!exp || !sig || extra !== undefined || !/^\d+$/.test(exp)) return false;
  if (Number(exp) <= nowMs) return false;
  return safeEqual(sig, await hmac(password, exp));
};

const readCookie = (request: Request, name: string): string | null => {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;

const loadDocs = async (kv: Kv | undefined): Promise<Doc[]> => {
  if (!kv) return [];
  try {
    const data = await kv.get(DOCS_KEY, 'json');
    if (!Array.isArray(data)) return [];
    return data.filter(
      (d): d is Doc =>
        d && typeof d.title === 'string' && typeof d.content === 'string' && SLUG_RE.test(d.slug)
    );
  } catch {
    return [];
  }
};

// ===== Límite de intentos =====
const failKey = (request: Request) =>
  `rate:contexto:${request.headers.get('CF-Connecting-IP') ?? 'desconocida'}`;

const failCount = async (kv: Kv | undefined, request: Request): Promise<number> => {
  if (!kv) return 0;
  try {
    return Number((await kv.get(failKey(request))) ?? 0) || 0;
  } catch {
    return 0;
  }
};

const registerFail = async (kv: Kv | undefined, request: Request, current: number) => {
  if (!kv) return;
  try {
    await kv.put(failKey(request), String(current + 1), { expirationTtl: 3600 });
  } catch {
    // No crítico.
  }
};

// ===== HTML =====
const STYLES = `
:root{color-scheme:light dark;--bg:#f5f7fa;--card:#fff;--text:#1e293b;--muted:#64748b;--line:#e2e8f0;--accent:#4f46e5;--pre:#f8fafc}
@media (prefers-color-scheme:dark){:root{--bg:#0f172a;--card:#1e293b;--text:#e2e8f0;--muted:#94a3b8;--line:#334155;--accent:#818cf8;--pre:#0f172a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 Inter,system-ui,-apple-system,sans-serif}
main{max-width:860px;margin:0 auto;padding:32px 16px 64px}h1{font-size:1.5rem;margin:0 0 4px}.muted{color:var(--muted);font-size:.9rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin-top:20px}
.card:target{outline:2px solid var(--accent)}
.head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:12px}
h2{font-size:1.15rem;margin:0}.actions{display:flex;gap:8px}
button{font:inherit;font-size:.9rem;cursor:pointer;border-radius:8px;border:1px solid var(--accent);padding:6px 12px;background:var(--accent);color:#fff}
button.sec{background:transparent;color:var(--accent)}
pre{margin:0;white-space:pre-wrap;word-wrap:break-word;background:var(--pre);border:1px solid var(--line);border-radius:8px;padding:14px;font:14px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;max-height:480px;overflow:auto}
nav{margin-top:12px;display:flex;flex-wrap:wrap;gap:8px}nav a{color:var(--accent);font-size:.9rem}
form.login{max-width:360px;margin:12vh auto 0}input{width:100%;font:inherit;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text);margin:12px 0}
.error{color:#dc2626;font-size:.9rem;margin:0}`;

const page = (title: string, nonce: string, body: string, script = '') => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${title}</title>
<style nonce="${nonce}">${STYLES}</style></head><body><main>${body}</main>${
  script ? `<script nonce="${nonce}">${script}</script>` : ''
}</body></html>`;

const loginPage = (nonce: string, error?: string) =>
  page(
    'Acceso privado',
    nonce,
    `<form class="login card" method="post">
<h1>Acceso privado</h1><p class="muted">Introduce la contraseña para ver los documentos.</p>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
<input type="password" name="password" autocomplete="current-password" required autofocus aria-label="Contraseña">
<input type="hidden" name="hash" id="hash"><button type="submit">Entrar</button></form>`,
    // El enlace compartido lleva #documento: se envía con el formulario para volver a él.
    `document.getElementById('hash').value=location.hash;`
  );

const COPY_SCRIPT = `
const flash=(b,t)=>{const o=b.dataset.label||(b.dataset.label=b.textContent);b.textContent=t;setTimeout(()=>{b.textContent=o},1500)};
// Respaldo para navegadores que niegan la API del portapapeles (p. ej. los integrados en apps).
const legacyCopy=t=>{const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');
a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();
let ok=false;try{ok=document.execCommand('copy')}catch{}a.remove();return ok};
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-copy]');if(!b)return;
const card=b.closest('.card');const text=b.dataset.copy==='link'
?location.origin+location.pathname+'#'+card.id:card.querySelector('pre').textContent;
let ok=false;try{await navigator.clipboard.writeText(text);ok=true}catch{ok=legacyCopy(text)}
flash(b,ok?'¡Copiado!':'No se pudo copiar')});`;

const docsPage = (nonce: string, docs: Doc[]) => {
  const list = docs.length
    ? docs
        .map(
          (d) => `<section class="card" id="${d.slug}"><div class="head"><div><h2>${escapeHtml(d.title)}</h2>${
            d.updated ? `<span class="muted">Actualizado: ${escapeHtml(d.updated)}</span>` : ''
          }</div><div class="actions"><button type="button" data-copy="text">Copiar texto</button>
<button type="button" class="sec" data-copy="link">Copiar enlace</button></div></div>
<pre>${escapeHtml(d.content)}</pre></section>`
        )
        .join('\n')
    : '<p class="card muted">No hay documentos todavía.</p>';
  const nav =
    docs.length > 1
      ? `<nav>${docs.map((d) => `<a href="#${d.slug}">${escapeHtml(d.title)}</a>`).join('')}</nav>`
      : '';
  return page(
    'Documentos de contexto',
    nonce,
    `<h1>Documentos de contexto</h1><p class="muted">Privado. No compartas esta página sin la contraseña.</p>${nav}${list}`,
    COPY_SCRIPT
  );
};

const htmlResponse = (html: string, nonce: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      ...extra,
    },
  });

const newNonce = () => toBase64Url(crypto.getRandomValues(new Uint8Array(16)).buffer);

/**
 * Atiende la ruta privada. Devuelve null si la petición no es para ella (o si la
 * función no está configurada), para que siga al resto del Worker.
 */
export const handleContexto = async (
  request: Request,
  env: ContextoEnv,
  url: URL
): Promise<Response | null> => {
  const path = env.CONTEXTO_PATH?.replace(/^\/+|\/+$/g, '');
  const password = env.CONTEXTO_PASSWORD;
  if (!path || !password) return null;

  const base = `/${path}/`;
  if (url.pathname === `/${path}`) {
    return new Response(null, { status: 301, headers: { Location: base } });
  }
  if (url.pathname !== base) return null;

  const nonce = newNonce();
  const kv = env.REVIEWS_KV;

  if (request.method === 'POST') {
    const fails = await failCount(kv, request);
    if (fails >= MAX_FAILS_PER_HOUR) {
      return htmlResponse(loginPage(nonce, 'Demasiados intentos. Prueba dentro de una hora.'), nonce, 429);
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return htmlResponse(loginPage(nonce), nonce, 400);
    }
    const given = String(form.get('password') ?? '');
    if (!(await safeEqual(given, password))) {
      await registerFail(kv, request, fails);
      return htmlResponse(loginPage(nonce, 'Contraseña incorrecta.'), nonce, 401);
    }
    const slug = String(form.get('hash') ?? '').replace(/^#/, '');
    const token = await signSession(password, Date.now() + SESSION_SECONDS * 1000);
    return new Response(null, {
      status: 303,
      headers: {
        Location: SLUG_RE.test(slug) ? `${base}#${slug}` : base,
        'Set-Cookie': `${COOKIE_NAME}=${token}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Strict`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Método no permitido', { status: 405, headers: { Allow: 'GET, POST' } });
  }

  const token = readCookie(request, COOKIE_NAME);
  if (!token || !(await verifySession(password, token, Date.now()))) {
    return htmlResponse(loginPage(nonce), nonce);
  }
  return htmlResponse(docsPage(nonce, await loadDocs(kv)), nonce);
};
