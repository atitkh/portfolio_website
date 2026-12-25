// The visitor: input, avatar and camera. Movement goes where the camera looks, the avatar turns to where it walks, and the camera swings in
// behind when one walks sideways, so the arrow keys alone are enough. Collisions are in walker.js. Metres inside, SCALE when it meets the scene.
import { CreateGround, FreeCamera, TransformNode, Vector3 } from "./babylon";
import { Walker } from "./walker";
import { SCALE } from "./galleryRoom";

const SPEED = { walk: 3.1, run: 6.2 }; // metres a second
const EYES = 1.62;
const PITCH = { min: -0.7, max: 1.15 };
const ZOOM = { min: 0, max: 5.5, start: 3.3, first: 0.75 }; // below `first` one looks through the avatar's eyes
const TAP_SLACK = 8;

const KEYS = {
    KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
    ShiftLeft: "run", ShiftRight: "run", Space: "jump",
};
const between = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export class Visitor {
    constructor(scene, canvas, model, animations, plan, blocks, { onNear, onOpen, layerMask, shadow }) {
        this.scene = scene;
        this.canvas = canvas;
        this.plan = plan;
        this.onNear = onNear;
        this.onOpen = onOpen;
        this.walker = new Walker(blocks);
        this.speed = { x: 0, z: 0 };
        this.facing = 0;
        this.yaw = 0; // of the camera; 0 looks north
        this.pitch = 0.12;
        this.zoom = { want: ZOOM.start, now: ZOOM.start, clear: ZOOM.start };
        this.stick = { x: 0, y: 0 }; // from the touch joystick, -1 to 1
        this.held = new Set();
        this.pointers = new Map();
        this.sinceLook = 9;
        this.sinceCheck = 0;
        this.nearest = null;
        this.paused = false;

        this.body = new TransformNode("visitor", scene);
        this.body.scaling.setAll(SCALE);
        model.parent = this.body;
        this.parts = model.getChildMeshes();
        this.parts.forEach((m) => { m.layerMask = layerMask; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; });

        this.shadow = CreateGround("visitor.shadow", { width: 1.5 * SCALE, height: 1.5 * SCALE }, scene);
        this.shadow.material = shadow;
        this.shadow.layerMask = layerMask;
        this.shadow.isPickable = false;
        this.shadow.alphaIndex = 21;

        this.camera = new FreeCamera("eyes", Vector3.Zero(), scene);
        this.camera.minZ = 0.04;
        this.camera.maxZ = 400;
        this.camera.layerMask = layerMask;
        this.fit();

        // All loops run all the time and are mixed by weight; that is what makes the changes smooth.
        this.loops = {};
        for (const name of ["idle", "walk", "run"]) {
            const a = animations.find((g) => g.name === name);
            // The idle clip stretches its arms out wide after five seconds; the calm start is looped instead.
            const fps = a?.targetedAnimations[0]?.animation.framePerSecond || 60;
            if (a) { a.start(true, 1, a.from, name === "idle" ? Math.min(a.to, a.from + 4.6 * fps) : a.to); a.setWeightForAllAnimatables(name === "idle" ? 1 : 0); this.loops[name] = { a, weight: name === "idle" ? 1 : 0, length: (a.to - a.from) / fps }; }
        }
        this.leap = animations.find((g) => g.name === "idleJump");
        if (this.leap) { this.leap.start(false); this.leap.setWeightForAllAnimatables(0); this.leap.pause(); }
        this.leapWeight = 0;
        this.listen();
    }

    // A phone held upright sees too little to the sides with the usual angle.
    fit() {
        const { clientWidth: w, clientHeight: h } = this.canvas;
        if (!w || !h) return; // not on screen at the moment
        this.camera.fov = between(0.85 * Math.max(1, (h / w) * 0.95), 0.85, 1.35);
    }

    /* ---------- input ---------- */

    listen() {
        const on = (target, name, fn, options) => { target.addEventListener(name, fn, options); this.off = [...(this.off || []), () => target.removeEventListener(name, fn, options)]; };
        on(window, "keydown", (e) => {
            if (this.paused || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
            const key = KEYS[e.code];
            if (key) {
                // A focused button keeps its space bar.
                if (key === "jump" && e.target.tagName === "BUTTON") return;
                e.preventDefault();
                if (key === "jump") { if (!e.repeat) this.jump(); } else this.held.add(key);
            } else if (e.code === "KeyE" && !e.repeat && this.nearest) this.onOpen(this.nearest);
        });
        on(window, "keyup", (e) => { const key = KEYS[e.code]; if (key) this.held.delete(key); });
        // Keys let go while the page is not listening would stay down for ever.
        on(window, "blur", () => this.letGo());
        on(document, "visibilitychange", () => this.letGo());

        on(this.canvas, "pointerdown", (e) => {
            this.canvas.setPointerCapture?.(e.pointerId);
            this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], moved: false });
        });
        on(this.canvas, "pointermove", (e) => {
            const p = this.pointers.get(e.pointerId);
            if (!p || this.paused) return;
            const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
            const others = [...this.pointers.values()].filter((o) => o !== p);
            if (others.length) { // two fingers: pinch
                const gap = (x, y) => Math.hypot(x - others[0].x, y - others[0].y);
                this.zoomBy((gap(p.x, p.y) - gap(e.clientX, e.clientY)) * 0.012);
                p.moved = true;
            } else {
                p.moved = p.moved || Math.hypot(e.clientX - p.from[0], e.clientY - p.from[1]) > TAP_SLACK;
                if (p.moved) this.look(dx, dy, e.pointerType === "touch" ? 0.0062 : 0.0045);
            }
            p.x = e.clientX;
            p.y = e.clientY;
        });
        const up = (e) => this.pointers.delete(e.pointerId);
        on(this.canvas, "pointerup", up);
        on(this.canvas, "pointercancel", up);
        on(this.canvas, "lostpointercapture", up); // else a finger that is gone would count for a pinch
        on(this.canvas, "wheel", (e) => { e.preventDefault(); if (!this.paused) this.zoomBy(between(e.deltaY, -120, 120) * 0.006); }, { passive: false });
        on(this.canvas, "contextmenu", (e) => e.preventDefault());
    }

    letGo() { this.held.clear(); this.stick = { x: 0, y: 0 }; this.pointers.clear(); }

    look(dx, dy, rate) {
        this.yaw += dx * rate; // drag right to look right
        this.pitch = between(this.pitch + dy * rate * 0.8, PITCH.min, PITCH.max);
        this.sinceLook = 0;
    }

    zoomBy(by) {
        const w = this.zoom.want + by;
        // One notch crosses the gap between third and first person.
        this.zoom.want = by < 0 && w < ZOOM.first ? 0 : by > 0 && this.zoom.want < ZOOM.first ? Math.max(1.3, w) : between(w, ZOOM.min, ZOOM.max);
    }

    jump() {
        if (this.paused || !this.walker.jump()) return;
        if (this.leap) { this.leap.stop(); this.leap.start(false, 1.35); }
    }

    pause(yes) { this.paused = yes; if (yes) this.letGo(); }

    // Nothing of the avatar is seen from inside a headset.
    show(yes) {
        this.body.setEnabled(yes);
        this.shadow.setEnabled(yes);
    }

    goTo({ x, z, facing }) {
        this.walker.place(x, z);
        this.speed = { x: 0, z: 0 };
        this.facing = this.yaw = facing;
        this.pitch = 0.12;
        this.zoom.clear = this.zoom.now;
    }

    /* ---------- every frame ---------- */

    update(seconds) {
        const dt = Math.min(seconds, 0.1);
        if (!(dt > 0)) return; // the first frame took no time
        const ease = (rate) => 1 - Math.exp(-rate * dt); // the same feel at any frame rate
        const has = (k) => (this.held.has(k) ? 1 : 0);
        let [side, ahead] = [has("right") - has("left") + this.stick.x, has("up") - has("down") + this.stick.y];
        const push = Math.min(1, Math.hypot(side, ahead));
        if (push > 0.05) { const l = Math.hypot(side, ahead); side /= l; ahead /= l; } else side = ahead = 0;

        // The stick walks as fast as it is pushed, and runs at its edge.
        const pace = push <= 0.05 ? 0 : has("run") || (this.stick.x || this.stick.y ? push > 0.93 : false) ? SPEED.run : SPEED.walk * push;
        const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
        const want = { x: (sin * ahead + cos * side) * pace, z: (cos * ahead - sin * side) * pace };
        const grip = this.walker.grounded ? ease(pace ? 11 : 14) : ease(3);
        this.speed.x += (want.x - this.speed.x) * grip;
        this.speed.z += (want.z - this.speed.z) * grip;

        const before = { ...this.walker.at };
        this.walker.move(this.speed.x, this.speed.z, dt);
        const at = this.walker.at;
        // What a wall took away is not kept: no running on the spot, no sudden start at its end.
        const real = { x: (at.x - before.x) / dt, z: (at.z - before.z) / dt };
        const now = Math.min(Math.hypot(real.x, real.z), SPEED.run);
        if (now < Math.hypot(this.speed.x, this.speed.z) * 0.9) { this.speed.x = real.x; this.speed.z = real.z; }

        this.sinceLook += dt;
        if (pace) {
            const heading = Math.atan2(want.x, want.z);
            this.facing += turnBetween(this.facing, heading) * ease(12);
            // Walking sideways brings the camera round, unless the visitor is steering it.
            if (this.sinceLook > 0.5 && !this.pointers.size) this.yaw += Math.sin(turnBetween(this.yaw, heading)) * 1.5 * dt * Math.min(1, now / SPEED.walk);
        }
        if (this.zoom.now < ZOOM.first) this.facing = this.yaw;

        this.body.position.set(at.x * SCALE, at.y * SCALE, at.z * SCALE);
        this.body.rotation.y = this.facing;
        const floor = this.walker.floorAt(at.x, at.z, at.y);
        this.shadow.position.set(at.x * SCALE, (floor + 0.02) * SCALE, at.z * SCALE);
        this.shadow.visibility = this.hidden ? 0 : between(1 - (at.y - floor) * 0.7, 0.25, 1);
        this.animate(now, dt);
        this.film(dt, ease);

        this.sinceCheck += dt;
        if (this.sinceCheck > 0.12) { this.sinceCheck = 0; this.notice(); }
    }

    animate(speed, dt) {
        const { idle, walk, run } = this.loops;
        const moving = between(speed / 0.9, 0, 1);
        const fast = between((speed - 1.7) / 2.6, 0, 1);
        const air = this.walker.grounded ? 0 : 1;
        this.leapWeight += (air - this.leapWeight) * (1 - Math.exp(-14 * dt));
        const ground = 1 - this.leapWeight;
        const set = (loop, target) => { if (loop) { loop.weight += (target - loop.weight) * (1 - Math.exp(-10 * dt)); loop.a.setWeightForAllAnimatables(loop.weight * ground); } };
        set(idle, 1 - moving);
        set(walk, moving * (1 - fast));
        set(run, moving * fast);
        this.leap?.setWeightForAllAnimatables(this.leapWeight);
        // Both step at one rhythm that fits the speed, so the feet do not slide and the mix stays in step.
        const rhythm = between(0.62 + speed * 0.17, 0.75, 1.65); // walking cycles a second
        if (walk) walk.a.speedRatio = rhythm * walk.length;
        if (run) run.a.speedRatio = rhythm * run.length;
    }

    film(dt, ease) {
        const at = this.walker.at;
        this.zoom.now += (this.zoom.want - this.zoom.now) * ease(9);
        const first = this.zoom.now < ZOOM.first;
        const dir = { x: Math.sin(this.yaw) * Math.cos(this.pitch), y: -Math.sin(this.pitch), z: Math.cos(this.yaw) * Math.cos(this.pitch) };
        const eye = { x: at.x, y: at.y + EYES, z: at.z };
        if (!first) {
            // Over the right shoulder, so the avatar does not stand in front of what one looks at; less so near a wall.
            const right = { x: Math.cos(this.yaw), y: 0, z: -Math.sin(this.yaw) };
            const shift = this.walker.sight(eye, right, 0.5 * Math.min(1, this.zoom.now / 2), 0.2);
            eye.x += right.x * shift;
            eye.z += right.z * shift;
        }
        const back = { x: -dir.x, y: -dir.y, z: -dir.z };
        const clear = first ? 0 : this.walker.sight(eye, back, this.zoom.now, 0.22);
        // In at once when something is in the way, out again slowly.
        this.zoom.clear = clear < this.zoom.clear ? clear : this.zoom.clear + (clear - this.zoom.clear) * ease(5);
        const d = this.zoom.clear;
        const y = between(eye.y + back.y * d, 0.25, 4.6 + at.y);
        this.camera.position.set((eye.x + back.x * d) * SCALE, y * SCALE, (eye.z + back.z * d) * SCALE);
        this.camera.rotation.set(this.pitch, this.yaw, 0);
        const hide = d < 0.7;
        if (hide !== this.hidden) { this.hidden = hide; this.parts.forEach((m) => { m.isVisible = !hide; }); }
    }

    // The entry one stands in front of and looks at.
    notice() {
        const { x, z } = this.walker.at;
        let best = null;
        let score = 0;
        for (const room of this.plan.rooms) {
            if (x < room.x0 || x > room.x1 || z < room.z0 || z > room.z1) continue;
            for (const s of room.slots) {
                const [dx, dz] = [s.x - x, s.z - z];
                const d = Math.hypot(dx, dz);
                if (d > 3.6 || d < 0.01) continue;
                const facing = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / d;
                if (facing < 0.55) continue;
                const v = facing / (0.8 + d);
                if (v > score) { score = v; best = s.entry; }
            }
        }
        if (best !== this.nearest) { this.nearest = best; this.onNear(best); }
    }

    dispose() { (this.off || []).forEach((fn) => fn()); }
}
