'use client';
import { CABLE_COLORS, KINDS, STATUSES, deviceById, farEnd, linkAt, pathToInternet, poeUsed, rackStats, sidesOf } from '../../lib/racks/model.js';
import { Photos } from './ui.jsx';

const Row = ({ k, children }) => (children ? <><dt>{k}</dt><dd>{children}</dd></> : null);
export const endName = (site, e) => {
    const d = deviceById(site, e.d);
    return `${d.name}, port ${e.p}${d.kind === 'panel' ? ` (${e.s})` : ''}`;
};
export const Swatch = ({ color }) => <><i className="rk-swatch" style={{ background: CABLE_COLORS[color] }} />{color}</>;

function LinkFacts({ site, link, at }) {
    const far = farEnd(link, at.d, at.p, at.s), d = deviceById(site, far.d);
    return (
        <>
            <p className="rk-to">to <b>{endName(site, far)}</b></p>
            <dl>
                <Row k="Used for">{link.use}</Row>
                <Row k="Cable"><Swatch color={link.color} /></Row>
                <Row k="Label">{link.label}</Row>
                <Row k="Speed">{link.speed}</Row>
                <Row k="PoE">{link.poe ? `${link.poe} W` : ''}</Row>
                <Row k="Far end IP">{d.ip}</Row>
                <Row k="Far end MAC">{d.mac}</Row>
                <Row k="Notes">{link.notes}</Row>
            </dl>
        </>
    );
}

export function Tooltip({ site, hover }) {
    const d = hover && deviceById(site, hover.d);
    if (!d) return null;
    const link = hover.p && linkAt(site, d.id, hover.p, hover.s);
    const right = hover.x > innerWidth - 300, low = hover.y > innerHeight - 260;
    return (
        <div className="rk-tip" style={{ [right ? 'right' : 'left']: right ? innerWidth - hover.x + 14 : hover.x + 14, [low ? 'bottom' : 'top']: low ? innerHeight - hover.y + 14 : hover.y + 14 }}>
            <b>{d.name}{hover.p ? `, port ${hover.p}${d.kind === 'panel' ? ` (${hover.s})` : ''}` : ''}</b>
            {link ? <LinkFacts site={site} link={link} at={hover} /> : <p>{hover.p ? 'Nothing connected' : [d.model, d.ip].filter(Boolean).join(' · ') || KINDS[d.kind]}</p>}
        </div>
    );
}

export function RackSummary({ site, rack, onSelect, onEdit }) {
    const s = rackStats(site, rack.id);
    const devices = site.devices.filter((d) => d.rackId === rack.id).sort((a, b) => b.u - a.u);
    return (
        <>
            <div className="rk-panelhead"><div><h2>{rack.name}</h2><p>{[rack.room, `${rack.units}U`].filter(Boolean).join(' · ')}</p></div><button className="rk-btn" onClick={onEdit}>Edit rack</button></div>
            <dl>
                <Row k="Space">{`${s.used} of ${s.units}U used`}</Row>
                <Row k="Largest gap">{s.gaps[0] ? `${s.gaps[0].size}U at U${s.gaps[0].from}${s.gaps[0].size > 1 ? `–U${s.gaps[0].to}` : ''}` : 'Rack is full'}</Row>
                <Row k="Ports">{`${s.connected} of ${s.ports} connected`}</Row>
                <Row k="Power">{`${s.watts} W${s.capacityW ? ` of ${s.capacityW} W UPS capacity` : ''}`}</Row>
            </dl>
            {s.capacityW > 0 && s.watts > s.capacityW * 0.8 && <p className="rk-warn">{s.watts > s.capacityW ? 'This rack draws more than its UPS can carry.' : 'This rack uses over 80% of its UPS capacity.'}</p>}
            <h3>Equipment</h3>
            {devices.length ? (
                <ul className="rk-list">{devices.map((d) => (
                    <li key={d.id}><button onClick={() => onSelect({ d: d.id, p: null, s: 'front' })}>
                        <code>U{d.u}</code><span>{d.name}<small>{d.model || KINDS[d.kind]}</small></span>
                        {d.status !== 'confirmed' && <em className={d.status}>{STATUSES[d.status]}</em>}
                    </button></li>
                ))}</ul>
            ) : <p className="rk-note">Nothing in this rack yet.</p>}
        </>
    );
}

