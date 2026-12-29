'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanDoc, emptyDoc, uid } from './model.js';

// ---------- Browser storage (IndexedDB, which has room for photos) ----------

let dbPromise;
const memory = new Map(); // used when the browser refuses storage, e.g. private windows
export let storageWorks = true;
function openDb() {
    dbPromise ??= new Promise((resolve) => {
        const fail = () => { storageWorks = false; resolve(null); };
        try {
            const req = indexedDB.open('racks', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('kv');
            req.onsuccess = () => resolve(req.result);
            req.onerror = fail;
        } catch { fail(); }
    });
    return dbPromise;
}
async function kv(mode, run, fallback) {
    const db = await openDb();
    if (!db) return fallback();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('kv', mode);
        const req = run(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error || new Error('Storage failed'));
    });
}
const kvGet = (k) => kv('readonly', (s) => s.get(k), () => memory.get(k));
const kvSet = (k, v) => kv('readwrite', (s) => s.put(v, k), () => void memory.set(k, v));

const KEY = 'racks-password';
const getPassword = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const setPassword = (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} };

async function api(path, options = {}) {
    const res = await fetch(`/api/racks${path}`, {
        ...options, cache: 'no-store',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${encodeURIComponent(getPassword())}` }
    });
    if (res.ok || res.status === 409) return { status: res.status, body: await res.json() };
    const messages = { 401: 'Wrong password.', 404: 'Not found.', 501: 'Shared storage is not set up on this server. Set RACKS_PASSWORD (12+ characters) in Netlify first.' };
    const error = new Error(messages[res.status] || `The server answered with an error (${res.status}).`);
    error.status = res.status;
    throw error;
}

// ---------- Photos ----------

export async function savePhoto(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const id = uid();
    await kvSet(`photo:${id}`, canvas.toDataURL('image/jpeg', 0.8));
    await kvSet('pendingPhotos', [...((await kvGet('pendingPhotos')) || []), id]);
    return id;
}
export async function loadPhoto(id) {
    const local = await kvGet(`photo:${id}`);
    if (local || !getPassword()) return local || null;
    const { body } = await api(`/photos/${id}`);
    await kvSet(`photo:${id}`, body.data);
    return body.data;
}
const photoIdsIn = (doc) => doc.sites.flatMap((s) => [...s.devices, ...s.links].flatMap((x) => x.photos));

/** Everything, photos included, as one JSON string. `missing` counts photos that could not be read. */
export async function exportJson(doc) {
    const photos = {};
    let missing = 0;
    for (const id of photoIdsIn(doc)) {
        const data = await loadPhoto(id).catch(() => null);
        if (data) photos[id] = data; else missing++;
    }
    return { json: JSON.stringify({ ...doc, photos }), missing };
}
export async function readExport(text) {
    const raw = JSON.parse(text);
    const doc = cleanDoc(raw);
    const wanted = new Set(photoIdsIn(doc));
    const saved = [];
    for (const [id, data] of Object.entries(raw.photos || {}))
        if (wanted.has(id) && typeof data === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(data)) {
            await kvSet(`photo:${id}`, data);
            saved.push(id);
        }
    await kvSet('pendingPhotos', [...((await kvGet('pendingPhotos')) || []), ...saved]);
    return doc;
}

// ---------- The store ----------

export function useStore() {
    const [doc, setDoc] = useState(null);
    const [error, setError] = useState('');
    const [sync, setSync] = useState({ state: 'off' }); // off | busy | ok | error | conflict
    const [undoCount, setUndoCount] = useState(0);
    const current = useRef(null);
    const history = useRef([]);
    const meta = useRef({ rev: null, dirty: false });
    const timer = useRef();
    const running = useRef(false);
    const channel = useRef(null);

    const persist = useCallback(async () => {
        try {
            await kvSet('state', { doc: current.current, meta: meta.current });
            channel.current?.postMessage('saved');
            setError('');
        } catch (e) { setError(`Your last change could not be saved in this browser: ${e.message}`); }
    }, []);

    const show = useCallback((next) => { current.current = next; setDoc(next); }, []);

    const takeRemote = useCallback(async (body) => {
        show(cleanDoc(body.doc));
        history.current = [];
        setUndoCount(0);
        meta.current = { rev: body.rev, dirty: false };
        await persist();
        setSync({ state: 'ok' });
    }, [persist, show]);

    const push = useCallback(async (baseRev) => {
        for (;;) {
            const pending = (await kvGet('pendingPhotos')) || [];
            if (!pending.length) break;
            const data = await kvGet(`photo:${pending[0]}`);
            if (data) await api(`/photos/${pending[0]}`, { method: 'PUT', body: JSON.stringify({ data }) });
            await kvSet('pendingPhotos', ((await kvGet('pendingPhotos')) || []).filter((x) => x !== pending[0]));
        }
        const sent = current.current;
        const { status, body } = await api('', { method: 'PUT', body: JSON.stringify({ baseRev, doc: sent }) });
        if (status === 409) return setSync({ state: 'conflict', remote: body });
        meta.current = { rev: body.rev, dirty: current.current !== sent };
        await persist();
        setSync({ state: 'ok' });
    }, [persist]);

    const syncNow = useCallback(async () => {
        if (!getPassword() || running.current || !current.current) return;
        running.current = true;
        setSync({ state: 'busy' });
        try {
            const { body } = await api('');
            const { rev, dirty } = meta.current;
            const localHasWork = rev === null ? current.current.sites.length > 0 : dirty;
            if (!body.rev) await push(0);
            else if (body.rev === rev) { if (dirty) await push(rev); else setSync({ state: 'ok' }); }
            else if (localHasWork) setSync({ state: 'conflict', remote: body });
            else await takeRemote(body);
        } catch (e) {
            setSync({ state: 'error', message: e.status ? e.message : 'Offline. Changes are kept here and will be sent later.' });
        } finally { running.current = false; }
    }, [push, takeRemote]);

    const schedule = useCallback(() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            if (running.current) schedule(); else syncNow();
        }, 1500);
    }, [syncNow]);

    useEffect(() => {
        let live = true;
        const load = async () => {
            try {
                const saved = await kvGet('state');
                if (!live) return;
                meta.current = saved?.meta || { rev: null, dirty: false };
                show(saved ? cleanDoc(saved.doc) : emptyDoc());
            } catch (e) {
                if (!live) return;
                show(emptyDoc());
                setError(`Saved data could not be read: ${e.message}`);
            }
        };
        load().then(() => live && syncNow());
        if (typeof BroadcastChannel !== 'undefined') {
            channel.current = new BroadcastChannel('racks');
            channel.current.onmessage = () => { history.current = []; setUndoCount(0); load(); };
        }
        const refresh = () => document.visibilityState === 'visible' && syncNow();
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('online', refresh);
        return () => {
            live = false;
            clearTimeout(timer.current);
            channel.current?.close();
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('online', refresh);
        };
    }, [show, syncNow]);

    const commit = useCallback((next) => {
        show(next);
        meta.current = { ...meta.current, dirty: true };
        persist();
        schedule();
    }, [persist, schedule, show]);

    /** Runs `change` on a copy of the document and records `text` in the activity log. */
    const update = useCallback((text, siteId, change) => {
        const next = structuredClone(current.current);
        change(next, next.sites.find((s) => s.id === siteId));
        next.log = [{ at: new Date().toISOString(), text, siteId: siteId || '' }, ...next.log].slice(0, 300);
        history.current = [...history.current, current.current].slice(-30);
        setUndoCount(history.current.length);
        commit(next);
    }, [commit]);
    const undo = useCallback(() => {
        const last = history.current.pop();
        setUndoCount(history.current.length);
        if (last) commit(last);
    }, [commit]);

    const connect = useCallback(async (password) => {
        setPassword(password);
        meta.current = { rev: null, dirty: true };
        await kvSet('pendingPhotos', photoIdsIn(current.current));
        await syncNow();
    }, [syncNow]);
    const disconnect = useCallback(() => {
        setPassword('');
        clearTimeout(timer.current);
        setSync({ state: 'off' });
    }, []);
    const resolve = useCallback(async (keep) => {
        const { remote } = sync;
        if (keep === 'remote') return takeRemote(remote);
        setSync({ state: 'busy' });
        try { await push(remote.rev); } catch (e) { setSync({ state: 'error', message: e.message }); }
    }, [push, sync, takeRemote]);

    return { doc, error, update, undo, undoCount, sync, syncNow, connect, disconnect, resolve };
}
