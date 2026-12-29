// Pure data logic for the rack app: no React, no browser APIs, so it can be unit tested.

export const KINDS = {
    switch: 'Switch',
    panel: 'Patch panel',
    isp: 'Internet hand-off',
    router: 'Router',
    firewall: 'Firewall',
    server: 'Server',
    storage: 'Storage / NVR',
    ups: 'UPS',
    pdu: 'Power strip (PDU)',
    ap: 'Access point',
    endpoint: 'Endpoint',
    shelf: 'Shelf / blank',
    other: 'Other'
};
export const STATUSES = { confirmed: 'Confirmed', check: 'To confirm', flagged: 'Flagged' };
export const CABLE_COLORS = {
    Blue: '#3b82f6',
    Yellow: '#eab308',
    Green: '#22c55e',
    Red: '#ef4444',
    Orange: '#f97316',
    Purple: '#a855f7',
    Pink: '#ec4899',
    Aqua: '#22d3ee',
    White: '#e5e7eb',
    Grey: '#9ca3af',
    Black: '#475569'
};
export const SPEEDS = ['', '100M', '1G', '2.5G', '5G', '10G', '25G', '40G', '100G'];
export const SLOTS = { full: 'Full width', left: 'Left half', right: 'Right half' };

const model = (id, name, kind, h, ports, extra = {}) => ({
    id, name, kind, h, ports, slot: 'full', watts: 0, poeBudget: 0, capacityW: 0, ...extra
});
export const STARTER_LIBRARY = [
    model('m-sw48p', '48-port PoE switch', 'switch', 1, 52, { watts: 90, poeBudget: 370 }),
    model('m-sw24p', '24-port PoE switch', 'switch', 1, 28, { watts: 45, poeBudget: 190 }),
    model('m-sw24', '24-port switch', 'switch', 1, 24, { watts: 20 }),
    model('m-sw8', '8-port switch (half width)', 'switch', 1, 8, { watts: 8, slot: 'left' }),
    model('m-pp24', '24-port patch panel', 'panel', 1, 24),
    model('m-pp48', '48-port patch panel', 'panel', 2, 48),
    model('m-fw', 'Firewall', 'firewall', 1, 8, { watts: 30 }),
    model('m-rt', 'Router', 'router', 1, 5, { watts: 12 }),
    model('m-isp', 'ISP fibre ONT', 'isp', 1, 1, { watts: 8, slot: 'left' }),
    model('m-srv1', '1U server', 'server', 1, 4, { watts: 180 }),
    model('m-srv2', '2U server', 'server', 2, 6, { watts: 320 }),
    model('m-nas', '2U storage / NVR', 'storage', 2, 2, { watts: 80 }),
    model('m-ups', '2U UPS', 'ups', 2, 1, { capacityW: 1350 }),
    model('m-pdu', '8-way PDU', 'pdu', 1, 0),
    model('m-shelf', 'Shelf / blank panel', 'shelf', 1, 0),
    model('m-ap', 'Access point', 'ap', 1, 1, { watts: 0 }),
    model('m-end', 'PC, phone or camera', 'endpoint', 1, 1)
];

let counter = 0;
export const uid = () =>
    Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 8);

export const emptyDoc = () => ({ version: 1, sites: [], library: structuredClone(STARTER_LIBRARY), log: [] });

// ---------- Ports and links ----------

export const sidesOf = (device) => (device.kind === 'panel' ? ['front', 'rear'] : ['front']);
export const deviceById = (site, id) => site.devices.find((d) => d.id === id);
const isEnd = (e, d, p, s) => e.d === d && e.p === p && e.s === s;
export const linkAt = (site, d, p, s = 'front') =>
    site.links.find((l) => isEnd(l.a, d, p, s) || isEnd(l.b, d, p, s));
export const farEnd = (link, d, p, s) => (isEnd(link.a, d, p, s) ? link.b : link.a);

