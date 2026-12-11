/**
 * Imagen para compartir /soporte/ (WhatsApp, redes): PNG 1200×630.
 * Las vistas previas sociales no admiten SVG, así que se dibuja en SVG y se rasteriza con sharp.
 * WhatsApp recorta a veces al centro en cuadrado: lo esencial (título y aparatos) va centrado.
 *
 * Uso: `node scripts/generate-soporte-og.mjs`
 * Salida: public/images/og/soporte.png
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../public/images/og/soporte.png');

const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif';
const AZUL = '#1d5b9e';
const ROJO = '#e11d48';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="${FONT}">
  <rect width="1200" height="630" fill="#e9f0f6"/>
  <circle cx="1120" cy="40" r="220" fill="#d6e4f2"/>
  <circle cx="60" cy="640" r="200" fill="#d6e4f2"/>

  <text x="80" y="150" font-size="30" font-weight="700" fill="${AZUL}" letter-spacing="3">SOPORTE REMOTO</text>
  <text x="80" y="230" font-size="62" font-weight="800" fill="#0f172a">Te ayudo en tu</text>
  <text x="80" y="305" font-size="62" font-weight="800" fill="#0f172a">ordenador o móvil</text>
  <text x="80" y="390" font-size="32" fill="#334155">Sin moverte de casa. Te guío por</text>
  <text x="80" y="432" font-size="32" fill="#334155">teléfono, paso a paso.</text>

  <rect x="80" y="486" width="430" height="74" rx="37" fill="${AZUL}"/>
  <text x="295" y="534" text-anchor="middle" font-size="30" font-weight="700" fill="#ffffff">alamia.es/soporte</text>

  <!-- Portátil -->
  <g transform="translate(830 190)">
    <rect x="0" y="0" width="330" height="210" rx="16" fill="#0f172a"/>
    <rect x="14" y="14" width="302" height="182" rx="6" fill="#ffffff"/>
    <rect x="14" y="14" width="112" height="182" fill="#f1f5f9"/>
    <rect x="28" y="36" width="70" height="10" rx="5" fill="#94a3b8"/>
    <rect x="28" y="62" width="84" height="16" rx="5" fill="#0f172a"/>
    <rect x="28" y="96" width="60" height="10" rx="5" fill="#94a3b8"/>
    <rect x="28" y="122" width="70" height="16" rx="5" fill="#0f172a"/>
    <circle cx="34" cy="178" r="6" fill="#16a34a"/>
    <rect x="46" y="173" width="40" height="10" rx="5" fill="#16a34a"/>
    <rect x="146" y="40" width="148" height="12" rx="6" fill="#cbd5e1"/>
    <rect x="146" y="66" width="120" height="12" rx="6" fill="#e2e8f0"/>
    <rect x="146" y="92" width="136" height="12" rx="6" fill="#e2e8f0"/>
    <path d="M226 130l0 44 11-11 9 20 9-4-9-20 16 0z" fill="${ROJO}" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>
    <path d="M-30 210h390l-24 26H-6z" fill="#334155"/>
  </g>

  <!-- Móvil -->
  <g transform="translate(745 300)">
    <rect x="0" y="0" width="140" height="250" rx="24" fill="#0f172a"/>
    <rect x="10" y="12" width="120" height="226" rx="16" fill="#ffffff"/>
    <rect x="10" y="12" width="120" height="36" rx="16" fill="#2196f3"/>
    <rect x="10" y="32" width="120" height="16" fill="#2196f3"/>
    <rect x="24" y="66" width="40" height="8" rx="4" fill="#94a3b8"/>
    <rect x="24" y="84" width="84" height="14" rx="5" fill="#0f172a"/>
    <rect x="24" y="114" width="56" height="8" rx="4" fill="#94a3b8"/>
    <rect x="24" y="132" width="64" height="14" rx="5" fill="#0f172a"/>
    <rect x="24" y="176" width="92" height="30" rx="8" fill="#2196f3"/>
  </g>

  <!-- Bocadillo de llamada -->
  <g transform="translate(1060 440)">
    <circle cx="50" cy="50" r="50" fill="#16a34a"/>
    <path d="M31 33c0-3 3-6 6-6h6l5 12-6 5c3 7 9 13 16 16l5-6 12 5v6c0 3-3 6-6 6-22 0-38-16-38-38z" fill="#ffffff"/>
  </g>
</svg>`;

await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile(OUT);
console.log(`OK ${OUT}`);