export function DeviceDetails({ site, selected, onSelect, onEdit, onConnect, onEditLink }) {
    const d = deviceById(site, selected.d), rack = site.racks.find((r) => r.id === d.rackId);
    const port = selected.p && selected.p <= d.ports ? selected.p : null;
    const sides = selected.s === 'rear' ? ['rear', 'front'] : ['front', 'rear'];
    const path = d.kind === 'panel' && !port ? null : pathToInternet(site, d.id, port);
    const poe = poeUsed(site, d);
    return (
        <>
            <div className="rk-panelhead">
                <div><h2>{d.name}</h2><p>{[d.model || KINDS[d.kind], rack ? `${rack.name} U${d.u}` : 'Not in a rack'].join(' · ')}</p></div>
                <button className="rk-icon" aria-label="Close details" onClick={() => onSelect(null)}>✕</button>
            </div>
            {port ? sides.filter((s) => sidesOf(d).includes(s)).map((s) => {
                const link = linkAt(site, d.id, port, s), at = { d: d.id, p: port, s };
                return (
                    <section key={s} className="rk-card">
                        <h3>Port {port}{d.kind === 'panel' ? `, ${s}` : ''}</h3>
                        {link ? (
                            <>
                                <LinkFacts site={site} link={link} at={at} />
                                <Photos ids={link.photos} />
                                <div className="rk-bar"><button className="rk-btn" onClick={() => onEditLink(link)}>Edit cable</button><button className="rk-btn" onClick={() => onSelect(farEnd(link, d.id, port, s))}>Go to far end</button></div>
                            </>
                        ) : <><p className="rk-note">Nothing connected.</p><button className="rk-btn primary" onClick={() => onConnect(at)}>Connect a cable</button></>}
                    </section>
                );
            }) : null}
            {(!port || d.kind !== 'panel') && (
                <dl>
                    <Row k="Status">{STATUSES[d.status]}</Row>
                    <Row k="IP address">{d.ip}</Row>
                    <Row k="MAC address">{d.mac}</Row>
                    <Row k="Serial">{d.serial}</Row>
                    <Row k="Power">{d.watts ? `${d.watts} W` : ''}</Row>
                    <Row k="PoE">{d.poeBudget || poe ? `${Math.round(poe * 10) / 10} W used${d.poeBudget ? ` of ${d.poeBudget} W` : ''}` : ''}</Row>
                    <Row k="Notes">{d.notes}</Row>
                </dl>
            )}
            {d.poeBudget > 0 && poe > d.poeBudget && <p className="rk-warn">PoE draw is over this switch&apos;s budget.</p>}
            <Photos ids={d.photos} />
            <div className="rk-bar"><button className="rk-btn" onClick={onEdit}>Edit equipment</button></div>
            {d.ports > 0 && (
                <>
                    <h3>Ports</h3>
                    <div className="rk-ports">{Array.from({ length: d.ports }, (_, i) => i + 1).map((p) => {
                        const links = sidesOf(d).map((s) => linkAt(site, d.id, p, s)).filter(Boolean);
                        return <button key={p} aria-pressed={p === port} aria-label={`Port ${p}, ${links.length ? 'in use' : 'free'}`} className={links.some((l) => l.poe) ? 'poe' : links.length ? 'used' : ''} onClick={() => onSelect({ d: d.id, p, s: 'front' })}>{p}</button>;
                    })}</div>
                </>
            )}
            <h3>Path from the internet</h3>
            {path ? (
                <ol className="rk-path">{path.steps.map((s) => (
                    <li key={s.device.id + s.panelPort}><button onClick={() => onSelect({ d: s.device.id, p: s.panelPort, s: 'front' })}>{s.device.name}</button>
                        <small>{s.panelPort ? `Port ${s.panelPort}` : [s.inPort && `in port ${s.inPort}`, s.outPort && `out port ${s.outPort}`].filter(Boolean).join(', ')}</small></li>
                ))}</ol>
            ) : <p className="rk-note">{d.kind === 'panel' && !port ? 'Pick a port to trace it.' : 'No recorded cables lead from here to an internet hand-off.'}</p>}
        </>
    );
}
