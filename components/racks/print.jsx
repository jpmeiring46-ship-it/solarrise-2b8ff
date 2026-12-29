'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { deviceById } from '../../lib/racks/model.js';
import { RackFace } from './elevation.jsx';

const place = (site, e) => {
    const d = deviceById(site, e.d);
    return `${d.name} · ${e.p}${e.s === 'rear' ? ' rear' : ''}`;
};

/** Printable rack sheets with a QR code, or a page of cable labels. */
export function PrintView({ site, mode, onClose }) {
    const [qr, setQr] = useState('');
    const url = `${location.origin}${location.pathname}#/site/${site.id}`;
    useEffect(() => { QRCode.toString(url, { type: 'svg', margin: 0 }).then(setQr, () => {}); }, [url]);
    return (
        <div className="rk-print">
            <div className="rk-bar rk-noprint">
                <button className="rk-btn" onClick={onClose}>Back</button>
                <button className="rk-btn primary" onClick={() => window.print()}>Print</button>
            </div>
            {mode === 'labels' ? (
                <>
                    <h1 className="rk-noprint">Cable labels</h1>
                    <p className="rk-noprint">Two per cable: one for each end.</p>
                    <div className="rk-labels">
                        {site.links.flatMap((l) => [[l.a, l.b], [l.b, l.a]].map(([me, far], i) => (
                            <div key={l.id + i}><b>{l.label || l.use || 'No label'}</b><span>{place(site, me)}</span><span>→ {place(site, far)}</span></div>
                        )))}
                    </div>
                </>
            ) : (
                <>
                    <div className="rk-printhead">
                        <div><h1>{site.name}</h1><p>{site.address}</p><p>Printed {new Date().toLocaleDateString()}</p></div>
                        <div className="rk-qr" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code that opens this site" />
                    </div>
                    <div className="rk-faces">{site.racks.map((r) => <RackFace key={r.id} site={site} rack={r} />)}</div>
                    <table>
                        <thead><tr><th>From</th><th>To</th><th>Used for</th><th>Label</th><th>Color</th><th>Speed</th></tr></thead>
                        <tbody>{site.links.map((l) => (
                            <tr key={l.id}><td>{place(site, l.a)}</td><td>{place(site, l.b)}</td><td>{l.use}</td><td>{l.label}</td><td>{l.color}</td><td>{l.speed}</td></tr>
                        ))}</tbody>
                    </table>
                </>
            )}
        </div>
    );
}
