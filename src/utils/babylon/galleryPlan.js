// The floor plan of the VR gallery, worked out from the portfolio data: which room an entry hangs in, where, and how long each room has to be.
// No Babylon here, so it can be tested on its own. Metres; x is east, z is north. The gallery grows by itself: every wall gets longer with its
// entries, and what fits no other room goes to the Lab.
//
//                 Press
//                 Papers
//  Design  Lenses Atrium Arcade  Lab
//                 Community + awards (entrance)

export const PORTAL = { width: 4.4, height: 3.8 };
const WING_WIDTH = 10;
const WING_HEIGHT = 5;
const ATRIUM = { size: 16, height: 7.5 };
const LOBBY_WIDTH = 14;
const FEATURED = 3;
const MIN_LENGTH = 9;

const has = (entry, category) => (entry.mainCategory || []).includes(category);
export const isPaper = (entry) => Boolean(entry.publicationType || entry.doi);

// First match wins. `gap` is the wall length one display takes, `end` how many hang on the far wall when the room is the last of its wing.
const ROOMS = [
    { key: 'papers', name: 'Papers', wing: 'north', style: 'poster', gap: 3.4, end: 0, takes: (e) => Boolean(e.publicationType) },
    { key: 'community', name: 'Community', wing: 'south', style: 'photo', gap: 3.2, end: 0, takes: (e) => has(e, 'Community Engagements') },
    { key: 'press', name: 'Press', wing: 'north', style: 'clipping', gap: 2.6, end: 4, takes: (e) => has(e, 'In the Media') },
    { key: 'design', name: 'Design', wing: 'west', style: 'lightbox', gap: 3, end: 1, takes: (e) => has(e, 'Design') },
    { key: 'arcade', name: 'Arcade', wing: 'east', style: 'cabinet', gap: 2.8, end: 0, takes: (e) => has(e, 'Game') },
    { key: 'lenses', name: 'Lenses & AR', wing: 'west', style: 'frame', gap: 3, end: 1, takes: (e) => has(e, 'AR/VR') },
    { key: 'lab', name: 'Lab', wing: 'east', style: 'screen', gap: 3.4, end: 1, takes: () => true },
];
// From the atrium outwards.
const WINGS = { west: ['lenses', 'design'], east: ['arcade', 'lab'], north: ['papers', 'press'], south: ['community'] };

// Local axes of a wing: `out` points away from the atrium, `side` is the wall on the visitor's right when walking out.
const AXES = {
    north: { out: [0, 1], side: [1, 0] },
    south: { out: [0, -1], side: [-1, 0] },
    east: { out: [1, 0], side: [0, -1] },
    west: { out: [-1, 0], side: [0, 1] },
};

// The turn that makes a display face the direction (x, z); at 0 it faces south.
export const turnTo = (x, z) => Math.atan2(-x, -z);

function placeInWing(axes, along, across) {
    return { x: axes.out[0] * along + axes.side[0] * across, z: axes.out[1] * along + axes.side[1] * across };
}

