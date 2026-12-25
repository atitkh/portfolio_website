// The gallery in a headset (WebXR). Loaded only where a headset is present. Left stick walks, right stick turns in steps, and pushed forward it
// aims a jump to another spot. The trigger, or a pinch of the hand, opens what one points at. Walls stop the moves, with the same collisions as on screen (walker.js). One unit of the scene is one metre.
import { WebXRExperienceHelper } from "@babylonjs/core/XR/webXRExperienceHelper";
import { WebXRState } from "@babylonjs/core/XR/webXRTypes";
import { Color3, CreateBox, CreateCylinder, CreateGround, CreateSphere, Quaternion, Ray, StandardMaterial, TransformNode, Vector3 } from "./babylon";
import { Comfort } from "./headsetComfort";
import { HandModel } from "./headsetHands";
import { loadController } from "./headsetModels";
import { entranceOf } from "./galleryPlan";
import { HeadsetPanel, HeadsetTag, SIZE } from "./headsetPanel";

const WALK = 2.2; // metres a second; slower than on screen, which is easier on the stomach
const TURN = Math.PI / 6;
const SPIN = Math.PI / 2; // a second, when turning smoothly
const PANEL = { ...SIZE, far: 1.6 }; // metres in front of the eyes
const HAND_REACH = 7; // how far bare hands can jump
const DEAD = 0.18; // sticks never rest exactly at zero
const ARC = { speed: 6.5, gravity: 9.8, step: 0.06, dots: 22 };
const GOOD = Color3.FromHexString("#6fe3a5");
const BAD = Color3.FromHexString("#ff6b5e");
const HANDS = ["left", "right"];
const REACH = 9; // how far one can point

export class Headset {
    // Null when the browser refuses after all.
    static async create(scene, options) {
        try {
            return new Headset(scene, await WebXRExperienceHelper.CreateAsync(scene), options);
        } catch {
            return null;
        }
    }

    constructor(scene, xr, { plan, walker, layerMask, onLeave }) {
        Object.assign(this, { scene, xr, plan, walker, onLeave, layerMask });
        this.models = {};
        this.inside = false;
        this.present = { held: {}, bare: {}, here: {} }; // by hand, filled anew every frame
        this.heading = 0;
        this.turned = false;
        this.aim = null; // the hand that aims a jump
        this.landing = null;
        xr.camera.layerMask = layerMask;
        xr.camera.minZ = 0.05;
        xr.camera.maxZ = 200;
        xr.onStateChangedObservable.add((state) => {
            if (state !== WebXRState.NOT_IN_XR || !this.inside) return;
            this.inside = false;
            this.panel.close();
            this.rest();
            this.parts.setEnabled(false);
            const { x, z } = xr.camera.position;
            this.onLeave({ x, z, facing: this.heading }, this.later);
            this.later = null;
        });
        this.build(layerMask);
    }

    // Has to run straight from a click. The scene's active camera says where one starts.
    async enter() {
        const { sessionManager } = this.xr;
        try {
            await this.xr.enterXRAsync("immersive-vr", "local-floor", undefined, { optionalFeatures: ["hand-tracking"] });
            if (this.gone) throw new Error("The page was left before VR had started");
        } catch (err) {
            // Ended directly: the engine only leaves a session that is fully running
            await sessionManager.session?.end().catch(() => { });
            throw err;
        }
        this.inside = true;
        this.parts.setEnabled(true);
        // The trigger of a controller and the pinch of a hand both arrive as this
        sessionManager.session.addEventListener("select", (e) => this.press(e.inputSource.handedness));
        this.comfort.wake();
        this.greet = this.greeted ? 0 : 0.7; // seconds, until the headset knows where it is
    }

    leave() { return this.xr.exitXRAsync(); }

    // Nothing half done is kept for the next visit.
    rest() {
        this.aim = null;
        this.turned = false;
        this.helpDown = { left: false, right: false };
        this.sources = {};
        for (const hand of HANDS) { this.pointAt(hand, null); this.goal[hand] = null; }
        this.showArc(null);
        this.tag.hide();
        this.comfort.rest();
    }

