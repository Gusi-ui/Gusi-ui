# Página privada de contexto — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** ruta secreta con contraseña servida por el Worker que muestra textos de KV con botones de copiar.
**Architecture:** módulo `worker/src/contexto.ts` interceptado en `index.ts` antes de `serveStatic`; sesión por cookie HMAC; datos en `REVIEWS_KV` (`contexto:docs`); script local de subida.
**Tech Stack:** Cloudflare Workers, Web Crypto, KV, Vitest, Node script + wrangler.
**Spec:** docs/superpowers/specs/2026-12-04-contexto-privado-design.md

## Global Constraints
- Secrets: `CONTEXTO_PATH`, `CONTEXTO_PASSWORD`. Sin cualquiera de ellos → la ruta no existe.
- Cookie `__Host-ctx`, 12 h, HttpOnly, Secure, SameSite=Strict, Path=/.
- 10 fallos por hora e IP → 429.
- Respuestas: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, CSP con nonce.

## Review Focus
- Texto con `<script>`/`&` en un documento → se muestra literal (escapado).
- Cookie manipulada o caducada → formulario, nunca contenido.
- KV vacío o JSON corrupto → página con «No hay documentos», no 500.
- `/<ruta>` sin barra → 301 a `/<ruta>/`.
- Fragmento `#slug` del enlace compartido se conserva tras el login.

### Task 1: módulo contexto + tests
**Files:** Create `worker/src/contexto.ts`, `tests/contexto.test.ts`; Modify `worker/src/index.ts`.
**Produces:** `signSession(password, expMs)`, `verifySession(password, token, nowMs)`, `handleContexto(request, env, url): Promise<Response | null>`.
- [ ] Tests: firma válida/caducada/manipulada; null fuera de ruta o sin secrets; GET sin cookie = formulario sin contenido; POST mal = 401; POST bien = 303 + Set-Cookie + Location con `#slug`; GET con cookie = documentos escapados; 11.º fallo = 429; KV corrupto = vacío.
- [ ] Implementar, `pnpm test` en verde, enganchar en `index.ts`, commit.

### Task 2: script de subida y documentación
**Files:** Create `scripts/contexto-subir.mjs`; Modify `package.json` (`contexto:subir`), `.gitignore` (`contexto/`), `docs/DEPLOY.md`.
- [ ] Lee `contexto/*.md|*.txt` (orden alfabético, prefijo `NN-` fuera del título), sube con `wrangler kv key put contexto:docs --path … --binding REVIEWS_KV --config worker/wrangler.toml` + `--remote` o `--local`, `--env staging` opcional.
- [ ] Prueba local con `pnpm worker:dev`, commit.
