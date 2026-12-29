'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { loadPhoto, savePhoto } from '../../lib/racks/store.js';

export function Modal({ title, onClose, children, wide }) {
    const ref = useRef();
    useEffect(() => { ref.current.showModal(); }, []);
    return (
        <dialog ref={ref} className={`rk-modal${wide ? ' wide' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
            <header>
                <h2>{title}</h2>
                <button type="button" className="rk-icon" aria-label="Close" onClick={onClose}>✕</button>
            </header>
            {children}
        </dialog>
    );
}

/** A labelled input. `options` turns it into a select: an object of value to label, or a list of values. */
export function Field({ label, value, onChange, options, hint, area, ...rest }) {
    const id = useId();
    const props = { id, value: value ?? '', onChange: (e) => onChange(e.target.value), ...rest };
    return (
        <div className={`rk-field${area ? ' full' : ''}`}>
            <label htmlFor={id}>{label}</label>
            {options ? (
                <select {...props}>
                    {(Array.isArray(options) ? options.map((o) => [o, o || 'Not set']) : Object.entries(options)).map(([v, text]) => (
                        <option key={v} value={v}>{text}</option>
                    ))}
                </select>
            ) : area ? <textarea rows={3} {...props} /> : <input {...props} />}
            {hint && <small>{hint}</small>}
        </div>
    );
}

function Photo({ id, onRemove }) {
    const [src, setSrc] = useState();
    const [open, setOpen] = useState(false);
    useEffect(() => {
        let live = true;
        loadPhoto(id).then((d) => live && setSrc(d), () => live && setSrc(null));
        return () => { live = false; };
    }, [id]);
    if (src === undefined) return <span className="rk-photo">Loading</span>;
    if (src === null) return <span className="rk-photo">Not on this device</span>;
    return (
        <span className="rk-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <button type="button" onClick={() => setOpen(true)} aria-label="Open photo"><img src={src} alt="Site photo" /></button>
            {onRemove && <button type="button" className="rk-photo-x" aria-label="Remove photo" onClick={onRemove}>✕</button>}
            {open && (
                <Modal title="Photo" wide onClose={() => setOpen(false)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="rk-photo-full" src={src} alt="Site photo, full size" />
                </Modal>
            )}
        </span>
    );
}

export function Photos({ ids, onChange }) {
    const [error, setError] = useState('');
    const latest = useRef(ids);
    latest.current = ids;
    const add = async (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        setError('');
        for (const f of files) {
            try { onChange((latest.current = [...latest.current, await savePhoto(f)])); }
            catch { setError(`${f.name} could not be added. Use a JPG, PNG or WebP photo.`); }
        }
    };
    if (!onChange && !ids.length) return null;
    return (
        <div className="rk-photos">
            {ids.map((id) => <Photo key={id} id={id} onRemove={onChange && (() => onChange(ids.filter((x) => x !== id)))} />)}
            {onChange && (
                <label className="rk-btn">Add photo<input type="file" accept="image/*" multiple hidden onChange={add} /></label>
            )}
            {error && <p className="rk-error" role="alert">{error}</p>}
        </div>
    );
}

export function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([type === 'text/csv' ? `\uFEFF${text}` : text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const fileName = (s) => s.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'site';