    build(layerMask) {
        const { scene } = this;
        const flat = (name, hex, alpha = 1) => {
            const m = new StandardMaterial(name, scene);
            m.disableLighting = true;
            m.emissiveColor = Color3.FromHexString(hex);
            m.alpha = alpha;
            return m;
        };
        this.parts = new TransformNode("headset", scene);
        const add = (mesh, material, parent = this.parts) => {
            Object.assign(mesh, { material, parent, layerMask, isPickable: false, alwaysSelectAsActiveMesh: true, alphaIndex: 600 });
            return mesh;
        };
        const [grip, tip] = [flat("wand", "#2b2d36"), flat("wand.tip", "#e9c27a")];
        this.wands = Object.fromEntries(HANDS.map((hand) => {
            const wand = new TransformNode(`wand.${hand}`, scene);
            wand.parent = this.parts;
            wand.rotationQuaternion = new Quaternion();
            add(CreateBox("wand.grip", { width: 0.034, height: 0.03, depth: 0.13 }, scene), grip, wand);
            add(CreateCylinder("wand.tip", { diameter: 0.012, height: 0.05, tessellation: 12 }, scene), tip, wand);
            const cone = wand.getChildMeshes()[1];
            cone.rotation.x = Math.PI / 2;
            cone.position.z = 0.09;
            wand.setEnabled(false);
            return [hand, wand];
        }));
        const light = flat("beam", "#ffffff", 0.55);
        this.beams = Object.fromEntries(HANDS.map((hand) => {
            const beam = add(CreateBox(`beam.${hand}`, { width: 0.004, height: 0.004, depth: 1 }, scene), light);
            beam.rotationQuaternion = new Quaternion();
            beam.setEnabled(false);
            return [hand, beam];
        }));
        // Where a beam ends on something one can use
        const dot = flat("cursor", "#00d6ff");
        this.cursors = Object.fromEntries(HANDS.map((hand) => {
            const cursor = add(CreateSphere(`cursor.${hand}`, { diameter: 1, segments: 8 }, scene), dot);
            cursor.setEnabled(false);
            return [hand, cursor];
        }));
        this.sources = {};
        this.pointed = { left: null, right: null };
        this.comfort = new Comfort(scene, layerMask);
        this.panel = new HeadsetPanel(scene, layerMask, this.comfort, {
            rooms: this.plan.rooms.map(({ key, name }) => ({ key, name: name || "Main hall" })),
            here: () => this.roomAt(this.xr.camera.position)?.key,
            visit: (key) => this.visit(key),
            leave: () => this.leave(),
            openLink: (url, entry) => this.openLink(url, entry),
            around: (entry) => {
                // A featured one hangs in two rooms: the one the visitor is in counts
                const holds = (r) => r?.slots.some((s) => s.entry === entry);
                const here = this.roomAt(this.xr.camera.position);
                const list = (holds(here) ? here : this.plan.rooms.find(holds))?.slots.map((s) => s.entry) || [];
                return { list, at: list.indexOf(entry) };
            },
        });
        this.tag = new HeadsetTag(scene, layerMask);
        const skin = flat("hand", "#d9dbe3");
        this.hands = Object.fromEntries(HANDS.map((hand) => {
            const model = new HandModel(scene, skin, layerMask);
            model.root.parent = this.parts;
            return [hand, model];
        }));
        this.helpDown = { left: false, right: false };
        this.goal = { left: null, right: null }; // where a bare hand points at the floor
        this.arcMaterial = flat("arc", "#6fe3a5", 0.9);
        this.arc = Array.from({ length: ARC.dots }, () => add(CreateBox("arc", { size: 0.022 }, scene), this.arcMaterial));
        this.spot = new TransformNode("spot", scene);
        this.spot.parent = this.parts;
        add(CreateCylinder("spot.ring", { diameter: 0.62, height: 0.012, tessellation: 40 }, scene), this.arcMaterial, this.spot);
        add(CreateGround("spot.middle", { width: 0.2, height: 0.2 }, scene), grip, this.spot).position.y = 0.012;
        this.showArc(null);
        this.parts.setEnabled(false);
    }

    /* ---------- every frame ---------- */