/** Centre of every port on the faceplate, as fractions of its width and height (0,0 is top left). */
export function portLayout(device) {
    const n = device.ports;
    if (!n) return [];
    const half = device.rackId && device.slot !== 'full';
    const perRowMax = half ? 12 : 26;
    const twoRows = n > perRowMax || (device.kind === 'switch' && n >= 16);
    const rows = Math.max(twoRows ? 2 : 1, Math.ceil(n / perRowMax));
    const cols = Math.ceil(n / rows);
    const left = half ? 0.42 : 0.27;
    const pitch = Math.min((0.98 - left) / cols, half ? 0.075 : 0.042);
    return Array.from({ length: n }, (_, i) => {
        // Switches number top/bottom in pairs, patch panels run left to right.
        const col = device.kind === 'switch' ? Math.floor(i / rows) : i % cols;
        const row = device.kind === 'switch' ? i % rows : Math.floor(i / cols);
        return { p: i + 1, x: left + pitch * (col + 0.5), y: (row + 0.5) / rows, w: pitch * 0.78, h: 0.72 / rows };
    });
}

/** Returns an error message, or '' when both ends exist and are free. */
export function checkLink(site, a, b, ignoreId) {
    for (const e of [a, b]) {
        const d = deviceById(site, e.d);
        if (!d) return 'Pick a device for both ends.';
        if (!Number.isInteger(e.p) || e.p < 1 || e.p > d.ports) return `${d.name} has no port ${e.p || '?'}.`;
        if (!sidesOf(d).includes(e.s)) return `${d.name} has no ${e.s} side.`;
        const used = linkAt(site, e.d, e.p, e.s);
        if (used && used.id !== ignoreId) return `${d.name} port ${e.p}${d.kind === 'panel' ? ` (${e.s})` : ''} is already in use.`;
    }
    if (a.d === b.d && a.p === b.p) return 'A cable needs two different ports.';
    return '';
}

// ---------- Space ----------

const slotsClash = (a, b) => a === 'full' || b === 'full' || a === b;
export function placementError(site, dev, { rackId, u, slot = dev.slot, h = dev.h }) {
    if (!rackId) return '';
    const rack = site.racks.find((r) => r.id === rackId);
    if (!rack) return 'That rack does not exist.';
    if (!Number.isInteger(u) || u < 1 || u + h - 1 > rack.units) return `It does not fit: ${rack.name} has ${rack.units}U.`;
    const hit = site.devices.find(
        (o) => o.id !== dev.id && o.rackId === rackId && u < o.u + o.h && o.u < u + h && slotsClash(slot, o.slot)
    );
    return hit ? `${hit.name} is already there.` : '';
}
export function firstFreeU(site, dev, rackId) {
    const rack = site.racks.find((r) => r.id === rackId);
    for (let u = rack ? rack.units - dev.h + 1 : 0; u >= 1; u--)
        if (!placementError(site, dev, { rackId, u })) return u;
    return null;
}
export function rackStats(site, rackId) {
    const rack = site.racks.find((r) => r.id === rackId);
    const devices = site.devices.filter((d) => d.rackId === rackId);
    const used = new Set();
    devices.forEach((d) => { for (let i = 0; i < d.h; i++) used.add(d.u + i); });
    const gaps = [];
    for (let u = rack.units; u >= 1; u--) {
        if (used.has(u)) continue;
        const top = u;
        while (u > 1 && !used.has(u - 1)) u--;
        gaps.push({ from: u, to: top, size: top - u + 1 });
    }
    gaps.sort((a, b) => b.size - a.size);
    let ports = 0, connected = 0;
    for (const d of devices) {
        ports += d.ports;
        for (let p = 1; p <= d.ports; p++) if (sidesOf(d).some((s) => linkAt(site, d.id, p, s))) connected++;
    }
    const poe = devices.reduce((n, d) => n + poeUsed(site, d), 0);
    return {
        units: rack.units, used: used.size, gaps, ports, connected,
        watts: Math.round(devices.reduce((n, d) => n + d.watts, 0) + poe),
        capacityW: devices.reduce((n, d) => n + d.capacityW, 0)
    };
}
/** PoE is drawn from the switch end of a cable, or the first switch reached through patch panels. */
export function poeUsed(site, device) {
    if (device.kind !== 'switch') return 0;
    return site.links.reduce((n, l) => n + ((l.a.d === device.id || l.b.d === device.id) ? l.poe : 0), 0);
}

// ---------- Tracing ----------

