'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KINDS, SLOTS, deviceById, devicesCsv, emptyDoc, importCsv, linksCsv, rackStats, searchDoc, uid } from '../../lib/racks/model.js';
import { sampleSite } from '../../lib/racks/sample.js';
import { exportJson, readExport, storageWorks, useStore } from '../../lib/racks/store.js';
import { DeviceDetails, RackSummary, Swatch, Tooltip, endName } from './details.jsx';
import { RackFace } from './elevation.jsx';
import { DeviceForm, LinkForm, ModelForm, RackForm, SiteForm } from './forms.jsx';
import { PrintView } from './print.jsx';
import { createScene } from './scene.js';
import { Field, Modal, download, fileName } from './ui.jsx';

function useHash() {
    const [hash, setHash] = useState('');
    useEffect(() => {
        const read = () => setHash(location.hash.slice(1));
        read();
        addEventListener('hashchange', read);
        return () => removeEventListener('hashchange', read);
    }, []);
    return hash.split('/').filter(Boolean);
}
const go = (path) => { location.hash = path; };
const typing = (e) => e.target.closest?.('input, textarea, select, dialog');

export function App() {
    const store = useStore();
    const { doc, sync } = store;
    const [page, id] = useHash();
    const [target, setTarget] = useState(null);
    const [modal, setModal] = useState(null);
    useEffect(() => {
        const key = (e) => {
            if (typing(e)) return;
            if (e.key === '/') { e.preventDefault(); setModal('search'); }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); store.undo(); }
        };
        addEventListener('keydown', key);
        return () => removeEventListener('keydown', key);
    }, [store]);
    if (!doc) return <div className="rk"><p className="rk-pad">Loading your racks</p></div>;
    const site = page === 'site' && doc.sites.find((s) => s.id === id);
    const close = () => setModal(null);
    const syncText = { off: 'Saved in this browser', busy: 'Saving', ok: 'Saved and shared', error: 'Not shared yet', conflict: 'Needs your choice' }[sync.state];
    return (
        <div className="rk">
            <header className="rk-top">
                <a className="rk-brand" href="#/"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 2h16v4H2zM2 8h16v4H2zM2 14h16v4H2z" /></svg>Racks</a>
                <nav><a href="#/" aria-current={!page ? 'page' : undefined}>Sites</a><a href="#/library" aria-current={page === 'library' ? 'page' : undefined}>Equipment library</a><a href="#/log" aria-current={page === 'log' ? 'page' : undefined}>Activity</a></nav>
                <span className="rk-grow" />
                <button className="rk-btn" onClick={() => setModal('search')}>Search <kbd>/</kbd></button>
                <button className="rk-btn" onClick={store.undo} disabled={!store.undoCount}>Undo</button>
                <button className={`rk-btn rk-sync ${sync.state}`} onClick={() => setModal('data')}>{storageWorks || sync.state !== 'off' ? syncText : 'Not saved: storage is off'}</button>
            </header>
            {store.error && <p className="rk-error rk-pad" role="alert">{store.error}</p>}
            {sync.state === 'conflict' && (
                <div className="rk-conflict" role="alert">
                    <p>The shared copy changed since this browser last read it. Keeping one replaces the other. Download a backup from the save button first if you need both.</p>
                    <button className="rk-btn" onClick={() => store.resolve('remote')}>Use the shared copy</button>
                    <button className="rk-btn" onClick={() => store.resolve('local')}>Keep mine</button>
                </div>
            )}
            {site ? <SiteView key={site.id} site={site} doc={doc} store={store} target={target} />
                : page === 'site' ? (
                    <main className="rk-page"><h1>This site is not on this device</h1><p>Turn on sharing here to open sites recorded elsewhere, or import a backup.</p><div className="rk-bar"><button className="rk-btn primary" onClick={() => setModal('data')}>Open sharing and backup</button><a className="rk-btn" href="#/">See all sites</a></div></main>
                ) : page === 'library' ? <Library store={store} />
                    : page === 'log' ? <Log doc={doc} /> : <Sites store={store} />}
            {modal === 'search' && <Search doc={doc} onClose={close} onPick={(h) => { close(); go(`/site/${h.siteId}`); setTarget(h.d ? { d: h.d, p: h.p || null, s: h.s || 'front' } : null); }} />}
            {modal === 'data' && <DataModal store={store} onClose={close} />}
        </div>
    );
}

