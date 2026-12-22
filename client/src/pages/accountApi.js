import { API } from '../api.js';

export async function accountApi(path, options = {}) {
  const response = await fetch(API + '/api/' + path, {
    cache: 'no-store', ...options,
    headers: { Authorization: 'Bearer ' + localStorage.getItem('token'), 'Content-Type': 'application/json' },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Please try again.');
  return data;
}
