import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CABLE_COLORS, deviceById, linkAt, pathToInternet, portLayout, sidesOf, traceNetwork } from '../../lib/racks/model.js';

// One scene unit is one rack unit (1U). A 19 inch rack opening is 10.86U wide.
const W = 10.6, POST = 0.55, DEPTH = 13, GAP = 19;
const DEVICE_DEPTH = { panel: 1.6, shelf: 0.4, server: 12, storage: 11, ups: 11, pdu: 2 };
export const KIND_COLORS = {
    switch: '#26303d', panel: '#15191f', isp: '#5b2a2a', router: '#2b3a4d', firewall: '#6b2f1c', server: '#3a4049',
    storage: '#2f3b38', ups: '#1f2226', pdu: '#2a2a2e', ap: '#d8dde3', endpoint: '#4a5462', shelf: '#30353c', other: '#3d4450'
};

/** What colour a port is: grey free, green in use, amber feeding PoE. */
export function portState(site, d, p) {
    const links = sidesOf(d).map((s) => linkAt(site, d.id, p, s)).filter(Boolean);
    if (!links.length) return 'free';
    return links.some((l) => l.poe > 0) ? 'poe' : 'used';
}
export const PORT_COLORS = { free: '#6b7684', used: '#2fbf71', poe: '#f2a33a' };

function faceplate(site, d, wide) {
    const px = 1400, c = document.createElement('canvas');
    c.width = wide ? px : px / 2;
    c.height = Math.round((px / W) * d.h);
    const g = c.getContext('2d'), H = c.height;
    const light = d.kind === 'ap';
    g.fillStyle = KIND_COLORS[d.kind];
    g.fillRect(0, 0, c.width, H);
    g.fillStyle = 'rgba(255,255,255,.07)';
    g.fillRect(0, 0, c.width, 4);
    if (d.status !== 'confirmed') {
        g.fillStyle = d.status === 'flagged' ? '#ef4444' : '#f2a33a';
        g.fillRect(0, 0, 9, H);
    }
    const ports = portLayout(d);
    const room = (ports.length ? ports[0].x - ports[0].w : 0.95) * c.width - 26;
    g.fillStyle = light ? '#1b222b' : '#f2f5f8';
    g.textBaseline = 'middle';
    let size = 42;
    do g.font = `600 ${size--}px system-ui, sans-serif`; while (size > 22 && g.measureText(d.name).width > room);
    let text = d.name;
    while (text.length > 3 && g.measureText(text).width > room) text = `${text.slice(0, -2).trimEnd()}…`;
    g.fillText(text, 24, H / 2);
    for (const q of ports) {
        const w = q.w * c.width, h = Math.min(q.h * H, w * 1.05), x = q.x * c.width - w / 2, y = q.y * H - h / 2;
        g.fillStyle = PORT_COLORS[portState(site, d, q.p)];
        g.fillRect(x, y, w, h);
        g.fillStyle = '#0b0e12';
        g.fillRect(x + 4, y + 4, w - 8, h - 8);
        g.fillStyle = '#e8edf2';
        g.font = `${Math.min(20, w * 0.5)}px ui-monospace, monospace`;
        g.textAlign = 'center';
        g.fillText(q.p, x + w / 2, y + h / 2 + 1);
        g.textAlign = 'left';
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}
const hash = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) / 2 ** 32;

