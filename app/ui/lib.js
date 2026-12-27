'use client';
import { createContext, useContext } from 'react';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export async function api(path, { method = 'GET', body } = {}) {
  let r;
  try { r = await fetch(`/api/${path}`, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('No connection. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({ error: 'The server did not answer properly. Try again.' }));
  if (!r.ok) {
    if (j.auth) window.dispatchEvent(new CustomEvent('wpf-auth', { detail: j.auth }));
    throw Object.assign(new Error(j.error || 'Something went wrong.'), { status: r.status, auth: j.auth, code: j.code, id: j.id });
  }
  return j;
}

export const STAGES = [
  { id: 'found', name: 'Found' }, { id: 'shortlist', name: 'Shortlist' }, { id: 'testing', name: 'Testing' },
  { id: 'winner', name: 'Winner' }, { id: 'rejected', name: 'Rejected' },
];

export function ago(d) {
  if (!d) return 'never';
  const m = Math.round((Date.now() - new Date(d)) / 6e4);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

// Shopify's image server can resize; other hosts get the original.
export function thumb(url, w = 480) {
  if (!url) return null;
  try { const u = new URL(url); if (u.pathname.includes('/cdn/shop/') || u.hostname === 'cdn.shopify.com') { u.searchParams.set('width', w); return u.href; } } catch { /* keep as is */ }
  return url;
}
export const level = (n) => (n >= 75 ? 'high' : n >= 55 ? 'mid' : 'low');
