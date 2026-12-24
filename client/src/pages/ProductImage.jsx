import {photoSrc} from './productPhotos.js';

const samples = new Map([
  ['Sample Smartphone', 'phone'],
  ['Sample Sneakers', 'sneakers'],
]);
const outlines = new Map([
  ['Sample Laptop', 'M9 12h46v32H9z M9 44l-6 8h58l-6-8 M16 19h32v18H16z'],
  ['Sample Earbuds', 'M24 28a10 10 0 1 1 0-16v34a3 3 0 0 1-6 0V30 M40 28a10 10 0 1 0 0-16v34a3 3 0 0 0 6 0V30'],
  ['Sample Blender', 'M18 7h28l-5 33H23z M45 12h10v15l-12 4 M22 40h20l4 17H18z M32 47v3 M21 17h8 M22 24h6'],
]);
const parcel = 'M6 18l26-13 26 13v29L32 60 6 47z M6 18l26 13 26-13 M32 31v29 M19 12l26 13v10';

export default function ProductImage({ product: p }) {
  if (p.image_url) return <img src={photoSrc(p.image_url)} alt={p.name} loading="lazy" />;
  const image = samples.get(p.name);
  return image ? <img src={`/shop/${image}.jpeg`} alt={p.name} /> :
    <span className="jp-tile" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="42%" fill="none" stroke="currentColor"
        strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
        <path d={outlines.get(p.name) || parcel} />
      </svg>
    </span>;
}