function Sites({ store }) {
    const { doc, update } = store;
    const [adding, setAdding] = useState(false);
    const addSample = () => { update('Added the sample site', 'sample-office', (d) => { d.sites.push(sampleSite()); }); go('/site/sample-office'); };
    return (
        <main className="rk-page">
            <div className="rk-panelhead"><h1>Sites</h1><button className="rk-btn primary" onClick={() => setAdding(true)}>Add a site</button></div>
            {doc.sites.length === 0 && (
                <div className="rk-empty">
                    <h2>Record your first site</h2>
                    <p>Add a site, give it racks, then add equipment and cables by hand or from a spreadsheet. To look around first, open a fictional office.</p>
                    <button className="rk-btn" onClick={addSample}>Open the sample site</button>
                </div>
            )}
            <div className="rk-sites">{doc.sites.map((s) => {
                const stats = s.racks.map((r) => rackStats(s, r.id)), sum = (k) => stats.reduce((n, x) => n + x[k], 0);
                const open = s.tasks.filter((t) => !t.done).length, check = s.devices.filter((d) => d.status !== 'confirmed').length;
                return (
                    <a key={s.id} href={`#/site/${s.id}`}>
                        <h2>{s.name}</h2><p>{s.address}</p>
                        <div className="rk-minis" aria-hidden="true">{s.racks.map((r) => (
                            <svg key={r.id} viewBox={`0 0 30 ${r.units * 3}`} style={{ height: r.units * 2.4 }}><rect width="30" height={r.units * 3} />{s.devices.filter((d) => d.rackId === r.id).map((d) => <rect key={d.id} className="d" x="2" width="26" y={(r.units - d.u - d.h + 1) * 3 + 0.4} height={d.h * 3 - 0.8} />)}</svg>
                        ))}</div>
                        <p>{s.racks.length} rack{s.racks.length === 1 ? '' : 's'}, {sum('used')} of {sum('units')}U used, {s.links.length} cables</p>
                        {(open > 0 || check > 0) && <p className="rk-note">{[open && `${open} open job${open > 1 ? 's' : ''}`, check && `${check} to confirm or fix`].filter(Boolean).join(', ')}</p>}
                    </a>
                );
            })}</div>
            {adding && <SiteForm onClose={() => setAdding(false)} onSave={(v) => { const id = uid(); update(`Added site ${v.name}`, id, (d) => { d.sites.push({ id, ...v, racks: [], devices: [], links: [], tasks: [] }); }); go(`/site/${id}`); }} />}
        </main>
    );
}

const TABS = { d3: '3D', flat: 'Front view', cables: 'Cables', equipment: 'Equipment', jobs: 'Jobs' };