export function createScene(host, { onHover, onSelect }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x667080, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(12, 40, 40);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 800);
    const controls = new OrbitControls(camera, renderer.domElement);
    Object.assign(controls, { enableDamping: false, minDistance: 6, maxDistance: 260, maxPolarAngle: Math.PI * 0.62 });

    let site = null, world = new THREE.Group(), boxes = [], pulses = [], opts = {}, frame = 0;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    scene.add(world);
    const render = (now = 0) => {
        frame = 0;
        for (const p of pulses) p.mesh.position.copy(p.curve.getPointAt(calm ? 0.5 : (now / 1000 * p.speed + p.offset) % 1));
        renderer.render(scene, camera);
        if (pulses.length && !calm) invalidate();
    };
    const invalidate = () => { frame ||= requestAnimationFrame(render); };
    controls.addEventListener('change', invalidate);

    const rackX = (i) => i * GAP;
    /** Where a device sits: x of its centre, y of its base, width. */
    function place(d) {
        const i = site.racks.findIndex((r) => r.id === d.rackId);
        if (i >= 0) {
            const wide = d.slot === 'full';
            return { x: rackX(i) + (wide ? 0 : d.slot === 'left' ? -W / 4 : W / 4), y: d.u - 1, w: wide ? W : W / 2 - 0.06, rack: i };
        }
        const k = site.devices.filter((o) => !site.racks.some((r) => r.id === o.rackId)).indexOf(d);
        return { x: site.racks.length * GAP + Math.floor(k / 9) * 9 - 2, y: 0.6 + (k % 9) * 2.3, w: 7, rack: -1 };
    }
    function portPoint(end) {
        const d = deviceById(site, end.d), at = place(d), q = portLayout(d)[end.p - 1];
        const rear = end.s === 'rear';
        return {
            at, dir: rear ? -1 : 1,
            v: new THREE.Vector3(at.x + (rear ? 0.5 - q.x : q.x - 0.5) * at.w, at.y + (1 - q.y) * d.h, rear ? -DEVICE_DEPTH.panel : 0)
        };
    }
    function curveFor(l) {
        const a = portPoint(l.a), b = portPoint(l.b), r = hash(l.id), out = 0.7 + r * 0.9;
        const pts = [a.v, a.v.clone().setZ(a.v.z + a.dir * out)];
        const last = b.v.clone().setZ(b.v.z + b.dir * out);
        if (a.at.rack !== b.at.rack || a.dir !== b.dir || Math.abs(a.v.y - b.v.y) > 2.2) {
            // Long runs go out to the side of the rack and along it, as a tidy installer would do.
            for (const [me, other, z] of [[a, b, pts[1].z], [b, a, last.z]]) {
                if (me.at.rack < 0) continue;
                const cx = rackX(me.at.rack), side = me.at.rack === other.at.rack ? (r < 0.5 ? -1 : 1) : Math.sign(other.at.x - cx) || 1;
                // Drop below the port first, so the run does not cover its neighbours.
                const drop = new THREE.Vector3(me.v.x + side * 0.3, me.v.y - 0.5, z);
                if (me === a) pts.push(drop);
                pts.push(new THREE.Vector3(cx + side * (W / 2 + 0.75 + r * 0.7), me.v.y - 0.55, z));
                if (me === b) pts.push(drop);
            }
        } else pts.push(a.v.clone().lerp(b.v, 0.5).setZ(Math.max(Math.abs(pts[1].z), Math.abs(last.z)) * a.dir + a.dir * 0.4));
        return new THREE.CatmullRomCurve3([...pts, last, b.v], false, 'centripetal');
    }
    const clear = () => {
        world.traverse((o) => {
            o.geometry?.dispose();
            for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); }
        });
        scene.remove(world);
        world = new THREE.Group();
        scene.add(world);
        boxes = [];
        pulses = [];
    };
    const box = (w, h, d, material, x, y, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        m.position.set(x, y, z);
        world.add(m);
        return m;
    };

    function draw(nextSite, nextOpts) {
        site = nextSite;
        opts = nextOpts;
        clear();
        const xray = opts.xray, net = xray ? traceNetwork(site) : null;
        const chosen = opts.selected && deviceById(site, opts.selected.d);
        const route = xray && chosen ? pathToInternet(site, chosen.id, opts.selected.p, net) : null;
        const onRoute = route && new Set(route.links);
        site.racks.forEach((r, i) => {
            const steel = () => new THREE.MeshStandardMaterial({ color: '#59636f', roughness: 0.6, metalness: 0.3, transparent: xray, opacity: xray ? 0.25 : 1 });
            const x = rackX(i);
            for (const sx of [-1, 1]) for (const z of [-0.6, -DEPTH]) box(POST, r.units + 0.6, POST, steel(), x + sx * (W / 2 + POST / 2), r.units / 2, z);
            for (const y of [-0.3, r.units + 0.3]) box(W + POST * 2, 0.4, DEPTH + 0.2, steel(), x, y, -DEPTH / 2 - 0.3);
        });
        for (const d of site.devices) {
            const at = place(d), depth = at.rack < 0 ? 1.2 : DEVICE_DEPTH[d.kind] || 8;
            const dim = xray && route && !route.steps.some((s) => s.device.id === d.id);
            const glass = { transparent: xray, opacity: xray ? (dim ? 0.12 : 0.4) : 1, depthWrite: !xray };
            const body = () => new THREE.MeshStandardMaterial({ color: KIND_COLORS[d.kind], roughness: 0.7, ...glass });
            const face = () => new THREE.MeshBasicMaterial({ map: faceplate(site, d, at.w === W), ...glass, opacity: xray ? (dim ? 0.25 : 0.8) : 1 });
            const materials = [body(), body(), body(), body(), face(), d.kind === 'panel' ? face() : body()];
            const m = box(at.w, d.h - 0.06, depth, materials, at.x, at.y + d.h / 2, -depth / 2);
            m.userData.d = d.id;
            boxes.push(m);
            if (chosen?.id === d.id) {
                const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: '#4c8dff' }));
                e.position.copy(m.position);
                e.scale.setScalar(1.004);
                world.add(e);
            }
        }
        for (const l of site.links) {
            const curve = curveFor(l), flow = net?.flow[l.id];
            const faded = onRoute && !onRoute.has(l.id);
            const color = flow && flow.state !== 'live' ? '#ef4444' : CABLE_COLORS[l.color];
            const tube = new THREE.Mesh(
                new THREE.TubeGeometry(curve, 48, xray ? 0.05 : 0.09, 6),
                new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: xray, opacity: faded ? 0.1 : xray ? 0.75 : 1 })
            );
            world.add(tube);
            if (!flow || flow.state === 'offline' || faded) continue;
            if (!flow.forward) curve.points.reverse();
            curve.updateArcLengths();
            const n = calm ? 1 : 3;
            for (let i = 0; i < n; i++) {
                const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshBasicMaterial({ color: flow.state === 'loop' ? '#ef4444' : '#7dd3fc' }));
                world.add(mesh);
                pulses.push({ mesh, curve, offset: i / n, speed: 6 / Math.max(curve.getLength(), 6) });
            }
        }
        invalidate();
    }

    /** Frames one rack from the front, the rear or an angle. */
    function look(rackId, view) {
        if (!site) return;
        const i = Math.max(0, site.racks.findIndex((r) => r.id === rackId));
        const units = site.racks[i]?.units || 12, y = units / 2;
        const tan = Math.tan((camera.fov * Math.PI) / 360);
        const dist = Math.max((units + 4) / 2 / tan, (W + 6) / 2 / tan / camera.aspect);
        const dir = { front: [0, 0.04, 1], rear: [0, 0.04, -1], angle: [0.62, 0.22, 1] }[view];
        controls.target.set(rackX(i), y, view === 'front' ? 0 : -4);
        camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(...dir).normalize(), dist * (view === 'front' ? 1 : 1.12));
        controls.update();
        invalidate();
    }

    const ray = new THREE.Raycaster();
    function hit(ev) {
        const r = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), camera);
        const h = ray.intersectObjects(boxes, false)[0];
        if (!h) return null;
        const d = deviceById(site, h.object.userData.d), side = { 4: 'front', 5: 'rear' }[h.face.materialIndex];
        const found = { d: d.id, p: null, s: 'front' };
        if (side === 'front' || (side === 'rear' && d.kind === 'panel')) {
            const q = portLayout(d).find((o) => Math.abs(o.x - h.uv.x) < o.w * 0.64 && Math.abs(o.y - (1 - h.uv.y)) < Math.max(o.h, 0.3) / 1.6);
            if (q) Object.assign(found, { p: q.p, s: side });
        }
        return found;
    }
    let down = null;
    const el = renderer.domElement;
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointermove', (e) => {
        if (e.buttons || !site) return onHover(null);
        const h = hit(e);
        el.style.cursor = h ? 'pointer' : 'grab';
        onHover(h && { ...h, x: e.clientX, y: e.clientY });
    });
    el.addEventListener('pointerleave', () => onHover(null));
    el.addEventListener('pointerup', (e) => {
        if (!site || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
        onSelect(hit(e));
    });
    const resize = new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = host;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        invalidate();
    });
    resize.observe(host);

    return {
        draw, look,
        dispose() {
            cancelAnimationFrame(frame);
            resize.disconnect();
            controls.dispose();
            clear();
            renderer.dispose();
            el.remove();
        }
    };
}
