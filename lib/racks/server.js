import { createHash, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const store = () => getStore({ name: 'racks', consistency: 'strong' });
const digest = (s) => createHash('sha256').update(s).digest();

/** Returns a refusal, or null when the caller sent the right password. Closed unless a password is set. */
export function refuse(request) {
    const expected = process.env.RACKS_PASSWORD || '';
    if (expected.length < 12) return Response.json({ error: 'not configured' }, { status: 501 });
    let given = '';
    try { given = decodeURIComponent((request.headers.get('authorization') || '').replace(/^Bearer /, '')); } catch {}
    return timingSafeEqual(digest(given), digest(expected)) ? null : Response.json({ error: 'wrong password' }, { status: 401 });
}
