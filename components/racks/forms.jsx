'use client';
import { useState } from 'react';
import {
    CABLE_COLORS, KINDS, SLOTS, SPEEDS, STATUSES, checkLink, cleanDevice, cleanLink, cleanModel, deviceById, firstFreeU, linkAt, placementError, sidesOf, uid
} from '../../lib/racks/model.js';
import { Field, Modal, Photos } from './ui.jsx';

const useForm = (initial) => {
    const [f, setF] = useState(initial);
    return [f, (key) => (value) => setF((old) => ({ ...old, [key]: value })), setF];
};
const Actions = ({ onClose, label = 'Save', children }) => (
    <footer>
        {children}
        <span className="rk-grow" />
        <button type="button" className="rk-btn" onClick={onClose}>Cancel</button>
        <button className="rk-btn primary">{label}</button>
    </footer>
);
const submit = (fn) => (e) => { e.preventDefault(); fn(); };

export function SiteForm({ site, onSave, onClose }) {
    const [f, set] = useForm(site || { name: '', address: '', notes: '' });
    return (
        <Modal title={site ? 'Edit site' : 'Add a site'} onClose={onClose}>
            <form onSubmit={submit(() => onSave({ name: f.name.trim(), address: f.address, notes: f.notes }))}>
                <div className="rk-grid">
                    <Field label="Name" value={f.name} onChange={set('name')} required autoFocus />
                    <Field label="Address" value={f.address} onChange={set('address')} />
                    <Field area label="Notes" value={f.notes} onChange={set('notes')} hint="Access, alarm contact, who to call. Don't store passwords here." />
                </div>
                <Actions onClose={onClose} label={site ? 'Save' : 'Add site'} />
            </form>
        </Modal>
    );
}

export function RackForm({ site, rack, onSave, onDelete, onClose }) {
    const [f, set] = useForm(rack || { name: '', room: '', units: 42 });
    const top = rack ? Math.max(1, ...site.devices.filter((d) => d.rackId === rack.id).map((d) => d.u + d.h - 1)) : 1;
    return (
        <Modal title={rack ? 'Edit rack' : 'Add a rack'} onClose={onClose}>
            <form onSubmit={submit(() => onSave({ name: f.name.trim(), room: f.room, units: Number(f.units) }))}>
                <div className="rk-grid">
                    <Field label="Name" value={f.name} onChange={set('name')} required autoFocus />
                    <Field label="Room" value={f.room} onChange={set('room')} />
                    <Field label="Height in U" type="number" min={top} max="60" required value={f.units} onChange={set('units')} hint={top > 1 ? `Equipment reaches U${top}.` : undefined} />
                </div>
                <Actions onClose={onClose} label={rack ? 'Save' : 'Add rack'}>
                    {rack && <button type="button" className="rk-btn danger" onClick={onDelete}>Delete rack</button>}
                </Actions>
            </form>
        </Modal>
    );
}

function ModelFields({ f, set }) {
    return (
        <>
            <Field label="Type" value={f.kind} onChange={set('kind')} options={KINDS} />
            <Field label="Ports" type="number" min="0" max="96" required value={f.ports} onChange={set('ports')} />
            <Field label="Height in U" type="number" min="1" max="60" required value={f.h} onChange={set('h')} />
            <Field label="Width" value={f.slot} onChange={set('slot')} options={SLOTS} />
            <Field label="Power draw (W)" type="number" min="0" step="any" value={f.watts} onChange={set('watts')} hint="Without PoE" />
            {f.kind === 'switch' && <Field label="PoE budget (W)" type="number" min="0" step="any" value={f.poeBudget} onChange={set('poeBudget')} />}
            {f.kind === 'ups' && <Field label="UPS capacity (W)" type="number" min="0" step="any" value={f.capacityW} onChange={set('capacityW')} />}
        </>
    );
}

export function ModelForm({ model, onSave, onDelete, onClose }) {
    const [f, set] = useForm(model || { name: '', kind: 'switch', h: 1, ports: 24, slot: 'full', watts: 0, poeBudget: 0, capacityW: 0 });
    return (
        <Modal title={model ? 'Edit model' : 'Add a model'} onClose={onClose}>
            <form onSubmit={submit(() => onSave(cleanModel(f)))}>
                <div className="rk-grid">
                    <Field label="Make and model" value={f.name} onChange={set('name')} required autoFocus />
                    <ModelFields f={f} set={set} />
                </div>
                <Actions onClose={onClose}>
                    {model && <button type="button" className="rk-btn danger" onClick={onDelete}>Delete model</button>}
                </Actions>
            </form>
        </Modal>
    );
}

