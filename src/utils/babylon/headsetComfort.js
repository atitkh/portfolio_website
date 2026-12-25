// What makes moving in a headset easier on the stomach. The visitor's choices are kept in the browser.
import { CreateSphere, Mesh, StandardMaterial, Color3, VertexData } from "./babylon";

const KEPT = "vr-comfort";
const EDGE = { from: 0.6, to: 1.05, out: 1.75, distance: 0.6, dark: 0.85 }; // angles from the middle of the view
const ALWAYS = 519; // drawn over everything

export const CHOICES = [
    { key: "walk", name: "Moving", about: "Jumping is the calmer way", off: "Jump only", on: "Walk and jump" },
    { key: "smooth", name: "Turning", about: "Steps are easier on the stomach", off: "In steps", on: "Smoothly" },
    { key: "edges", name: "Dark edges", about: "Narrows the view while you move", off: "Off", on: "On" },
];

export class Comfort {
    constructor(scene, layerMask) {
        this.walk = true;
        this.smooth = false;
        this.edges = true;
        try { Object.assign(this, JSON.parse(localStorage.getItem(KEPT)) || {}); } catch { /* nothing kept, or not allowed */ }
        this.dark = 0;
        this.mesh = this.build(scene, layerMask);
        // All black, for the moment of a jump
        this.lid = CreateSphere("lid", { diameter: 0.5, segments: 8 }, scene);
        Object.assign(this.lid, { material: this.mesh.material, layerMask, isPickable: false, alwaysSelectAsActiveMesh: true, alphaIndex: 1001 });
        this.shut = 0;
        this.lid.setEnabled(false);
    }

    set(key, value) {
        this[key] = value;
        try { localStorage.setItem(KEPT, JSON.stringify({ walk: this.walk, smooth: this.smooth, edges: this.edges })); } catch { /* only for this visit */ }
    }

    // A ring around the view, clear in the middle and black outside.
    build(scene, layerMask) {
        const [positions, colors, indices] = [[], [], []];
        const around = 40;
        const rings = [[EDGE.from, 0], [EDGE.to, EDGE.dark], [EDGE.out, EDGE.dark]];
        for (const [angle, alpha] of rings) {
            for (let i = 0; i < around; i++) {
                const turn = (i / around) * Math.PI * 2;
                positions.push(Math.sin(angle) * Math.cos(turn) * EDGE.distance, Math.sin(angle) * Math.sin(turn) * EDGE.distance, Math.cos(angle) * EDGE.distance);
                colors.push(0, 0, 0, alpha);
            }
        }
        for (let r = 0; r < rings.length - 1; r++) {
            for (let i = 0; i < around; i++) {
                const [a, b] = [r * around + i, r * around + ((i + 1) % around)];
                indices.push(a, b, a + around, b, b + around, a + around);
            }
        }
        const mesh = new Mesh("edges", scene);
        const data = new VertexData();
        Object.assign(data, { positions, colors, indices });
        data.applyToMesh(mesh);
        const m = new StandardMaterial("edges", scene);
        m.disableLighting = true;
        m.emissiveColor = Color3.Black();
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.depthFunction = ALWAYS;
        Object.assign(mesh, { material: m, layerMask, isPickable: false, alwaysSelectAsActiveMesh: true, hasVertexAlpha: true, alphaIndex: 1000 });
        mesh.setEnabled(false);
        return mesh;
    }

    // Closes the eyes for a moment and does something meanwhile.
    blink(meanwhile) {
        this.meanwhile = meanwhile;
    }

    // Starts black and opens.
    wake() {
        this.shut = 1.6;
    }

    eyelids(dt) {
        if (this.meanwhile) {
            this.shut = Math.min(1, this.shut + dt / 0.09);
            if (this.shut >= 1) {
                const run = this.meanwhile;
                this.meanwhile = null; // first, so that a failing one is not tried again every frame
                run();
            }
        } else this.shut = Math.max(0, this.shut - dt / 0.2);
        this.lid.setEnabled(this.shut > 0.01);
        this.lid.visibility = Math.min(0.999, this.shut); // at 1 it would be drawn with the solid things, under cards and beams
    }

    rest() {
        this.meanwhile = null;
        this.shut = 0;
        this.lid.setEnabled(false);
        this.dark = 0;
        this.mesh.setEnabled(false);
    }

    update(camera, moving, dt) {
        const want = moving && this.edges ? 1 : 0;
        this.dark += (want - this.dark) * (1 - Math.exp(-9 * dt));
        this.mesh.setEnabled(this.dark > 0.02);
        this.mesh.visibility = this.dark;
        this.eyelids(dt);
        this.lid.position.copyFrom(camera.position);
        this.mesh.position.copyFrom(camera.position);
        this.mesh.rotationQuaternion = camera.rotationQuaternion;
    }
}
