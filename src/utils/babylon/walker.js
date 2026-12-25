// Walking without a physics engine: a visitor is an upright cylinder, everything solid is a box standing on the floor (galleryPlan.js blocksOf).
// Metres and seconds. The answer does not depend on the frame rate: long steps are cut into short ones.
const RADIUS = 0.34;
const HEIGHT = 1.8;
const STEP_UP = 0.06; // what the feet pass over without a jump
const GRAVITY = 14; // a little more than real: jumps feel lighter that way
const MAX_STEP = 0.12;

const toBox = (b, x, z) => {
    const [dx, dz, c, s] = [x - b.x, z - b.z, Math.cos(b.turn), Math.sin(b.turn)];
    return [dx * c - dz * s, dx * s + dz * c];
};
const fromBox = (b, x, z) => [b.x + x * Math.cos(b.turn) + z * Math.sin(b.turn), b.z - x * Math.sin(b.turn) + z * Math.cos(b.turn)];

export class Walker {
    constructor(blocks) {
        // A coarse grid, so only nearby boxes are looked at.
        this.cells = new Map();
        for (const b of blocks) {
            const reach = Math.hypot(b.hw, b.hd) + RADIUS;
            for (let i = Math.floor((b.x - reach) / 4); i <= Math.floor((b.x + reach) / 4); i++) {
                for (let j = Math.floor((b.z - reach) / 4); j <= Math.floor((b.z + reach) / 4); j++) {
                    const key = `${i},${j}`;
                    if (!this.cells.has(key)) this.cells.set(key, []);
                    this.cells.get(key).push(b);
                }
            }
        }
        this.blocks = blocks;
        this.at = { x: 0, y: 0, z: 0 };
        this.rise = 0;
        this.grounded = true;
    }

    near(x, z) { return this.cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) || []; }

    place(x, z) { Object.assign(this.at, { x, y: 0, z }); this.rise = 0; this.grounded = true; }

    jump(speed = 4.6) {
        if (!this.grounded) return false;
        this.rise = speed;
        this.grounded = false;
        return true;
    }

    // Is there room for a person with the feet at this height?
    free(x, z, y = 0) {
        return !this.near(x, z).some((b) => {
            if (b.y1 <= y + STEP_UP || b.y0 >= y + HEIGHT) return false;
            const [u, v] = toBox(b, x, z);
            return Math.hypot(u - Math.max(-b.hw, Math.min(b.hw, u)), v - Math.max(-b.hd, Math.min(b.hd, v))) < RADIUS - 1e-3;
        });
    }

    // Height of what is under the feet.
    floorAt(x, z, y) {
        let top = 0;
        for (const b of this.near(x, z)) {
            if (b.y1 > y + STEP_UP) continue;
            const [u, v] = toBox(b, x, z);
            if (Math.abs(u) < b.hw + 0.12 && Math.abs(v) < b.hd + 0.12) top = Math.max(top, b.y1);
        }
        return top;
    }

    move(vx, vz, seconds) {
        const parts = Math.max(1, Math.ceil(Math.max(Math.hypot(vx, vz), Math.abs(this.rise)) * seconds / MAX_STEP));
        for (let i = 0; i < parts; i++) this.part(vx, vz, seconds / parts);
    }

    part(vx, vz, dt) {
        const p = this.at;
        p.x += vx * dt;
        p.z += vz * dt;
        // Pushed out of each box along the shortest way: walking into a wall at an angle slides along it.
        for (let round = 0; round < 3; round++) {
            let touched = false;
            for (const b of this.near(p.x, p.z)) {
                if (b.y1 <= p.y + STEP_UP || b.y0 >= p.y + HEIGHT) continue;
                let [u, v] = toBox(b, p.x, p.z);
                const [cu, cv] = [Math.max(-b.hw, Math.min(b.hw, u)), Math.max(-b.hd, Math.min(b.hd, v))];
                const d = Math.hypot(u - cu, v - cv);
                if (d >= RADIUS) continue;
                if (d > 1e-6) {
                    u = cu + ((u - cu) * RADIUS) / d;
                    v = cv + ((v - cv) * RADIUS) / d;
                } else if (b.hw - Math.abs(u) < b.hd - Math.abs(v)) u = Math.sign(u || 1) * (b.hw + RADIUS);
                else v = Math.sign(v || 1) * (b.hd + RADIUS);
                [p.x, p.z] = fromBox(b, u, v);
                touched = true;
            }
            if (!touched) break;
        }
        const floor = this.floorAt(p.x, p.z, p.y);
        if (this.grounded && p.y > floor + STEP_UP) this.grounded = false; // walked off an edge
        if (!this.grounded) {
            this.rise -= GRAVITY * dt;
            p.y += this.rise * dt;
            if (p.y <= floor && this.rise <= 0) { p.y = floor; this.rise = 0; this.grounded = true; }
        } else p.y = floor;
    }

    // How far one can see from a point in a direction (unit vector) before something solid, up to `far`. `margin` keeps a camera off the surface.
    sight(from, dir, far, margin = 0) {
        let best = far;
        for (const b of this.blocks) {
            if (Math.hypot(b.x - from.x, b.z - from.z) > far + b.hw + b.hd + margin) continue;
            const [ox, oz] = toBox(b, from.x, from.z);
            const [dx, dz] = toBox({ x: 0, z: 0, turn: b.turn }, dir.x, dir.z);
            let [enter, leave] = [0, best];
            for (const [o, d, lo, hi] of [[ox, dx, -b.hw - margin, b.hw + margin], [oz, dz, -b.hd - margin, b.hd + margin], [from.y, dir.y, b.y0 - margin, b.y1 + margin]]) {
                if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { leave = -1; break; } continue; }
                const [a, c] = [(lo - o) / d, (hi - o) / d];
                enter = Math.max(enter, Math.min(a, c));
                leave = Math.min(leave, Math.max(a, c));
            }
            if (enter <= leave && enter < best) best = enter;
        }
        return best;
    }
}
