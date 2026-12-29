import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from './model.js';
import { sampleSite } from './sample.js';

test('sample is valid: every device placed, every cable kept', () => {
    const s = sampleSite();
    assert.equal(s.links.length, 20);
    assert.equal(s.devices.filter((d) => !d.rackId).length, 6);
});
test('trace passes through a panel one port at a time', () => {
    const s = sampleSite();
    const path = m.pathToInternet(s, 's-ap0');
    assert.deepEqual(path.steps.map((x) => x.device.name), ['Fibre ONT', 'Firewall FW1', 'Core Switch SW1', 'Patch Panel A', 'Reception AP']);
    assert.deepEqual([path.steps[2].inPort, path.steps[2].outPort], [48, 1]);
    assert.equal(m.pathToInternet(s, 's-ppa', 9), null);
});
test('redundant cable is a loop, cut-off device is offline', () => {
    const s = sampleSite();
    const flow = Object.values(m.traceNetwork(s).flow).map((f) => f.state);
    assert.equal(flow.filter((x) => x === 'loop').length, 1);
    s.links = s.links.filter((l) => l.use !== 'Internet in');
    assert.ok(Object.values(m.traceNetwork(s).flow).every((f) => f.state === 'offline'));
});
test('placement refuses overlap and overflow, allows two halves', () => {
    const s = sampleSite();
    const d = m.cleanDevice({ name: 'x', h: 2, ports: 1 });
    assert.match(m.placementError(s, d, { rackId: 's-r1', u: 20 }), /already there/);
    assert.match(m.placementError(s, d, { rackId: 's-r1', u: 24 }), /does not fit/);
    assert.equal(m.placementError(s, { ...d, h: 1, slot: 'right' }, { rackId: 's-r1', u: 24 }), '');
    assert.equal(m.firstFreeU(s, d, 's-r1'), 15);
});
test('a port cannot be used twice, or be missing', () => {
    const s = sampleSite();
    const free = { d: 's-sw1', p: 30, s: 'front' };
    assert.match(m.checkLink(s, { d: 's-sw1', p: 1, s: 'front' }, free), /in use/);
    assert.match(m.checkLink(s, { d: 's-fw', p: 9, s: 'front' }, free), /no port/);
    assert.match(m.checkLink(s, { d: 's-fw', p: 5, s: 'rear' }, free), /no rear/);
    assert.equal(m.checkLink(s, { d: 's-ppa', p: 9, s: 'rear' }, free), '');
});
test('ports stay on the faceplate and do not overlap', () => {
    for (const kind of ['switch', 'panel'])
        for (const slot of ['full', 'left'])
            for (let ports = 1; ports <= 96; ports++) {
                const l = m.portLayout({ kind, slot, ports, rackId: 'r' });
                assert.equal(new Set(l.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)).size, ports);
                assert.ok(l.every((p) => p.x + p.w / 2 <= 1 && p.y > 0 && p.y < 1));
            }
});
test('CSV round trip keeps devices and cables', () => {
    const s = sampleSite();
    s.devices[0].name = '=Odd, "name"';
    const t = { id: 't', name: 't', racks: [], devices: [], links: [], tasks: [] };
    assert.deepEqual(m.importCsv(t, m.devicesCsv(s)), { added: s.devices.length, problems: [] });
    assert.deepEqual(m.importCsv(t, m.linksCsv(s)), { added: s.links.length, problems: [] });
    assert.equal(t.devices[0].name, '=Odd, "name"');
    assert.deepEqual(t.racks.map((r) => r.units), [24, 12]);
    assert.equal(m.linksCsv(t), m.linksCsv(s));
});
test('CSV reads semicolons and reports bad rows', () => {
    const t = { racks: [], devices: [], links: [], tasks: [] };
    const r = m.importCsv(t, 'name;rack;u;watts\r\nA;R1;5;1,5\r\nB;R1;5;\r\n');
    assert.equal(r.added, 2);
    assert.equal(r.problems.length, 1);
    assert.equal(t.devices[0].watts, 1.5);
});
test('hostile or damaged JSON is cleaned', () => {
    assert.throws(() => m.cleanDoc({}));
    const d = m.cleanDoc({ sites: [{ name: { a: 1 }, devices: [{ id: '../x', name: 5, ports: 1e9, kind: 'constructor' }], links: [{ a: {}, b: null }] }] });
    assert.equal(d.sites[0].name, 'Unnamed site');
    assert.equal(d.sites[0].devices[0].kind, 'other');
    assert.equal(d.sites[0].devices[0].ports, 96);
    assert.equal(d.sites[0].links.length, 0);
});
test('search finds a port', () => {
    const hits = m.searchDoc({ sites: [sampleSite()] }, 'core switch port 48');
    assert.equal(hits[0].type, 'Cable');
});