function SiteView({ site, doc, store, target }) {
    const [tab, setTab] = useState('d3');
    const [rackId, setRackId] = useState(site.racks[0]?.id);
    const [selected, setSelected] = useState(null);
    const [hover, setHover] = useState(null);
    const [modal, setModal] = useState(null);
    const [print, setPrint] = useState(null);
    const rack = site.racks.find((r) => r.id === rackId) || site.racks[0];
    const chosen = selected && deviceById(site, selected.d) ? selected : null;
    const update = (text, change) => store.update(text, site.id, (d, s) => change(s, d));
    const close = () => setModal(null);

    const siteRef = useRef(site);
    siteRef.current = site;
    const select = useCallback((sel) => {
        setSelected(sel);
        const r = sel && deviceById(siteRef.current, sel.d)?.rackId;
        if (r) setRackId(r);
    }, []);
    useEffect(() => { if (target) select(target); }, [target, select]);

    if (print) return <PrintView site={site} mode={print} onClose={() => setPrint(null)} />;
    const loose = site.devices.filter((d) => !d.rackId);
    const tools = { site, selected: chosen, onSelect: select, onHover: setHover };
    return (
        <main className="rk-site">
            <aside className="rk-side">
                <h1>{site.name}</h1>
                <p>{site.address}</p>
                {site.notes && <p className="rk-notes">{site.notes}</p>}
                <h2>Racks</h2>
                <ul className="rk-list">{site.racks.map((r) => (
                    <li key={r.id}><button aria-pressed={r.id === rack?.id} onClick={() => { setRackId(r.id); setSelected(null); }}><span>{r.name}<small>{[r.room, `${r.units}U`].filter(Boolean).join(' · ')}</small></span></button></li>
                ))}</ul>
                <button className="rk-btn" onClick={() => setModal({ t: 'rack' })}>Add rack</button>
                {loose.length > 0 && (
                    <><h2>Not in a rack</h2><ul className="rk-list">{loose.map((d) => (
                        <li key={d.id}><button aria-pressed={chosen?.d === d.id} onClick={() => select({ d: d.id, p: null, s: 'front' })}><span>{d.name}<small>{d.model || KINDS[d.kind]}</small></span></button></li>
                    ))}</ul></>
                )}
                <h2>This site</h2>
                <div className="rk-stack">
                    <button className="rk-btn" onClick={() => setModal({ t: 'site' })}>Edit site</button>
                    <button className="rk-btn" onClick={() => setModal({ t: 'csv' })}>Spreadsheet in and out</button>
                    <button className="rk-btn" onClick={() => setPrint('sheet')}>Rack sheet with QR code</button>
                    <button className="rk-btn" onClick={() => setPrint('labels')} disabled={!site.links.length}>Cable labels</button>
                    <button className="rk-btn danger" onClick={() => setModal({ t: 'delete' })}>Delete site</button>
                </div>
            </aside>
            <section className="rk-main">
                <div className="rk-bar rk-tabs">
                    <div role="group" aria-label="View">{Object.entries(TABS).map(([k, v]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setHover(null); }}>{v}</button>)}</div>
                    <span className="rk-grow" />
                    <button className="rk-btn" onClick={() => setModal({ t: 'device' })}>Add equipment</button>
                    <button className="rk-btn primary" disabled={!site.devices.some((d) => d.ports)} onClick={() => setModal({ t: 'link' })}>Connect a cable</button>
                </div>
                {!site.devices.length && !site.racks.length ? (
                    <div className="rk-empty"><h2>Add the first rack</h2><p>Then place equipment in it. You can also import a spreadsheet, which creates racks for you.</p><button className="rk-btn primary" onClick={() => setModal({ t: 'rack' })}>Add rack</button></div>
                ) : tab === 'd3' ? <Rack3D {...tools} rackId={rack?.id} onFlat={() => setTab('flat')} />
                    : tab === 'flat' ? (
                        <div className="rk-faces">{site.racks.map((r) => <RackFace key={r.id} rack={r} {...tools} onMove={(d, u) => update(`Moved ${d.name} to U${u}`, (s) => { deviceById(s, d.id).u = u; })} />)}</div>
                    ) : tab === 'cables' ? <Cables site={site} onEdit={(link) => setModal({ t: 'link', link })} onSelect={select} />
                        : tab === 'equipment' ? <Equipment site={site} onSelect={select} />
                            : <Jobs site={site} update={update} onSelect={select} />}
            </section>
            {(rack || chosen) && (
                <aside className="rk-details">
                    {chosen ? <DeviceDetails site={site} selected={chosen} onSelect={select} onEdit={() => setModal({ t: 'device', device: deviceById(site, chosen.d) })} onConnect={(from) => setModal({ t: 'link', from })} onEditLink={(link) => setModal({ t: 'link', link })} />
                        : <RackSummary site={site} rack={rack} onSelect={select} onEdit={() => setModal({ t: 'rack', rack })} />}
                </aside>
            )}
            <Tooltip site={site} hover={hover} />

            {modal?.t === 'site' && <SiteForm site={site} onClose={close} onSave={(v) => { update(`Edited site ${v.name}`, (s) => Object.assign(s, v)); close(); }} />}
            {modal?.t === 'rack' && (
                <RackForm site={site} rack={modal.rack} onClose={close}
                    onSave={(v) => {
                        const id = modal.rack?.id || uid();
                        update(`${modal.rack ? 'Edited' : 'Added'} rack ${v.name}`, (s) => { const r = s.racks.find((x) => x.id === id); r ? Object.assign(r, v) : s.racks.push({ id, ...v }); });
                        setRackId(id); close();
                    }}
                    onDelete={() => {
                        update(`Deleted rack ${modal.rack.name}. Its equipment is now outside a rack.`, (s) => { s.racks = s.racks.filter((r) => r.id !== modal.rack.id); s.devices.forEach((d) => { if (d.rackId === modal.rack.id) d.rackId = null; }); });
                        close();
                    }} />
            )}
            {modal?.t === 'device' && (
                <DeviceForm site={site} library={doc.library} device={modal.device} rackId={rack?.id} onClose={close}
                    onSave={(d) => { update(`${modal.device ? 'Edited' : 'Added'} ${d.name}`, (s) => { const i = s.devices.findIndex((x) => x.id === d.id); i < 0 ? s.devices.push(d) : (s.devices[i] = d); }); setSelected({ d: d.id, p: null, s: 'front' }); if (d.rackId) setRackId(d.rackId); close(); }}
                    onDelete={() => { const { id, name } = modal.device; update(`Deleted ${name} and its cables`, (s) => { s.devices = s.devices.filter((x) => x.id !== id); s.links = s.links.filter((l) => l.a.d !== id && l.b.d !== id); }); setSelected(null); close(); }} />
            )}
            {modal?.t === 'link' && (
                <LinkForm site={site} link={modal.link} from={modal.from} onClose={close}
                    onSave={(l) => { update(`${modal.link ? 'Edited cable' : 'Connected'} ${endName(site, l.a)} to ${endName(site, l.b)}`, (s) => { const i = s.links.findIndex((x) => x.id === l.id); i < 0 ? s.links.push(l) : (s.links[i] = l); }); setSelected(l.a); close(); }}
                    onDelete={() => { const l = modal.link; update(`Disconnected ${endName(site, l.a)} from ${endName(site, l.b)}`, (s) => { s.links = s.links.filter((x) => x.id !== l.id); }); close(); }} />
            )}
            {modal?.t === 'csv' && <CsvModal site={site} update={update} onClose={close} />}
            {modal?.t === 'delete' && (
                <Modal title={`Delete ${site.name}?`} onClose={close}>
                    <p>This removes its {site.racks.length} racks, {site.devices.length} devices and {site.links.length} cables. You can undo it until you close or reload this page.</p>
                    <footer><span className="rk-grow" /><button className="rk-btn" onClick={close}>Cancel</button><button className="rk-btn danger" onClick={() => { store.update(`Deleted site ${site.name}`, '', (d) => { d.sites = d.sites.filter((s) => s.id !== site.id); }); go('/'); }}>Delete site</button></footer>
                </Modal>
            )}
        </main>
    );
}

