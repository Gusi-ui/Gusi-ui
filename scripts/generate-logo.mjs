/**
 * Deriva del logotipo (SVG en public/logo/ y public/favicon.svg) las imágenes
 * que no pueden ser SVG: favicon.ico, icono de iOS y PNG para Stripe y redes.
 *
 * El favicon usa una «A» maciza: los trazos del símbolo se emborronan a 16 px.
 *
 * Uso: `node scripts/generate-logo.mjs`
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ruta = (nombre) => fileURLToPath(new URL(`../public/${nombre}`, import.meta.url));
const png = (svg, opciones) =>
  sharp(readFileSync(ruta(svg)), { density: 600 }).resize(opciones).png({ compressionLevel: 9 });

/** ICO con PNG dentro: cabecera de 6 bytes y una entrada de 16 por tamaño. */
const crearIco = (imagenes) => {
  const cabecera = Buffer.alloc(6 + 16 * imagenes.length);
  cabecera.writeUInt16LE(1, 2);
  cabecera.writeUInt16LE(imagenes.length, 4);
  let posicion = cabecera.length;
  imagenes.forEach(({ lado, datos }, i) => {
    const e = 6 + 16 * i;
    cabecera.writeUInt8(lado, e);
    cabecera.writeUInt8(lado, e + 1);
    cabecera.writeUInt16LE(1, e + 4);
    cabecera.writeUInt16LE(32, e + 6);
    cabecera.writeUInt32LE(datos.length, e + 8);
    cabecera.writeUInt32LE(posicion, e + 12);
    posicion += datos.length;
  });
  return Buffer.concat([cabecera, ...imagenes.map(({ datos }) => datos)]);
};

const tamanos = await Promise.all(
  [16, 32, 48].map(async (lado) => ({
    lado,
    datos: await png('favicon.svg', { width: lado, height: lado }).toBuffer(),
  }))
);
writeFileSync(ruta('favicon.ico'), crearIco(tamanos));

await png('logo/perfil-alamia.svg', { width: 180 }).toFile(ruta('apple-touch-icon.png'));
await png('logo/perfil-alamia.svg', { width: 1024 }).toFile(ruta('logo/perfil-alamia.png'));
await png('logo/logo-alamia.svg', { width: 1600 }).toFile(ruta('logo/logo-alamia.png'));
await png('logo/logo-alamia-claro.svg', { width: 1600 }).toFile(ruta('logo/logo-alamia-claro.png'));