    update(seconds) {
        const { session, currentFrame: frame, referenceSpace } = this.xr.sessionManager;
        if (!this.inside || !frame || !referenceSpace) return;
        const dt = Math.min(seconds, 0.1);
        this.look();

        const sticks = {};
        const { held, bare, here } = this.present;
        for (const hand of HANDS) held[hand] = bare[hand] = here[hand] = false;
        this.moving = false;
        for (const source of session.inputSources) {
            const wand = this.wands[source.handedness];
            if (!wand) continue;
            here[source.handedness] = true;
            this.sources[source.handedness] = source;
            const grip = source.gripSpace && !source.hand && frame.getPose(source.gripSpace, referenceSpace);
            if (grip) {
                held[source.handedness] = true;
                this.follow(wand, grip.transform);
                this.dress(source);
            }
            const ray = source.handedness === this.aim ? null : frame.getPose(source.targetRaySpace, referenceSpace);
            this.point(source.handedness, ray?.transform, Boolean(source.hand));
            if (source.hand) {
                bare[source.handedness] = true;
                this.hands[source.handedness].update(frame, source.hand, referenceSpace);
                continue;
            }
            this.help(source);
            // Controllers with a touchpad put its two axes before those of the stick
            const axes = source.gamepad?.axes || [];
            if (axes.length >= 2) sticks[source.handedness] = { x: axes[axes.length >= 4 ? 2 : 0], y: axes[axes.length >= 4 ? 3 : 1], source };
        }
        for (const hand of HANDS) {
            this.wands[hand].setEnabled(held[hand]);
            if (!bare[hand]) this.hands[hand].hide();
            if (!here[hand]) this.point(hand, null);
        }
        this.panel.tick(dt);
        this.panel.heat(this.pointed.right?.button || this.pointed.left?.button || null);
        this.tend(dt);
        const { left, right } = this.pointed;
        const named = !this.panel.open && ((right?.box && right) || (left?.box && left));
        if (named) this.tag.show(named.bare ? "Pinch" : "Trigger", named.box.metadata.entry.title, named.at, this.xr.camera.position);
        else this.tag.hide();

        // With a single controller that one turns and jumps.
        const turner = sticks.right || sticks.left;
        if (sticks.right && sticks.left && this.comfort.walk) this.walk(sticks.left, dt);
        if (turner) this.steer(turner, frame, referenceSpace, dt);
        else {
            this.aim = null;
            this.showArc(null);
            this.showSpot(this.goal.right || this.goal.left);
        }
        this.comfort.update(this.xr.camera, this.moving, dt);
    }

    /* ---------- pointing and opening ---------- */

    point(hand, pose, bare = false) {
        const beam = this.beams[hand];
        this.goal[hand] = null;
        beam.setEnabled(Boolean(pose));
        this.cursors[hand].setEnabled(false);
        if (!pose) { this.pointAt(hand, null); return; }
        this.follow(beam, pose);
        const from = beam.position.clone();
        const dir = Vector3.Forward().applyRotationQuaternion(beam.rotationQuaternion);
        const onPanel = this.panel.hit(from, dir);
        // Only the unseen boxes around displays and walls can be picked, so this stays cheap
        const pick = onPanel ? null : this.scene.pickWithRay(new Ray(from, dir, REACH), (m) => m.isPickable && m.isEnabled());
        const box = pick?.hit && pick.pickedMesh.metadata?.entry ? pick.pickedMesh : null;
        this.pointAt(hand, onPanel ? { button: onPanel.button, panel: true } : box && { box, at: pick.pickedPoint, bare });
        const far = onPanel ? onPanel.far : pick?.hit ? pick.distance : REACH;
        if (bare && !onPanel && !box && !this.panel.open) this.goal[hand] = this.floorSpot(from, dir);
        const shown = onPanel || box ? far : Math.min(far, 1.2); // a short stub when there is nothing to open
        if (onPanel || box) {
            const cursor = this.cursors[hand];
            cursor.setEnabled(true);
            cursor.position.copyFrom(from).addInPlace(dir.scale(shown - 0.006));
            cursor.scaling.setAll((onPanel ? onPanel.button : box) ? 0.012 + shown * 0.006 : 0.008 + shown * 0.003); // about as large from anywhere
        }
        beam.position.addInPlace(dir.scale(shown / 2));
        beam.scaling.z = shown;
    }

    pointAt(hand, what) {
        const before = this.pointed[hand]?.box;
        const target = what?.box || what?.button;
        if (target && target !== (before || this.pointed[hand]?.button)) this.buzz(hand, 0.15, 12);
        this.pointed[hand] = what;
        if (before === what?.box) return;
        const other = this.pointed[hand === "left" ? "right" : "left"]?.box;
        if (before && before !== other) before.metadata.grow(false);
        what?.box?.metadata.grow(true);
    }

    // A short tick in the hand, where the controller can do it.
    buzz(hand, strength, ms) {
        this.sources[hand]?.gamepad?.hapticActuators?.[0]?.pulse?.(strength, ms)?.catch?.(() => { });
    }