function Rack3D({ site, rackId, selected, onSelect, onHover, onFlat }) {
    const host = useRef(), scene = useRef();
    const [xray, setXray] = useState(false);
    const [view, setView] = useState('angle');
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        try { scene.current = createScene(host.current, { onHover, onSelect }); } catch { setFailed(true); return; }
        return () => { scene.current.dispose(); scene.current = null; onHover(null); };
    }, [onHover, onSelect]);
    useEffect(() => { scene.current?.draw(site, { xray, selected }); }, [site, xray, selected]);
    const units = site.racks.find((r) => r.id === rackId)?.units;
    // After the first resize the camera knows its shape, so framing waits one frame.
    useEffect(() => { const f = requestAnimationFrame(() => scene.current?.look(rackId, view)); return () => cancelAnimationFrame(f); }, [rackId, view, units]);
    useEffect(() => {
        const key = (e) => { if (!typing(e) && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'x') setXray((v) => !v); };
        addEventListener('keydown', key);
        return () => removeEventListener('keydown', key);
    }, []);
    if (failed) return <div className="rk-empty"><h2>3D is not available in this browser</h2><p>The front view shows the same racks, ports and cables.</p><button className="rk-btn primary" onClick={onFlat}>Open front view</button></div>;
    return (
        <div className="rk-3d">
            <div ref={host} className="rk-canvas" role="img" aria-label="3D view of the racks. The Front view and Cables tabs hold the same information." />
            <div className="rk-bar rk-over">
                <div className="rk-seg" role="group" aria-label="Camera">{['angle', 'front', 'rear'].map((v) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); scene.current?.look(rackId, v); }}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
                <button className="rk-btn" aria-pressed={xray} onClick={() => setXray(!xray)}>X-ray <kbd>X</kbd></button>
            </div>
            <p className="rk-legend">{xray ? <><span><i style={{ background: '#7dd3fc' }} />Flow from the internet</span><span><i style={{ background: '#ef4444' }} />Extra path or cut off</span><span>Click a device to trace it</span></>
                : <><span><i style={{ background: '#2fbf71' }} />In use</span><span><i style={{ background: '#f2a33a' }} />Powering over PoE</span><span>Drag to turn, scroll to zoom</span></>}</p>
        </div>
    );
}