// A patch panel joins front to rear one port at a time; anything else joins all its ports.
const nodeOf = (site, e) => (deviceById(site, e.d)?.kind === 'panel' ? `${e.d}#${e.p}` : e.d);

/** Walks out from every internet hand-off. */
export function traceNetwork(site) {
    const adj = new Map();
    const add = (n, x) => (adj.get(n) || adj.set(n, []).get(n)).push(x);
    for (const l of site.links) {
        const a = nodeOf(site, l.a), b = nodeOf(site, l.b);
        add(a, { to: b, link: l, out: l.a, into: l.b });
        add(b, { to: a, link: l, out: l.b, into: l.a });
    }
    const depth = new Map(), parent = new Map();
    const queue = site.devices.filter((d) => d.kind === 'isp').map((d) => d.id);
    queue.forEach((id) => depth.set(id, 0));
    for (let i = 0; i < queue.length; i++)
        for (const e of adj.get(queue[i]) || [])
            if (!depth.has(e.to)) {
                depth.set(e.to, depth.get(queue[i]) + 1);
                parent.set(e.to, { from: queue[i], ...e });
                queue.push(e.to);
            }
    const tree = new Set([...parent.values()].map((e) => e.link.id));
    const flow = {};
    for (const l of site.links) {
        const a = depth.get(nodeOf(site, l.a)), b = depth.get(nodeOf(site, l.b));
        if (a === undefined || b === undefined) flow[l.id] = { state: 'offline', forward: true };
        else flow[l.id] = { state: tree.has(l.id) ? 'live' : 'loop', forward: a <= b };
    }
    return { depth, parent, flow };
}

/** Steps from the internet to a device (or one port of a patch panel); null when nothing connects them. */
export function pathToInternet(site, deviceId, port, net = traceNetwork(site)) {
    const target = deviceById(site, deviceId);
    if (!target) return null;
    let node = target.kind === 'panel' ? `${deviceId}#${port}` : deviceId;
    if (!net.depth.has(node)) return null;
    const steps = [], links = [];
    let outPort = null;
    for (;;) {
        const e = net.parent.get(node);
        const [id, p] = node.split('#');
        steps.unshift({ device: deviceById(site, id), inPort: e ? e.into.p : null, outPort, panelPort: p ? Number(p) : null });
        if (!e) break;
        links.unshift(e.link.id);
        outPort = e.out.p;
        node = e.from;
    }
    return { steps, links };
}

// ---------- Search ----------

export function searchDoc(doc, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    const test = (...fields) => {
        const text = fields.join(' ').toLowerCase();
        return words.every((w) => text.includes(w));
    };
    for (const site of doc.sites) {
        if (test(site.name, site.address)) hits.push({ type: 'Site', title: site.name, sub: site.address, siteId: site.id });
        for (const d of site.devices)
            if (test(d.name, d.model, d.ip, d.mac, d.serial, d.notes, KINDS[d.kind]))
                hits.push({ type: 'Device', title: d.name, sub: [site.name, d.model, d.ip].filter(Boolean).join(' · '), siteId: site.id, d: d.id });
        for (const l of site.links) {
            const a = deviceById(site, l.a.d), b = deviceById(site, l.b.d);
            const ends = `${a.name} port ${l.a.p} → ${b.name} port ${l.b.p}`;
            if (test(ends, l.use, l.label, l.color, l.notes))
                hits.push({ type: 'Cable', title: l.use || l.label || ends, sub: `${ends}${l.label ? ` · ${l.label}` : ''}`, siteId: site.id, ...l.a });
        }
    }
    // Asking about a port means asking what is plugged in, so cables come first.
    if (words.includes('port')) hits.sort((a, b) => (b.type === 'Cable') - (a.type === 'Cable'));
    return hits.slice(0, 40);
}

// ---------- Reading files the user brings in ----------

const str = (v, max = 5000) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
const num = (v, min, max, fallback = min) => {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
    return v !== '' && v != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const int = (v, min, max, fallback) => Math.round(num(v, min, max, fallback));
const pick = (v, options, fallback) => (Object.hasOwn(options, v) ? v : fallback);
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const ID = /^[\w-]{1,80}$/;
const okId = (v) => (typeof v === 'string' && ID.test(v) ? v : uid());
const photoIds = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && ID.test(x)) : []);