    press(hand) {
        const at = this.pointed[hand];
        if (at?.button || at?.box || this.goal[hand]) this.buzz(hand, 0.5, 30);
        if (at?.panel) at.button?.press();
        else if (at?.box) {
            this.panel.showEntry(at.box.metadata.entry);
            this.standPanel();
        } else if (this.panel.open) this.panel.close();
        else if (this.goal[hand]) this.jumpTo(this.goal[hand]);
        else if (this.present.bare[hand]) { this.panel.showMenu(); this.standPanel(); } // hands have no menu button
    }

    // Opens a page beside this one. Where the headset does not allow that, VR ends and the entry's own window offers the same links.
    openLink(url, entry) {
        const page = window.open(url, "_blank");
        if (page) page.opener = null;
        else { this.later = entry; this.leave(); }
    }

    // Without sticks one goes where one points at the floor.
    floorSpot(from, dir) {
        if (dir.y > -0.12) return null;
        const far = from.y / -dir.y;
        const at = { x: from.x + dir.x * far, z: from.z + dir.z * far };
        return far < HAND_REACH && this.walker.sight(from, dir, far) >= far - 1e-6 && this.canStand(at.x, at.z) ? at : null;
    }

    // The lower button of either controller brings the help and settings back.
    help({ handedness, gamepad }) {
        const down = Boolean(gamepad?.buttons[4]?.pressed);
        if (down && !this.helpDown[handedness]) {
            if (this.panel.open && this.panel.tab) this.panel.close();
            else { this.panel.showMenu(); this.standPanel(); }
        }
        this.helpDown[handedness] = down;
    }

    // In front of the visitor. With something in the way of its middle or its sides it comes nearer and gets smaller, so it looks the same.
    standPanel() {
        const { x, y, z } = this.xr.camera.position;
        const side = Math.atan2(PANEL.w / 2, PANEL.far);
        const free = [-side, 0, side].map((turn) => {
            const dir = { x: Math.sin(this.heading + turn), y: 0, z: Math.cos(this.heading + turn) };
            return this.walker.sight({ x, y, z }, dir, PANEL.far / Math.cos(turn), 0.08) * Math.cos(turn);
        });
        const far = Math.max(0.45, Math.min(...free));
        this.panel.place(x + Math.sin(this.heading) * far, Math.max(0.9, y - 0.1 * (far / PANEL.far)), z + Math.cos(this.heading) * far, this.heading, far / PANEL.far);
    }

    tend(dt) {
        if (this.greet > 0 && (this.greet -= dt) <= 0) {
            this.greeted = true;
            this.panel.showMenu("controls", true);
            this.standPanel();
        }
        const { x, z } = this.xr.camera.position;
        if (this.panel.open && Math.hypot(this.panel.mesh.position.x - x, this.panel.mesh.position.z - z) > 3.5) this.panel.close();
    }

    // The way one faces, seen from above. Kept while looking straight up or down.
    look() {
        const ahead = Vector3.Forward().applyRotationQuaternion(this.xr.camera.rotationQuaternion);
        if (Math.hypot(ahead.x, ahead.z) > 0.2) this.heading = Math.atan2(ahead.x, ahead.z);
    }

    // The simple controller stays until the real one is there, or for good when there is none.
    dress(source) {
        const hand = source.handedness;
        const key = source.profiles.join();
        const now = this.models[hand];
        if (now?.key === key) { now.controller?.update(source.gamepad); return; }
        now?.controller?.dispose();
        const mine = { key, controller: null };
        this.models[hand] = mine;
        this.plain(hand, true);
        loadController(this.scene, source, this.layerMask).then((controller) => {
            if (!controller) return;
            if (this.gone || this.models[hand] !== mine) { controller.dispose(); return; }
            mine.controller = controller;
            controller.root.parent = this.wands[hand];
            this.plain(hand, false);
        }).catch((err) => console.warn("No controller model:", err.message));
    }

    plain(hand, yes) { this.wands[hand].getChildMeshes(true).forEach((m) => m.setEnabled(yes)); }

    // The headset counts z the other way round.
    follow(node, { position: p, orientation: q }) {
        node.position.set(p.x, p.y, -p.z);
        node.rotationQuaternion.set(q.x, q.y, -q.z, -q.w);
    }

    walk({ x, y }, dt) {
        const push = Math.hypot(x, y);
        if (push < DEAD) return;
        this.moving = true;
        const pace = (WALK * Math.min(1, (push - DEAD) / (0.95 - DEAD))) / push;
        const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
        const [side, ahead] = [x * pace, -y * pace];
        const at = this.xr.camera.position;
        this.walker.place(at.x, at.z);
        this.walker.move(sin * ahead + cos * side, cos * ahead - sin * side, dt);
        at.x = this.walker.at.x;
        at.z = this.walker.at.z;
    }

