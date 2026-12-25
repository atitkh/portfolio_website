// What makes moving in a headset easier on the stomach. The visitor's choices are kept in the browser.
import { Mesh, StandardMaterial, Color3, VertexData } from "./babylon";

const KEPT = "vr-comfort";
const EDGE = { from: 0.6, to: 1.05, out: 1.75, distance: 0.6, dark: 0.85 }; // angles from the middle of the view
const ALWAYS = 519; // drawn over everything

export const CHOICES = [
    { key: "walk", words: ["Move: jumps only", "Move: walk and jump"] },
    { key: "smooth", words: ["Turn: in steps", "Turn: smoothly"] },
    { key: "edges", words: ["Dark edges: off", "Dark edges: on"] },
];

export class Comfort {
    constructor(scene, layerMask) {
        this.walk = true;
        this.smooth = false;
        this.edges = true;
        try { Object.assign(this, JSON.parse(localStorage.getItem(KEPT)) || {}); } catch { /* nothing kept, or not allowed */ }
        this.dark = 0;
        this.mesh = this.build(scene, layerMask);
    }

    change(key) {
        this[key] = !this[key];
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

    rest() {
        this.dark = 0;
        this.mesh.setEnabled(false);
    }

    update(camera, moving, dt) {
        const want = moving && this.edges ? 1 : 0;
        this.dark += (want - this.dark) * (1 - Math.exp(-9 * dt));
        this.mesh.setEnabled(this.dark > 0.02);
        this.mesh.visibility = this.dark;
        this.mesh.position.copyFrom(camera.position);
        this.mesh.rotationQuaternion = camera.rotationQuaternion;
    }
}