export function cleanModel(m) {
    return {
        id: okId(m.id), name: str(m.name, 200) || 'Unnamed model', kind: pick(m.kind, KINDS, 'other'),
        h: int(m.h, 1, 60, 1), ports: int(m.ports, 0, 96, 0), slot: pick(m.slot, SLOTS, 'full'),
        watts: num(m.watts, 0, 20000), poeBudget: num(m.poeBudget, 0, 20000), capacityW: num(m.capacityW, 0, 100000)
    };
}
export function cleanDevice(d) {
    const { id, ...base } = cleanModel(d);
    return {
        ...base, id, name: str(d.name, 200) || 'Unnamed device', model: str(d.model, 200),
        rackId: typeof d.rackId === 'string' ? d.rackId : null, u: int(d.u, 1, 60, 1),
        ip: str(d.ip, 200), mac: str(d.mac, 200), serial: str(d.serial, 200), notes: str(d.notes),
        status: pick(d.status, STATUSES, 'check'), photos: photoIds(d.photos)
    };
}
export function cleanLink(l) {
    const end = (e) => ({ d: str(e?.d, 80), p: int(e?.p, 0, 96, 0), s: e?.s === 'rear' ? 'rear' : 'front' });
    return {
        id: okId(l.id), a: end(l.a), b: end(l.b), use: str(l.use, 300), label: str(l.label, 100),
        color: pick(l.color, CABLE_COLORS, 'Blue'), speed: SPEEDS.includes(l.speed) ? l.speed : '',
        poe: num(l.poe, 0, 200), notes: str(l.notes), photos: photoIds(l.photos)
    };
}
/** Rebuilds a document from untrusted JSON, dropping whatever does not fit. Throws if it is not one of ours. */
export function cleanDoc(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sites)) throw new Error('This is not a rack export file.');
    const sites = list(raw.sites).map((s) => {
        const site = {
            id: okId(s.id), name: str(s.name, 200) || 'Unnamed site', address: str(s.address, 500), notes: str(s.notes),
            racks: list(s.racks).map((r) => ({ id: okId(r.id), name: str(r.name, 200) || 'Rack', room: str(r.room, 200), units: int(r.units, 1, 60, 42) })),
            devices: [], links: [],
            tasks: list(s.tasks).map((t) => ({ id: okId(t.id), title: str(t.title, 300), due: str(t.due, 10), who: str(t.who, 100), deviceId: str(t.deviceId, 80), done: t.done === true }))
        };
        for (const d of list(s.devices).map(cleanDevice)) {
            if (deviceById(site, d.id)) continue;
            if (d.rackId && placementError(site, d, d)) d.rackId = null;
            site.devices.push(d);
        }
        for (const l of list(s.links).map(cleanLink)) if (!checkLink(site, l.a, l.b)) site.links.push(l);
        return site;
    });
    return {
        version: 1, sites, library: Array.isArray(raw.library) ? list(raw.library).map(cleanModel) : structuredClone(STARTER_LIBRARY),
        log: list(raw.log).slice(0, 300).map((e) => ({ at: str(e.at, 40), text: str(e.text, 300), siteId: str(e.siteId, 80) }))
    };
}

// ---------- CSV ----------