    steer({ x, y, source }, frame, space, dt) {
        // The controller that was aiming is gone: the other one does not finish its jump
        if (this.aim && this.aim !== source.handedness) { this.aim = null; this.showArc(null); }
        if (this.aim) {
            const pose = frame.getPose(source.targetRaySpace, space);
            if (pose) this.showArc(this.throwArc(pose.transform));
            if (Math.hypot(x, y) > 0.4) return;
            if (this.landing) this.jumpTo(this.landing);
            this.aim = null;
            this.showArc(null);
            this.turned = true; // the stick has to rest before it turns
            return;
        }
        if (Math.abs(x) < 0.4 && Math.abs(y) < 0.4) this.turned = false;
        else if (this.turned) return;
        else if (y < -0.7 && Math.abs(y) > Math.abs(x)) this.aim = source.handedness;
        else if (this.comfort.smooth && Math.abs(x) >= 0.4) {
            this.moving = true;
            this.turn(x * SPIN * dt);
        } else if (Math.abs(x) > 0.7) {
            this.turned = true;
            this.turn(Math.sign(x) * TURN);
        }
    }

    // About the head, so one stays where one stands.
    turn(angle) {
        const q = this.xr.camera.rotationQuaternion;
        Quaternion.RotationAxis(Vector3.Up(), angle).multiplyToRef(q, q);
        q.normalize();
    }

    jumpTo({ x, z }, facing = null) {
        this.comfort.blink(() => {
            const at = this.xr.camera.position;
            at.x = x;
            at.z = z;
            if (facing !== null) this.turn(facing - this.heading);
        });
    }

    visit(key) {
        this.panel.close();
        const place = entranceOf(this.plan, this.plan.rooms.find((r) => r.key === key));
        this.jumpTo(place, place.facing);
    }

    roomAt({ x, z }) { return this.plan.rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1); }

    // The path of something thrown from the hand, up to the floor or the first solid thing.
    throwArc({ position: p, orientation: q }) {
        const at = { x: p.x, y: p.y, z: -p.z };
        const dir = Vector3.Forward().applyRotationQuaternion(new Quaternion(q.x, q.y, -q.z, -q.w));
        const v = { x: dir.x * ARC.speed, y: dir.y * ARC.speed, z: dir.z * ARC.speed };
        const points = [{ ...at }];
        for (let i = 0; i < 60; i++) {
            v.y -= ARC.gravity * ARC.step;
            const length = Math.hypot(v.x, v.y, v.z);
            const way = { x: v.x / length, y: v.y / length, z: v.z / length };
            let far = length * ARC.step;
            const floor = way.y < 0 ? at.y / -way.y : Infinity;
            const free = this.walker.sight(at, way, Math.min(far, floor));
            const blocked = free < Math.min(far, floor) - 1e-6;
            far = free;
            at.x += way.x * far;
            at.y += way.y * far;
            at.z += way.z * far;
            points.push({ ...at });
            if (blocked) return { points, good: false };
            if (floor <= length * ARC.step) return { points, good: this.canStand(at.x, at.z) };
        }
        return { points, good: false };
    }

    canStand(x, z) {
        return Boolean(this.roomAt({ x, z })) && this.walker.free(x, z);
    }

    showSpot(at) {
        this.spot.setEnabled(Boolean(at));
        if (!at) return;
        this.spot.position.set(at.x, 0.02, at.z);
        this.arcMaterial.emissiveColor = GOOD;
    }

    showArc(path) {
        this.landing = path?.good ? path.points[path.points.length - 1] : null;
        this.showSpot(this.landing);
        if (path) this.arcMaterial.emissiveColor = path.good ? GOOD : BAD;
        this.arc.forEach((dot, i) => {
            dot.setEnabled(Boolean(path));
            if (!path) return;
            const along = ((i + 1) / this.arc.length) * (path.points.length - 1);
            const [a, b] = [path.points[Math.floor(along)], path.points[Math.ceil(along)]];
            const t = along % 1;
            dot.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
        });
    }

    dispose() {
        this.gone = true;
        this.xr.camera.compensateOnFirstFrame = false; // else the engine looks for the page's camera, which is gone too
        this.xr.dispose();
    }
}
