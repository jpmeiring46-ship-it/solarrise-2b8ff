'use client';
import { useRef, useState } from 'react';
import { placementError, portLayout } from '../../lib/racks/model.js';
import { KIND_COLORS, PORT_COLORS, portState } from './scene.js';

const U = 34, W = 370, RAIL = 30;

/** One rack drawn flat and to scale. Devices can be dragged up and down when `onMove` is given. */
export function RackFace({ site, rack, selected, onSelect, onHover, onMove }) {
    const svg = useRef();
    const [drag, setDrag] = useState(null);
    const H = rack.units * U;
    const yOf = (u, h) => (rack.units - u - h + 1) * U;
    const uAt = (e) => {
        const r = svg.current.getBoundingClientRect();
        return ((e.clientY - r.top) / r.height) * (rack.units + 1);
    };
    const start = (e, d) => {
        if (!onMove || e.button) return;
        svg.current.setPointerCapture(e.pointerId);
        setDrag({ d, from: uAt(e), u: d.u, moved: false, error: '', target: e.target.dataset.p ? Number(e.target.dataset.p) : null });
    };
    const move = (e) => {
        if (!drag) return;
        const u = Math.min(rack.units - drag.d.h + 1, Math.max(1, drag.d.u - Math.round(uAt(e) - drag.from)));
        setDrag({ ...drag, u, moved: drag.moved || u !== drag.d.u, error: placementError(site, drag.d, { rackId: rack.id, u }) });
    };
    const end = () => {
        if (!drag) return;
        if (!drag.moved) onSelect({ d: drag.d.id, p: drag.target, s: 'front' });
        else if (!drag.error && drag.u !== drag.d.u) onMove(drag.d, drag.u);
        setDrag(null);
    };
    return (
        <figure className="rk-face" style={{ '--u': rack.units + 1 }}>
            <figcaption><b>{rack.name}</b> <span>{[rack.room, `${rack.units}U`].filter(Boolean).join(' · ')}</span></figcaption>
            <svg ref={svg} viewBox={`0 0 ${W + RAIL * 2} ${H + U}`} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)} role="group" aria-label={`${rack.name}, front view`}>
                <rect width={W + RAIL * 2} height={H + U} rx="6" className="rk-steel" />
                <g transform={`translate(${RAIL} ${U / 2})`}>
                    <rect width={W} height={H} className="rk-void" />
                    {Array.from({ length: rack.units }, (_, i) => (
                        <g key={i}>
                            <line x1="0" x2={W} y1={i * U} y2={i * U} className="rk-uline" />
                            <text x={-RAIL / 2} y={(i + 0.5) * U + 4} className="rk-unum">{rack.units - i}</text>
                        </g>
                    ))}
                    {site.devices.filter((d) => d.rackId === rack.id).map((d) => {
                        const on = drag?.d.id === d.id;
                        const wide = d.slot === 'full', w = wide ? W : W / 2 - 1, h = d.h * U - 2;
                        const ports = portLayout(d);
                        const room = (ports.length ? ports[0].x - ports[0].w / 2 : 0.95) * w - 14;
                        const chars = Math.max(4, Math.floor(room / 5.7));
                        return (
                            <g
                                key={d.id} transform={`translate(${d.slot === 'right' ? W / 2 + 1 : 0} ${yOf(on ? drag.u : d.u, d.h) + 1})`}
                                className={`rk-dev${selected?.d === d.id ? ' on' : ''}${on ? (drag.error ? ' bad' : ' moving') : ''}`}
                                tabIndex={onSelect ? 0 : undefined} role={onSelect ? 'button' : undefined} aria-label={`${d.name}, U${d.u}`}
                                onPointerDown={(e) => start(e, d)}
                                onClick={onMove ? undefined : (e) => onSelect?.({ d: d.id, p: Number(e.target.dataset?.p) || null, s: 'front' })}
                                onPointerOver={(e) => onHover?.({ d: d.id, p: Number(e.target.dataset?.p) || null, s: 'front', x: e.clientX, y: e.clientY })}
                                onPointerLeave={() => onHover?.(null)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect({ d: d.id, p: null, s: 'front' }); }
                                    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
                                    if (step && onMove) { e.preventDefault(); if (!placementError(site, d, { rackId: rack.id, u: d.u + step })) onMove(d, d.u + step); }
                                }}
                            >
                                <rect width={w} height={h} rx="2" fill={KIND_COLORS[d.kind]} className="rk-body" />
                                {d.status !== 'confirmed' && <rect width="4" height={h} fill={d.status === 'flagged' ? '#ef4444' : '#f2a33a'} />}
                                <text x="9" y={h / 2 + 3.5} className="rk-name" fill={d.kind === 'ap' ? '#1b222b' : '#f2f5f8'}>
                                    {d.name.length > chars ? `${d.name.slice(0, chars - 1).trimEnd()}…` : d.name}
                                </text>
                                {ports.map((q) => {
                                    const pw = q.w * w, ph = Math.min(q.h * h, pw * 1.05), state = portState(site, d, q.p);
                                    return (
                                        <rect
                                            key={q.p} data-p={q.p} x={q.x * w - pw / 2} y={q.y * h - ph / 2} width={pw} height={ph} rx="1"
                                            className={`rk-port${selected?.d === d.id && selected.p === q.p ? ' on' : ''}`}
                                            fill={state === 'free' ? '#0b0e12' : PORT_COLORS[state]} stroke={PORT_COLORS[state]}
                                        />
                                    );
                                })}
                            </g>
                        );
                    })}
                </g>
            </svg>
            {drag?.moved && <p className={drag.error ? 'rk-error' : 'rk-note'} role="status">{drag.error || `Move to U${drag.u}`}</p>}
        </figure>
    );
}