const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t]/.test(s)) s = `'${s}`; // stops spreadsheets running a name as a formula
    return /[",;\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const toCsv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

export function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    const head = text.split(/\r?\n/, 1)[0];
    const count = (c) => head.split(c).length;
    const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [], cur = '', quoted = false;
    const endCell = () => { row.push(cur.trim().replace(/^'(?=[=+\-@\t])/, '')); cur = ''; };
    const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"') cur += c;
            else if (text[i + 1] === '"') { cur += '"'; i++; }
            else quoted = false;
        } else if (c === '"' && !cur.trim()) { quoted = true; cur = ''; }
        else if (c === sep) endCell();
        else if (c === '\n') endRow();
        else if (c !== '\r') cur += c;
    }
    endRow();
    const names = (rows.shift() || []).map((h) => h.toLowerCase());
    return rows.map((r) => Object.fromEntries(names.map((h, i) => [h, r[i] ?? ''])));
}

export const DEVICE_COLUMNS = ['rack', 'room', 'rack units', 'name', 'model', 'type', 'u', 'height', 'slot', 'ports', 'ip', 'mac', 'serial', 'watts', 'poe budget', 'ups capacity', 'status', 'notes'];
export const LINK_COLUMNS = ['from device', 'from port', 'from side', 'to device', 'to port', 'to side', 'used for', 'label', 'color', 'speed', 'poe watts', 'notes'];

export const devicesCsv = (site) => toCsv([DEVICE_COLUMNS, ...site.devices.map((d) => {
    const r = site.racks.find((x) => x.id === d.rackId);
    return [r?.name, r?.room, r?.units, d.name, d.model, d.kind, r ? d.u : '', d.h, d.slot, d.ports, d.ip, d.mac, d.serial, d.watts, d.poeBudget, d.capacityW, d.status, d.notes];
})]);
export const linksCsv = (site) => toCsv([LINK_COLUMNS, ...site.links.map((l) => [
    deviceById(site, l.a.d).name, l.a.p, l.a.s, deviceById(site, l.b.d).name, l.b.p, l.b.s, l.use, l.label, l.color, l.speed, l.poe || '', l.notes
])]);

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const findKey = (options, value, fallback) =>
    Object.keys(options).find((k) => same(k, value) || (typeof options[k] === 'string' && same(options[k], value))) || fallback;

/** Adds rows to the site in place. Returns { added, problems } so nothing is skipped silently. */
export function importCsv(site, text) {
    const rows = parseCsv(text);
    const problems = [];
    let added = 0;
    if (!rows.length) return { added, problems: ['The file has no rows under its heading line.'] };
    if ('from device' in rows[0]) {
        rows.forEach((r, i) => {
            const end = (w) => {
                const named = site.devices.filter((x) => same(x.name, r[`${w} device`] || ''));
                return { d: named.length === 1 ? named[0].id : '', p: int(r[`${w} port`], 0, 96, 0), s: same(r[`${w} side`] || '', 'rear') ? 'rear' : 'front', count: named.length };
            };
            const a = end('from'), b = end('to');
            const bad = [['from', a], ['to', b]].find(([, e]) => e.count !== 1);
            const error = bad
                ? `${bad[1].count ? 'more than one device is' : 'no device is'} called "${r[`${bad[0]} device`] || ''}".`
                : checkLink(site, a, b);
            if (error) return problems.push(`Row ${i + 2}: ${error}`);
            site.links.push(cleanLink({ a, b, use: r['used for'], label: r.label, color: findKey(CABLE_COLORS, r.color || r.colour || '', 'Blue'), speed: (r.speed || '').toUpperCase(), poe: r['poe watts'], notes: r.notes }));
            added++;
        });
    } else if ('name' in rows[0]) {
        rows.forEach((r, i) => {
            if (!r.name) return problems.push(`Row ${i + 2}: no name.`);
            const d = cleanDevice({
                name: r.name, model: r.model, kind: findKey(KINDS, r.type || '', 'other'), h: r.height, ports: r.ports,
                slot: findKey(SLOTS, r.slot || '', 'full'), ip: r.ip, mac: r.mac, serial: r.serial, watts: r.watts,
                poeBudget: r['poe budget'], capacityW: r['ups capacity'], notes: r.notes, status: findKey(STATUSES, r.status || '', 'check')
            });
            if (r.rack) {
                let rack = site.racks.find((x) => same(x.name, r.rack) && (!r.room || same(x.room, r.room)));
                if (!rack) site.racks.push((rack = { id: uid(), name: r.rack, room: r.room || '', units: int(r['rack units'], 1, 60, 42) }));
                const u = r.u ? Number(r.u) : firstFreeU(site, d, rack.id);
                const error = u ? placementError(site, d, { rackId: rack.id, u }) : 'the rack is full.';
                if (error) problems.push(`Row ${i + 2}: ${d.name} was added outside the rack. ${error}`);
                else Object.assign(d, { rackId: rack.id, u });
            }
            site.devices.push(d);
            added++;
        });
    } else problems.push('The first line must be column headings. Export a file from here to see the format.');
    return { added, problems };
}
