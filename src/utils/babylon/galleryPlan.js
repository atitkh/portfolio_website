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
    return { rooms, spawn: { x: 0, z: lobby.z0 + 3.2 } };
}
