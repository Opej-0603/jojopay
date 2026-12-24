import { API } from '../api.js';

export function photoSrc(src) {
  return src?.startsWith('/api/product-photos/')
    ? API.replace(/\/$/, '') + src
    : src;
}

export async function upload(file, scope) {
  const token = localStorage.getItem('token');
  if (!token) throw Error('Sign in again before uploading photos.');
  let response;
  try {
    response = await fetch(API + '/api/' + scope + '/product-photos', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/octet-stream',
      },
      body: file,
      signal: AbortSignal.timeout(90000),
    });
  } catch (e) {
    throw Error(
      e.name === 'TimeoutError'
        ? 'Upload timed out. Please retry.'
        : 'Could not reach the upload server. Check your connection and retry.',
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.url)
    throw Error(
      result?.message ||
        (response.status === 404
          ? 'The new uploader needs the latest backend deployment.'
          : 'Photo upload failed. Please try again.'),
    );
  return result.url;
}