function useFilter(rows, text) {
    const [q, setQ] = useState('');
    const shown = useMemo(() => rows.filter((r) => q.toLowerCase().split(/\s+/).every((w) => text(r).toLowerCase().includes(w))), [rows, q, text]);
    return [shown, <Field key="f" label="Filter" type="search" value={q} onChange={setQ} />];
}

function Cables({ site, onEdit, onSelect }) {
    const text = useCallback((l) => [endName(site, l.a), endName(site, l.b), l.use, l.label, l.color, l.speed, l.notes].join(' '), [site]);
    const [rows, filter] = useFilter(site.links, text);
    return (
        <div className="rk-tablewrap">
            {filter}
            <table><thead><tr><th>From</th><th>To</th><th>Used for</th><th>Label</th><th>Cable</th><th>Speed</th><th>PoE</th><th><span className="rk-sr">Edit</span></th></tr></thead>
                <tbody>{rows.map((l) => (
                    <tr key={l.id}><td><button className="rk-link" onClick={() => onSelect(l.a)}>{endName(site, l.a)}</button></td><td><button className="rk-link" onClick={() => onSelect(l.b)}>{endName(site, l.b)}</button></td><td>{l.use}</td><td>{l.label}</td><td><Swatch color={l.color} /></td><td>{l.speed}</td><td>{l.poe ? `${l.poe} W` : ''}</td><td><button className="rk-link" onClick={() => onEdit(l)}>Edit</button></td></tr>
                ))}</tbody></table>
            {!rows.length && <p className="rk-note">{site.links.length ? 'No cables match.' : 'No cables recorded yet.'}</p>}
        </div>
    );
}

function Equipment({ site, onSelect }) {
    const rackName = (d) => site.racks.find((r) => r.id === d.rackId)?.name || 'Not in a rack';
    const text = useCallback((d) => [d.name, d.model, d.ip, d.mac, d.serial, d.notes, KINDS[d.kind]].join(' '), []);
    const [rows, filter] = useFilter(site.devices, text);
    return (
        <div className="rk-tablewrap">
            {filter}
            <table><thead><tr><th>Name</th><th>Model</th><th>Rack</th><th>U</th><th>IP address</th><th>MAC address</th><th>Serial</th><th>Power</th></tr></thead>
                <tbody>{rows.map((d) => <tr key={d.id}><td><button className="rk-link" onClick={() => onSelect({ d: d.id, p: null, s: 'front' })}>{d.name}</button></td><td>{d.model}</td><td>{rackName(d)}</td><td>{d.rackId ? d.u : ''}</td><td>{d.ip}</td><td>{d.mac}</td><td>{d.serial}</td><td>{d.watts ? `${d.watts} W` : ''}</td></tr>)}</tbody></table>
            {!rows.length && <p className="rk-note">{site.devices.length ? 'No equipment matches.' : 'No equipment recorded yet.'}</p>}
        </div>
    );
}