export function planGallery({ portfolio = [], awards = [], featured = [] }) {
    const byId = new Map(portfolio.map((e) => [e.id, e]));
    const newest = [...portfolio].sort((a, b) => b.id - a.id);
    const picked = (featured || []).map((id) => byId.get(id)).filter(Boolean);
    const stars = (picked.length ? picked : newest).slice(0, FEATURED);

    // Featured entries stand in the atrium instead of their own room. A featured paper keeps its poster too.
    const inRoom = new Map(ROOMS.map((r) => [r.key, []]));
    for (const e of portfolio) {
        const star = stars.includes(e);
        if (star && isPaper(e)) inRoom.get('papers').push(e);
        else if (!star) inRoom.get(ROOMS.find((r) => r.takes(e)).key).push(e);
    }

    const half = ATRIUM.size / 2;
    const rooms = [{ key: 'atrium', name: '', x0: -half, x1: half, z0: -half, z1: half, height: ATRIUM.height, doors: [], slots: [], skylight: true }];
    const atrium = rooms[0];

    for (const [wing, keys] of Object.entries(WINGS)) {
        const axes = AXES[wing];
        const used = keys.map((k) => ROOMS.find((r) => r.key === k)).filter((r) => r.key === 'community' || inRoom.get(r.key).length);
        let along = half;
        used.forEach((r, i) => {
            const last = i === used.length - 1;
            const list = inRoom.get(r.key);
            const lobby = r.key === 'community';
            const width = lobby ? LOBBY_WIDTH : WING_WIDTH;
            const atEnd = last && !lobby ? Math.min(r.end, list.length) : 0;
            const onWalls = list.slice(0, list.length - atEnd);
            const perWall = lobby ? onWalls.length : Math.ceil(onWalls.length / 2);
            const shelf = lobby ? Math.ceil(awards.length / 2) * 1.5 + 2 : 0;
            const length = Math.max(MIN_LENGTH, perWall * r.gap + 1.6, shelf);
            const a = placeInWing(axes, along, -width / 2);
            const b = placeInWing(axes, along + length, width / 2);
            const room = {
                key: r.key, name: lobby && awards.length ? 'Community & Awards' : r.name, wing, height: WING_HEIGHT, slots: [],
                x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z),
            };
            const inward = { north: 'S', south: 'N', east: 'W', west: 'E' }[wing];
            const outward = { north: 'N', south: 'S', east: 'E', west: 'W' }[wing];
            room.doors = last ? [inward] : [inward, outward];
            (i === 0 ? atrium : rooms[rooms.length - 1]).doors.includes(outward) || (i === 0 ? atrium : rooms[rooms.length - 1]).doors.push(outward);

            // Side walls, alternating, evenly spread over the whole length.
            onWalls.forEach((entry, n) => {
                const side = lobby || n % 2 ? 1 : -1;
                const step = lobby ? n : Math.floor(n / 2);
                const p = placeInWing(axes, along + (length * (step + 0.5)) / perWall, (side * width) / 2);
                room.slots.push({ entry, style: r.style, ...p, turn: turnTo(-axes.side[0] * side, -axes.side[1] * side) });
            });
            // The far wall.
            list.slice(list.length - atEnd).forEach((entry, n) => {
                const p = placeInWing(axes, along + length, atEnd === 1 ? 0 : ((n + 0.5) / atEnd - 0.5) * (width - 0.8));
                room.slots.push({ entry, style: r.style, ...p, turn: turnTo(-axes.out[0], -axes.out[1]), hero: atEnd === 1 });
            });
            if (lobby) {
                const p = placeInWing(axes, along + length / 2, -width / 2);
                room.awards = { list: awards, ...p, turn: turnTo(axes.side[0], axes.side[1]), columns: Math.ceil(awards.length / 2) };
                room.sign = { x: -(PORTAL.width / 2 + width / 2) / 2, z: -half, turn: turnTo(0, -1) };
            }
            rooms.push(room);
            along += length;
        });
    }

    // Around the tree, turned to it; the slabs show the entry on both sides.
    const spots = [[-4.9, 4.7], [4.9, 4.7], [-4.9, -4.7], [4.9, -4.7]];
    stars.forEach((entry, i) => atrium.slots.push({ entry, style: 'slab', x: spots[i][0], z: spots[i][1], turn: turnTo(-spots[i][0], -spots[i][1] - 3) }));

    const lobby = rooms.find((r) => r.key === 'community');
    // A bench down the middle of the picture rooms that are long enough, clear of the doors.
    for (const room of rooms) {
        const length = room.wing === 'north' ? room.z1 - room.z0 : room.x1 - room.x0;
        if (!['lenses', 'design', 'press'].includes(room.key) || length < 9) continue;
        room.benches = Array.from({ length: Math.max(1, Math.floor(length / 9)) }, (_, i, a = Math.max(1, Math.floor(length / 9))) => {
            const at = (length * (i + 0.5)) / a;
            return room.wing === 'north' ? { x: 0, z: room.z0 + at, turn: Math.PI / 2 } : { x: room.x0 + at, z: 0, turn: 0 };
        });
    }
    return { rooms, spawn: { x: 0, z: lobby.z0 + 4.4, facing: 0 } };
}