export function DeviceForm({ site, library, device, rackId, onSave, onDelete, onClose }) {
    const [f, set, setF] = useForm(() => device || {
        id: uid(), name: '', model: '', kind: 'switch', h: 1, ports: 24, slot: 'full', watts: 0, poeBudget: 0, capacityW: 0,
        rackId: rackId || null, u: '', ip: '', mac: '', serial: '', notes: '', status: 'confirmed', photos: []
    });
    const [error, setError] = useState('');
    const choose = (id) => {
        const m = library.find((x) => x.id === id);
        if (m) setF((old) => ({ ...old, ...m, id: old.id, model: m.name, name: old.name }));
    };
    const save = () => {
        const d = cleanDevice({ ...f, rackId: f.rackId || null, u: f.u || 1 });
        if (d.rackId) {
            const u = f.u ? d.u : firstFreeU(site, d, d.rackId);
            if (!u) return setError('There is no free space of that height in this rack.');
            const problem = placementError(site, d, { rackId: d.rackId, u });
            if (problem) return setError(problem);
            d.u = u;
        }
        const lost = site.links.filter((l) => [l.a, l.b].some((e) => e.d === d.id && (e.p > d.ports || !sidesOf(d).includes(e.s))));
        if (lost.length) return setError(`${lost.length} connected cable${lost.length > 1 ? 's use' : ' uses'} ports this change would remove. Disconnect first.`);
        onSave(d);
    };
    return (
        <Modal title={device ? `Edit ${device.name}` : 'Add equipment'} onClose={onClose}>
            <form onSubmit={submit(save)}>
                <div className="rk-grid">
                    <Field label="Start from a model" value={library.find((m) => m.name === f.model)?.id || ''} onChange={choose}
                        options={{ '': 'Choose a model', ...Object.fromEntries(library.map((m) => [m.id, m.name])) }} />
                    <Field label="Name" value={f.name} onChange={set('name')} required placeholder="Core Switch SW1" />
                    <Field label="Rack" value={f.rackId || ''} onChange={set('rackId')} options={{ '': 'Not in a rack', ...Object.fromEntries(site.racks.map((r) => [r.id, r.name])) }} />
                    {f.rackId && <Field label="Lowest U it fills" type="number" min="1" max="60" value={f.u} onChange={set('u')} hint="Leave empty for the first free space" />}
                    <ModelFields f={f} set={set} />
                    <Field label="Make and model" value={f.model} onChange={set('model')} />
                    <Field label="Status" value={f.status} onChange={set('status')} options={STATUSES} />
                    <Field label="IP address" value={f.ip} onChange={set('ip')} />
                    <Field label="MAC address" value={f.mac} onChange={set('mac')} />
                    <Field label="Serial number" value={f.serial} onChange={set('serial')} />
                    <Field area label="Notes" value={f.notes} onChange={set('notes')} />
                </div>
                <Photos ids={f.photos} onChange={set('photos')} />
                {error && <p className="rk-error" role="alert">{error}</p>}
                <Actions onClose={onClose} label={device ? 'Save' : 'Add equipment'}>
                    {device && <button type="button" className="rk-btn danger" onClick={onDelete}>Delete</button>}
                </Actions>
            </form>
        </Modal>
    );
}

const freePorts = (site, d, s, ignoreId) =>
    Array.from({ length: d?.ports || 0 }, (_, i) => i + 1).filter((p) => { const l = linkAt(site, d.id, p, s); return !l || l.id === ignoreId; });

export function LinkForm({ site, link, from, onSave, onDelete, onClose }) {
    const [f, set, setF] = useForm(() => link || {
        id: uid(), a: from || { d: '', p: 0, s: 'front' }, b: { d: '', p: 0, s: 'front' }, use: '', label: '', color: 'Blue', speed: '1G', poe: '', notes: '', photos: []
    });
    const [error, setError] = useState('');
    const devices = site.devices.filter((d) => d.ports);
    const end = (key, title) => {
        const e = f[key], d = deviceById(site, e.d);
        const change = (patch) => setF((old) => {
            const n = { ...old[key], ...patch }, dev = deviceById(site, n.d);
            if (dev && !sidesOf(dev).includes(n.s)) n.s = 'front';
            const free = dev ? freePorts(site, dev, n.s, old.id) : [];
            if (!free.includes(n.p)) n.p = free[0] || 0;
            return { ...old, [key]: n };
        });
        const free = freePorts(site, d, e.s, f.id);
        return (
            <fieldset>
                <legend>{title}</legend>
                <Field label="Device" value={e.d} onChange={(v) => change({ d: v })} required options={{ '': 'Choose a device', ...Object.fromEntries(devices.map((x) => [x.id, x.name])) }} />
                {d?.kind === 'panel' && <Field label="Side" value={e.s} onChange={(v) => change({ s: v })} options={{ front: 'Front', rear: 'Rear (wall cabling)' }} />}
                {d && <Field label="Port" value={e.p} onChange={(v) => change({ p: Number(v) })} options={free.length ? free.map(String) : { 0: 'No free ports' }} />}
            </fieldset>
        );
    };
    const save = () => {
        const l = cleanLink(f), problem = checkLink(site, l.a, l.b, l.id);
        if (problem) return setError(problem);
        onSave(l);
    };
    return (
        <Modal title={link ? 'Edit cable' : 'Connect a cable'} onClose={onClose}>
            <form onSubmit={submit(save)}>
                <div className="rk-ends">{end('a', 'From')}{end('b', 'To')}</div>
                <div className="rk-grid">
                    <Field label="Used for" value={f.use} onChange={set('use')} placeholder="Reception access point" />
                    <Field label="Cable label" value={f.label} onChange={set('label')} placeholder="A-01" />
                    <Field label="Cable color" value={f.color} onChange={set('color')} options={Object.keys(CABLE_COLORS)} />
                    <Field label="Speed" value={f.speed} onChange={set('speed')} options={SPEEDS} />
                    <Field label="PoE draw (W)" type="number" min="0" max="200" step="any" value={f.poe} onChange={set('poe')} hint="Enter it on the switch-side cable" />
                    <Field area label="Notes" value={f.notes} onChange={set('notes')} />
                </div>
                <Photos ids={f.photos} onChange={set('photos')} />
                {error && <p className="rk-error" role="alert">{error}</p>}
                <Actions onClose={onClose} label={link ? 'Save' : 'Connect'}>
                    {link && <button type="button" className="rk-btn danger" onClick={onDelete}>Disconnect</button>}
                </Actions>
            </form>
        </Modal>
    );
}