function Jobs({ site, update, onSelect }) {
    const blank = { title: '', due: '', who: '', deviceId: '' };
    const [f, setF] = useState(blank);
    const set = (k) => (v) => setF({ ...f, [k]: v });
    const jobs = [...site.tasks].sort((a, b) => a.done - b.done || (a.due || '9').localeCompare(b.due || '9'));
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return (
        <div className="rk-tablewrap">
            <form className="rk-jobform" onSubmit={(e) => { e.preventDefault(); update(`Added job: ${f.title}`, (s) => { s.tasks.push({ id: uid(), done: false, ...f }); }); setF(blank); }}>
                <Field label="Job" value={f.title} onChange={set('title')} required />
                <Field label="Equipment" value={f.deviceId} onChange={set('deviceId')} options={{ '': 'Whole site', ...Object.fromEntries(site.devices.map((d) => [d.id, d.name])) }} />
                <Field label="Who" value={f.who} onChange={set('who')} />
                <Field label="Due" type="date" value={f.due} onChange={set('due')} />
                <button className="rk-btn primary">Add job</button>
            </form>
            <ul className="rk-jobs">{jobs.map((t) => {
                const d = deviceById(site, t.deviceId);
                return (
                    <li key={t.id} className={t.done ? 'done' : ''}>
                        <label><input type="checkbox" checked={t.done} onChange={() => update(`${t.done ? 'Reopened' : 'Finished'} job: ${t.title}`, (s) => { const x = s.tasks.find((y) => y.id === t.id); x.done = !x.done; })} />{t.title}</label>
                        <small className={!t.done && t.due && t.due < today ? 'late' : ''}>{[t.who, t.due && (!t.done && t.due < today ? `overdue since ${t.due}` : `due ${t.due}`)].filter(Boolean).join(', ')}</small>
                        {d && <button className="rk-link" onClick={() => onSelect({ d: d.id, p: null, s: 'front' })}>{d.name}</button>}
                        <button className="rk-icon" aria-label={`Delete job ${t.title}`} onClick={() => update(`Deleted job: ${t.title}`, (s) => { s.tasks = s.tasks.filter((x) => x.id !== t.id); })}>✕</button>
                    </li>
                );
            })}</ul>
            {!jobs.length && <p className="rk-note">No jobs for this site.</p>}
        </div>
    );
}