/* ---------- what stops a visitor ---------- */

// Wall pieces of a room, in the wall's own measure: `from` and `to` along it, with the gap of a door cut out.
export function wallsOf(room) {
    const { x0, x1, z0, z1, height } = room;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    return [
        { side: 'N', x: cx, z: z1, turn: 0, length: x1 - x0 },
        { side: 'S', x: cx, z: z0, turn: Math.PI, length: x1 - x0 },
        { side: 'E', x: x1, z: cz, turn: Math.PI / 2, length: z1 - z0 },
        { side: 'W', x: x0, z: cz, turn: -Math.PI / 2, length: z1 - z0 },
    ].map((w) => {
        const [a, b] = [(w.length - PORTAL.width) / 2, (w.length + PORTAL.width) / 2];
        const pieces = room.doors.includes(w.side) ? [[0, a, 0, height], [b, w.length, 0, height], [a, b, PORTAL.height, height]] : [[0, w.length, 0, height]];
        return { ...w, door: room.doors.includes(w.side), pieces: pieces.map(([from, to, bottom, top]) => ({ from, to, bottom, top })) };
    });
}

// A point given in an object's own axes (x to its right as seen from the front, z behind it), in the gallery's.
export const fromLocal = (o, x, z) => ({ x: o.x + x * Math.cos(o.turn) + z * Math.sin(o.turn), z: o.z - x * Math.sin(o.turn) + z * Math.cos(o.turn) });

// Every solid thing as a box: centre, half width, half depth, turn, and its lowest and highest point.
export function blocksOf(plan) {
    const blocks = [];
    const add = (o, x, z, w, d, y0, y1, kind) => blocks.push({ ...fromLocal(o, x, z), hw: w / 2, hd: d / 2, turn: o.turn, y0, y1, kind });
    for (const room of plan.rooms) {
        for (const w of wallsOf(room)) for (const p of w.pieces) add(w, (p.from + p.to) / 2 - w.length / 2, 0.1, p.to - p.from, 0.5, p.bottom, p.top, 'wall');
        for (const s of room.slots) {
            if (s.style === 'slab') add(s, 0, 0, 2.6, 0.3, 0, 4.2, 'thing');
            if (s.style === 'cabinet') add(s, 0, -0.55, 1.32, 1.1, 0, 2.8, 'thing');
        }
        for (const b of room.benches || []) add(b, 0, 0, 2.2, 0.55, 0, 0.46, 'thing');
        if (room.awards && room.awards.list.length) add(room.awards, 0, -0.42, room.awards.columns * 1.5 + 0.66, 0.84, 0, 4, 'thing');
        if (room.key === 'atrium') {
            const o = { x: 0, z: 0, turn: 0 };
            // The planter is round: three turned boxes come close enough.
            for (let i = 0; i < 3; i++) blocks.push({ x: 0, z: 0, hw: 1.74, hd: 1.0, turn: (i * Math.PI) / 3, y0: 0, y1: 0.42, kind: 'thing' });
            add(o, 0, 0, 1.7, 1.7, 0, 0.62, 'thing');
            add(o, 0, 0, 0.3, 0.3, 0, 3.6, 'trunk');
        }
    }
    return blocks;
}

// Where someone lands who jumps to a room: just inside the door they would have come through, looking in.
export function entranceOf(plan, room) {
    if (room.wing === 'south' || room.key === 'community') return plan.spawn;
    if (room.key === 'atrium') return { x: 0, z: room.z0 + 1.6, facing: 0 };
    return {
        north: { x: 0, z: room.z0 + 1.6, facing: 0 },
        east: { x: room.x0 + 1.6, z: 0, facing: Math.PI / 2 },
        west: { x: room.x1 - 1.6, z: 0, facing: -Math.PI / 2 },
    }[room.wing];
}
