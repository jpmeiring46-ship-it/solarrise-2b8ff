import { cleanDoc, STARTER_LIBRARY } from './model.js';

/** A fictional office, so the app can be tried before any real data goes in. */
export function sampleSite() {
    const dev = (id, name, modelId, rackId, u, extra = {}) => {
        const { id: _, name: model, ...m } = STARTER_LIBRARY.find((x) => x.id === modelId);
        return { ...m, id, name, model, rackId, u, status: 'confirmed', ...extra };
    };
    const links = [];
    const link = (a, b, use, extra = {}) => {
        const end = (t) => { const [d, p, s] = t.split(':'); return { d, p: Number(p), s: s || 'front' }; };
        links.push({ id: `s-l${links.length}`, a: end(a), b: end(b), use, speed: '1G', color: 'Blue', ...extra });
    };
    const devices = [
        dev('s-isp', 'Fibre ONT', 'm-isp', 's-r1', 24, { notes: 'Provider equipment. Do not power off.' }),
        dev('s-fw', 'Firewall FW1', 'm-fw', 's-r1', 23, { ip: '192.0.2.1' }),
        dev('s-ppa', 'Patch Panel A', 'm-pp24', 's-r1', 21),
        dev('s-sw1', 'Core Switch SW1', 'm-sw48p', 's-r1', 20, { ip: '192.0.2.2', mac: '00:00:5E:00:53:01' }),
        dev('s-ppb', 'Patch Panel B', 'm-pp24', 's-r1', 19),
        dev('s-sw2', 'Office Switch SW2', 'm-sw24', 's-r1', 17, { ip: '192.0.2.3' }),
        dev('s-nvr', 'Camera recorder', 'm-nas', 's-r1', 12, { ip: '192.0.2.20' }),
        dev('s-srv1', 'Host HV1', 'm-srv2', 's-r1', 8, { ip: '192.0.2.10' }),
        dev('s-srv2', 'Host HV2', 'm-srv1', 's-r1', 7, { ip: '192.0.2.11', status: 'check' }),
        dev('s-ups', 'UPS 1', 'm-ups', 's-r1', 1),
        dev('s-ppw', 'Warehouse Panel', 'm-pp24', 's-r2', 9),
        dev('s-sw3', 'Warehouse Switch SW3', 'm-sw24p', 's-r2', 8, { ip: '192.0.2.4', status: 'flagged', notes: 'Fan is noisy.' }),
        dev('s-ups2', 'UPS 2', 'm-ups', 's-r2', 1),
        ...['Reception AP', 'Boardroom AP', 'Warehouse AP'].map((n, i) => dev(`s-ap${i}`, n, 'm-ap', null, 1)),
        ...['Front desk PC', 'Gate camera', 'Label printer'].map((n, i) => dev(`s-e${i}`, n, 'm-end', null, 1))
    ];
    link('s-isp:1', 's-fw:1', 'Internet in', { color: 'Red', label: 'WAN-1' });
    link('s-fw:2', 's-sw1:48', 'Firewall to core', { color: 'Red', label: 'CORE-1' });
    link('s-sw1:49', 's-sw2:24', 'Uplink to SW2', { color: 'Aqua', label: 'UP-2' });
    link('s-sw1:50', 's-sw3:25', 'Uplink to warehouse', { color: 'Aqua', speed: '10G', label: 'UP-3' });
    link('s-sw1:51', 's-srv1:1', 'HV1 data', { color: 'Yellow', speed: '10G', label: 'HV1-A' });
    link('s-sw1:52', 's-srv2:1', 'HV2 data', { color: 'Yellow', speed: '10G', label: 'HV2-A' });
    link('s-sw2:23', 's-srv2:2', 'HV2 backup path', { color: 'Yellow', label: 'HV2-B' });
    link('s-sw1:46', 's-nvr:1', 'Recorder', { color: 'Green', label: 'NVR-1' });
    link('s-sw1:1', 's-ppa:1', 'Reception AP', { label: 'A-01', poe: 9.5 });
    link('s-ppa:1:rear', 's-ap0:1', 'Reception AP', { color: 'Grey', label: 'A-01' });
    link('s-sw1:3', 's-ppa:2', 'Boardroom AP', { label: 'A-02', poe: 11 });
    link('s-ppa:2:rear', 's-ap1:1', 'Boardroom AP', { color: 'Grey', label: 'A-02' });
    link('s-sw1:5', 's-ppa:3', 'Gate camera', { color: 'Green', label: 'A-03', poe: 6 });
    link('s-ppa:3:rear', 's-e1:1', 'Gate camera', { color: 'Grey', label: 'A-03' });
    link('s-sw2:1', 's-ppb:1', 'Front desk PC', { label: 'B-01' });
    link('s-ppb:1:rear', 's-e0:1', 'Front desk PC', { color: 'Grey', label: 'B-01' });
    link('s-sw3:1', 's-ppw:1', 'Warehouse AP', { label: 'W-01', poe: 12 });
    link('s-ppw:1:rear', 's-ap2:1', 'Warehouse AP', { color: 'Grey', label: 'W-01' });
    link('s-sw3:2', 's-ppw:2', 'Label printer', { label: 'W-02', speed: '100M' });
    link('s-ppw:2:rear', 's-e2:1', 'Label printer', { color: 'Grey', label: 'W-02' });
    return cleanDoc({
        sites: [{
            id: 'sample-office', name: 'Sample office (fictional)', address: '1 Example Street',
            racks: [
                { id: 's-r1', name: 'Main rack', room: 'Server room', units: 24 },
                { id: 's-r2', name: 'Warehouse cabinet', room: 'Warehouse', units: 12 }
            ],
            devices, links,
            tasks: [{ id: 's-t1', title: 'Replace noisy fan in SW3', deviceId: 's-sw3', due: '', who: '', done: false }]
        }]
    }).sites[0];
}
