// Renders the app icons from one SVG. Run: node scripts/make-icons.mjs
import sharp from "sharp";

const svg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#131a2b"/>
  <path d="M256 116a140 140 0 1 0 140 140" fill="none" stroke="#f1f3f7" stroke-width="44" stroke-linecap="round"/>
  <circle cx="374" cy="160" r="34" fill="#f47230"/>
</svg>`;

for (const [file, size] of [["public/icon-192.png", 192], ["public/icon-512.png", 512], ["src/app/apple-icon.png", 180], ["src/app/icon.png", 64]]) {
  await sharp(Buffer.from(svg(size))).png().toFile(file);
  console.log("wrote", file);
}