function CsvModal({ site, update, onClose }) {
    const [result, setResult] = useState(null);
    const pick = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const text = await file.text(), trial = structuredClone(site), r = importCsv(trial, text);
        if (r.added) update(`Imported ${r.added} rows from ${file.name}`, (s) => Object.assign(s, trial));
        setResult(r);
    };
    const n = fileName(site.name);
    return (
        <Modal title="Import or export spreadsheet" onClose={onClose}>
            <h3>Export</h3>
            <p>CSV files open in Excel. An export from an empty site is a blank template.</p>
            <div className="rk-bar"><button className="rk-btn" onClick={() => download(`${n}-equipment.csv`, devicesCsv(site), 'text/csv')}>Equipment CSV</button><button className="rk-btn" onClick={() => download(`${n}-cables.csv`, linksCsv(site), 'text/csv')}>Cables CSV</button></div>
            <h3>Import</h3>
            <p>Import equipment first, then cables, because cables refer to equipment by name. Rows are added to what is already here. In Excel, choose Save as, then CSV UTF-8.</p>
            <label className="rk-btn primary">Choose a CSV file<input type="file" accept=".csv,text/csv" hidden onChange={pick} /></label>
            {result && <div role="status"><p><b>{result.added} added.</b> {result.problems.length ? `${result.problems.length} need attention:` : 'No problems.'}</p><ul className="rk-problems">{result.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
        </Modal>
    );
}

function Library({ store }) {
    const { doc, update } = store;
    const [edit, setEdit] = useState(null);
    const close = () => setEdit(null);
    return (
        <main className="rk-page">
            <div className="rk-panelhead"><div><h1>Equipment library</h1><p>Define a model once, then reuse it at every site. Changes here don&apos;t alter equipment already placed.</p></div><button className="rk-btn primary" onClick={() => setEdit({})}>Add a model</button></div>
            <div className="rk-tablewrap"><table><thead><tr><th>Model</th><th>Type</th><th>Height</th><th>Width</th><th>Ports</th><th>Power</th></tr></thead>
                <tbody>{doc.library.map((m) => <tr key={m.id}><td><button className="rk-link" onClick={() => setEdit(m)}>{m.name}</button></td><td>{KINDS[m.kind]}</td><td>{m.h}U</td><td>{SLOTS[m.slot]}</td><td>{m.ports}</td><td>{m.watts ? `${m.watts} W` : ''}</td></tr>)}</tbody></table></div>
            {edit && <ModelForm model={edit.id ? edit : null} onClose={close}
                onSave={(m) => { update(`${edit.id ? 'Edited' : 'Added'} model ${m.name}`, '', (d) => { const i = d.library.findIndex((x) => x.id === m.id); i < 0 ? d.library.push(m) : (d.library[i] = m); }); close(); }}
                onDelete={() => { update(`Deleted model ${edit.name}`, '', (d) => { d.library = d.library.filter((x) => x.id !== edit.id); }); close(); }} />}
        </main>
    );
}

function Log({ doc }) {
    return (
        <main className="rk-page"><h1>Activity</h1><p>The last 300 changes.</p>
            <ul className="rk-log">{doc.log.map((e, i) => <li key={e.at + i}><time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time><span>{e.text}<small>{doc.sites.find((s) => s.id === e.siteId)?.name}</small></span></li>)}</ul>
            {!doc.log.length && <p className="rk-note">Nothing has changed yet.</p>}
        </main>
    );
}

function Search({ doc, onPick, onClose }) {
    const [q, setQ] = useState('');
    const hits = useMemo(() => searchDoc(doc, q), [doc, q]);
    return (
        <Modal title="Search" onClose={onClose}>
            <form onSubmit={(e) => { e.preventDefault(); if (hits[0]) onPick(hits[0]); }}><Field label="Device, IP, MAC, cable label or port" value={q} onChange={setQ} type="search" autoFocus placeholder="panel A port 14" /></form>
            <ul className="rk-list">{hits.map((h, i) => <li key={i}><button onClick={() => onPick(h)}><code>{h.type}</code><span>{h.title}<small>{h.sub}</small></span></button></li>)}</ul>
            {q.trim() && !hits.length && <p className="rk-note">Nothing found.</p>}
        </Modal>
    );
}

function DataModal({ store, onClose }) {
    const { doc, sync } = store;
    const [password, setPassword] = useState('');
    const [message, setMessage] = useState('');
    const [incoming, setIncoming] = useState(null);
    const backup = async () => {
        const { json, missing } = await exportJson(doc);
        download(`racks-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
        setMessage(missing ? `Backup saved, but ${missing} photo${missing > 1 ? 's' : ''} could not be read and are not in it.` : 'Backup saved.');
    };
    const read = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try { setIncoming(await readExport(await file.text())); setMessage(''); } catch { setMessage(`${file.name} is not a backup from this app.`); }
    };
    const restore = () => {
        store.update('Restored a backup', '', (d) => Object.assign(d, emptyDoc(), incoming));
        setIncoming(null);
        setMessage('Backup restored. Undo brings back what was here.');
    };
    return (
        <Modal title="Sharing and backup" onClose={onClose}>
            <h3>Sharing between devices</h3>
            {sync.state === 'off' ? (
                <form onSubmit={(e) => { e.preventDefault(); store.connect(password); }}>
                    <p>Your racks are only in this browser. To open them on other devices, enter the shared password set for this server. Anyone with it can view and edit everything.</p>
                    <Field label="Shared password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
                    <button className="rk-btn primary">Turn on sharing</button>
                </form>
            ) : (
                <><p role="status">{{ ok: 'This device is up to date with the shared copy.', busy: 'Saving to the shared copy.', conflict: 'Close this and choose which copy to keep.', error: sync.message }[sync.state]}</p>
                    <div className="rk-bar"><button className="rk-btn" onClick={store.syncNow}>Check now</button><button className="rk-btn" onClick={store.disconnect}>Turn off on this device</button></div></>
            )}
            <h3>Backup</h3>
            <p>One file with every site and photo.</p>
            <div className="rk-bar"><button className="rk-btn" onClick={backup}>Download backup</button><label className="rk-btn">Restore a backup<input type="file" accept=".json,application/json" hidden onChange={read} /></label></div>
            {incoming && <div className="rk-card"><p>Replace the {doc.sites.length} sites here with {incoming.sites.length} from the file?</p><div className="rk-bar"><button className="rk-btn danger" onClick={restore}>Replace</button><button className="rk-btn" onClick={() => setIncoming(null)}>Cancel</button></div></div>}
            {message && <p role="status">{message}</p>}
        </Modal>
    );
}
