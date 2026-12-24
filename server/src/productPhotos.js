import { createHash, randomUUID } from 'node:crypto';
import express from 'express';
import sharp from 'sharp';

const prefix = '/api/product-photos/';
const maxBytes = 600 * 1024;
export const localPhoto = (value) =>
  typeof value === 'string' &&
  /^\/api\/product-photos\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(
    value,
  );

export function cloudConfig(env = process.env) {
  let url;
  try {
    const candidate = new URL(env.CLOUDINARY_URL);
    if (candidate.protocol === 'cloudinary:') url = candidate;
  } catch {
    /* Individual Render variables also work. */
  }
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME?.trim() || url?.hostname,
    apiKey:
      env.CLOUDINARY_API_KEY?.trim() ||
      (url && decodeURIComponent(url.username)),
    secret:
      env.CLOUDINARY_API_SECRET?.trim() ||
      (url && decodeURIComponent(url.password)),
  };
}

export function signedUpload(uid) {
  const { cloudName, apiKey, secret } = cloudConfig();
  if (!cloudName || !apiKey || !secret) return null;
  const folder = 'jojopay/products/' + uid;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHash('sha1')
    .update('folder=' + folder + '&timestamp=' + timestamp + secret)
    .digest('hex');
  return { folder, timestamp, signature, cloudName, apiKey };
}

export function cloudPhoto(value) {
  try {
    const url = new URL(value);
    return (
      url.origin === 'https://res.cloudinary.com' &&
      url.pathname.startsWith('/' + cloudConfig().cloudName + '/image/upload/')
    );
  } catch {
    return false;
  }
}

async function sendToCloud(uid, bytes) {
  const signed = signedUpload(uid);
  if (!signed) return null;
  const data = new FormData();
  for (const key of ['folder', 'timestamp', 'signature'])
    data.append(key, signed[key]);
  data.append('api_key', signed.apiKey);
  data.append(
    'file',
    new Blob([bytes], { type: 'image/webp' }),
    'product.webp',
  );
  const response = await fetch(
    'https://api.cloudinary.com/v1_1/' +
      encodeURIComponent(signed.cloudName) +
      '/image/upload',
    { method: 'POST', body: data, signal: AbortSignal.timeout(18000) },
  );
  if (!response.ok) throw Error('HTTP ' + response.status);
  const { secure_url } = await response.json();
  if (!cloudPhoto(secure_url)) throw Error('Unexpected delivery URL');
  return secure_url;
}

async function optimise(input) {
  if (!Buffer.isBuffer(input) || !input.length) return null;
  const pipeline = sharp(input, {
    limitInputPixels: 50000000,
    failOn: 'error',
  });
  const { format } = await pipeline.metadata();
  if (!['jpeg', 'png', 'webp'].includes(format)) return null;
  for (const [width, quality] of [
    [1600, 84],
    [1200, 76],
    [840, 68],
  ]) {
    const result = await pipeline
      .clone()
      .rotate()
      .resize(width, width, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (result.length <= maxBytes) return result;
  }
  return null;
}

// Keep previews available across server restarts. Expire unattached uploads only.
async function storeBackup(query, uid, bytes) {
  await query(
    `DELETE FROM jojopay_private.product_photos f
    WHERE uploader=$1 AND created_at<now()-interval '24 hours'
    AND NOT EXISTS (SELECT FROM products p WHERE p.gallery ? ($2::text||f.id::text)
      OR p.image_url=($2::text||f.id::text))`,
    [uid, prefix],
  );
  const id = randomUUID();
  const result = await query(
    `INSERT INTO jojopay_private.product_photos(id,uploader,content)
    SELECT $1,$2,$3 WHERE (SELECT count(*) FROM jojopay_private.product_photos
    WHERE uploader=$2 AND created_at>now()-interval '24 hours') < 100 RETURNING id`,
    [id, uid, bytes],
  );
  return result.rows.length ? prefix + id : null;
}

export function installPhotos(app, catalogue, query) {
  const read = express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    limit: '10mb',
  });
  catalogue(
    'post',
    'product-photos',
    (req, res, next) =>
      read(req, res, (error) => {
        if (error)
          return res
            .status(413)
            .json({ message: 'Choose a photo up to 10 MB.' });
        next();
      }),
    async (req, res) => {
      const data = await optimise(req.body).catch(() => null);
      if (!data)
        return res
          .status(400)
          .json({
            message:
              'Cannot read that photo. Use a JPG, PNG or WebP up to 10 MB and 50 megapixels.',
          });
      let url;
      try {
        url = await sendToCloud(req.user.id, data);
      } catch (e) {
        console.warn(
          'Cloudinary product upload unavailable',
          e.name,
          /^HTTP \d+$/.test(e.message) ? e.message : 'Using database storage',
        );
      }
      if (url) return res.status(201).json({ url, storage: 'cloudinary' });
      try {
        url = await storeBackup(query, req.user.id, data);
        if (!url)
          return res
            .status(429)
            .json({
              message:
                'Daily backup photo limit reached. Contact the store owner.',
            });
        res.status(201).json({ url, storage: 'database' });
      } catch (e) {
        console.error('Product photo storage error', e.code);
        res
          .status(503)
          .json({
            message:
              'Photo storage is unavailable. Please retry or contact the store owner.',
          });
      }
    },
  );
  app.get(prefix + ':id', async (req, res) => {
    if (!localPhoto(prefix + req.params.id)) return res.sendStatus(404);
    const { rows } = await query(
      'SELECT content FROM jojopay_private.product_photos WHERE id=$1',
      [req.params.id],
    );
    if (!rows.length) return res.sendStatus(404);
    res
      .set({
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public,max-age=86400',
      })
      .send(Buffer.from(rows[0].content));
  });
  return async function checkPhotos(req, res, next) {
    const gallery = req.body?.gallery;
    if (!Array.isArray(gallery) || gallery.length > 6) return next();
    const ids = gallery
      .filter(localPhoto)
      .map((url) => url.slice(prefix.length));
    if (ids.length) {
      const { rows } = await query(
        'SELECT id FROM jojopay_private.product_photos WHERE id=ANY($1::uuid[]) AND (uploader=$2 OR $3::boolean OR EXISTS (SELECT FROM products p WHERE p.id=$4 AND p.seller_id=$2 AND p.gallery ? ($5::text||product_photos.id::text)))',
        [
          ids,
          req.user.id,
          req.catalogRole === 'admin',
          req.params.id || null,
          prefix,
        ],
      );
      if (rows.length !== ids.length)
        return res
          .status(400)
          .json({
            message:
              'A photo is unavailable or belongs to another account. Upload it again.',
          });
    }
    next();
  };
}
