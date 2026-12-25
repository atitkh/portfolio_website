// Builds the VR gallery from its floor plan (galleryPlan.js): walls, floors, displays, awards case and the minimap shapes.
// Everything that never changes is collected into one mesh per room and material, with its light worked out here and stored in the vertex
// colours: no lamps to compute while walking, which keeps phones and headsets fast. Soft shadows and glows are plain see-through patches.
// The floor shines because the room is there a second time, upside down below it (not on touch devices). Pictures load nearest first.
import {
    ActionManager, Color3, CreateBox, CreateGround, CreatePlane, DynamicTexture, ExecuteCodeAction, FresnelParameters, Matrix, Mesh, PBRMaterial, Quaternion, StandardMaterial, Texture, TransformNode,
    Vector3, VertexData,
} from "./babylon";
import { PORTAL, wallsOf } from "./galleryPlan";
import { HERO, OAK, STONE, STYLES, canvasFor, certificateCanvas, glowCanvas, helpCanvas, paint, plasterCanvas, oakCanvas, shadowCanvas, stoneCanvas, textCanvas } from "./galleryPainter";

// The avatar is twice life size, so the building is too.
export const SCALE = 1; // units of the scene in a metre; a headset needs it to be 1
export const MAIN = 1; // layer of the visitor's camera
export const MAP = 2; // layer of the minimap
const LOADS_AT_ONCE = 6;

export const THEMES = {
    atrium: { wall: "#e4dccd", map: "#e4dccd", light: 1 },
    lenses: { wall: "#28606a", map: "#28606a", light: 1 },
    design: { wall: "#b4623f", map: "#b4623f", light: 1 },
    arcade: { wall: "#2a2352", map: "#4a3f94", light: 0.62 },
    lab: { wall: "#c3cdd5", map: "#9fb0bd", light: 1 },
    papers: { wall: "#3c6452", map: "#3c6452", light: 1 },
    press: { wall: "#c2b49b", map: "#c2b49b", light: 1 },
    community: { wall: "#46597f", map: "#46597f", light: 1 },
};
const NEON = ["#ff3fa4", "#35d6ff", "#ffb030"];
const PLACE_COLORS = ["#e0a526", "#c9ced4", "#b3703a"];

const lin = (hex) => { const c = Color3.FromHexString(hex); return [c.r, c.g, c.b]; };
const RY = (turn, x, z) => Matrix.RotationY(turn).multiply(Matrix.Translation(x, 0, z));

// Puts a mesh where a matrix says (turn and place only).
function place3(mesh, m) {
    mesh.rotationQuaternion = Quaternion.FromRotationMatrix(m.getRotationMatrix());
    mesh.position = m.getTranslation();
}

// Triangles of one material, gathered in metres.
class Bucket {
    constructor() { this.positions = []; this.normals = []; this.uvs = []; this.colors = []; this.indices = []; }

    // Four corners, counter-clockwise from the lower left as seen from the front.
    // `normal` is one direction, or one per corner for a rounded look.
    quad(corners, normal, m, uv = [0, 0, 1, 0, 1, 1, 0, 1], colors = null) {
        const at = this.positions.length / 3;
        const turned = (Array.isArray(normal[0]) ? normal : [normal]).map((v) => Vector3.TransformNormal(new Vector3(...v), m));
        corners.forEach((c, i) => {
            const p = Vector3.TransformCoordinates(new Vector3(...c), m);
            const n = turned[i] || turned[0];
            this.positions.push(p.x, p.y, p.z);
            this.normals.push(n.x, n.y, n.z);
            this.uvs.push(uv[i * 2], uv[i * 2 + 1]);
            this.colors.push(...(colors ? colors[i] : [1, 1, 1]), 1);
        });
        this.indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }

    box(w, h, d, x, y, z, m) {
        const [a, b, c, e, f, g] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
        this.quad([[a, c, f], [b, c, f], [b, e, f], [a, e, f]], [0, 0, -1], m);
        this.quad([[b, c, g], [a, c, g], [a, e, g], [b, e, g]], [0, 0, 1], m);
        this.quad([[a, c, g], [a, c, f], [a, e, f], [a, e, g]], [-1, 0, 0], m);
        this.quad([[b, c, f], [b, c, g], [b, e, g], [b, e, f]], [1, 0, 0], m);
        this.quad([[a, e, f], [b, e, f], [b, e, g], [a, e, g]], [0, 1, 0], m);
        this.quad([[a, c, g], [b, c, g], [b, c, f], [a, c, f]], [0, -1, 0], m);
    }

    // A round shape from its outline [[radius, height], ...].
    lathe(outline, x, y, z, scale, m, sides = 18) {
        for (let i = 0; i < outline.length - 1; i++) {
            const [r0, h0] = outline[i];
            const [r1, h1] = outline[i + 1];
            for (let s = 0; s < sides; s++) {
                const [t0, t1] = [(s / sides) * 2 * Math.PI, ((s + 1) / sides) * 2 * Math.PI];
                const pt = (r, h, t) => [x + Math.cos(t) * r * scale, y + h * scale, z + Math.sin(t) * r * scale];
                const out = (t) => { const v = new Vector3(Math.cos(t) * (h1 - h0), r0 - r1, Math.sin(t) * (h1 - h0)).normalize(); return [v.x, v.y, v.z]; };
                this.quad([pt(r0, h0, t0), pt(r0, h0, t1), pt(r1, h1, t1), pt(r1, h1, t0)], [out(t0), out(t1), out(t1), out(t0)], m);
            }
        }
    }

    mesh(name, scene, material, parent) {
        if (!this.indices.length) return null;
        const mesh = new Mesh(name, scene);
        const data = new VertexData();
        Object.assign(data, { positions: this.positions, normals: this.normals, uvs: this.uvs, colors: this.colors, indices: this.indices });
        data.applyToMesh(mesh);
        mesh.material = material;
        mesh.parent = parent;
        mesh.layerMask = MAIN;
        mesh.isPickable = false;
        mesh.freezeWorldMatrix();
        mesh.doNotSyncBoundingInfo = true;
        return mesh;
    }
}

export class GalleryRoom {
    constructor(scene, plan, { onOpen, isMobile = false }) {
        this.scene = scene;
        this.plan = plan;
        this.onOpen = onOpen;
        this.isMobile = isMobile;
        this.root = new TransformNode("gallery", scene);
        this.root.scaling.setAll(SCALE);
        this.root.computeWorldMatrix(true);
        this.queue = [];
        this.disposed = false;
        this.root.freezeWorldMatrix();
        if (!isMobile) {
            this.mirror = new TransformNode("mirror", scene);
            this.mirror.scaling.set(SCALE, -SCALE, SCALE);
            this.mirror.freezeWorldMatrix();
        }
        this.materials();
        plan.rooms.forEach((room) => this.room(room));
        this.ground();
    }

    /* ---------- materials ---------- */

    materials() {
        const { scene } = this;
        // Light is in the vertex colours.
        const baked = (name, canvas) => {
            const m = new StandardMaterial(name, scene);
            m.disableLighting = true;
            m.emissiveColor = Color3.White();
            m.backFaceCulling = false;
            if (canvas) m.diffuseTexture = this.texture(name, canvas, true);
            m.freeze();
            return m;
        };
        const solid = (name, hex, { metal = 0, rough = 0.6, glow = 0 } = {}) => {
            const m = new PBRMaterial(name, scene);
            m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
            m.metallic = metal;
            m.roughness = rough;
            m.backFaceCulling = false;
            if (glow) m.emissiveColor = Color3.FromHexString(hex).toLinearSpace().scale(glow);
            return m;
        };
        const shine = (name, hex) => {
            const m = new StandardMaterial(name, scene);
            m.disableLighting = true;
            m.emissiveColor = Color3.FromHexString(hex);
            m.backFaceCulling = false;
            return m;
        };
        this.mat = {
            wall: baked("wall", plasterCanvas()),
            oak: this.floorMaterial("oak", oakCanvas(!this.isMobile)),
            stone: this.floorMaterial("stone", stoneCanvas(!this.isMobile)),
            shadow: this.patch("shadow", shadowCanvas()),
            glow: this.patch("glow", glowCanvas(), true),
            black: solid("black", "#1b1b1f", { rough: 0.45 }),
            white: solid("white", "#efece5", { rough: 0.8 }),
            wood: solid("wood", "#8a5f3c", { rough: 0.5 }),
            dark: solid("dark", "#26223f", { rough: 0.5 }),
            brass: solid("brass", "#a8803c", { metal: 1, rough: 0.42 }),
            cork: solid("cork", "#8d6a48", { rough: 0.95 }),
            red: solid("red", "#c8382c", { rough: 0.35 }),
            leaf: solid("leaf", "#4a7a42", { rough: 0.7 }),
            bark: solid("bark", "#5b4433", { rough: 0.9 }),
            lamp: shine("lamp", "#fff3dc"),
            sky: shine("sky", "#cfe4f7"),
            neon0: shine("neon0", NEON[0]), neon1: shine("neon1", NEON[1]), neon2: shine("neon2", NEON[2]),
            place0: solid("place0", PLACE_COLORS[0], { metal: 1, rough: 0.25 }),
            place1: solid("place1", PLACE_COLORS[1], { metal: 1, rough: 0.25 }),
            place2: solid("place2", PLACE_COLORS[2], { metal: 1, rough: 0.3 }),
        };
    }

    // A floor that lets the mirrored room through: more when seen flat, like varnish.
    floorMaterial(name, canvas) {
        const m = new StandardMaterial(name, this.scene);
        m.disableLighting = true;
        m.emissiveColor = Color3.White();
        m.diffuseTexture = this.texture(name, canvas, true);
        if (this.mirror) {
            m.alpha = 0.01;
            m.opacityFresnelParameters = new FresnelParameters({ bias: 0.12, power: 0.7, leftColor: new Color3(0.6, 0.6, 0.6), rightColor: new Color3(0.97, 0.97, 0.97) });
        }
        return m;
    }

    // Drawing the room twice is too much for a headset, which already draws it once for each eye.
    reflections(on) {
        if (!this.mirror) return;
        this.mirror.setEnabled(on);
        for (const m of [this.mat.oak, this.mat.stone]) {
            m.alpha = on ? 0.01 : 1;
            m.opacityFresnelParameters.isEnabled = on;
        }
    }

    // Soft patches laid on floors and walls: dark for shadows, added light for glows.
    patch(name, canvas, light = false) {
        const m = new StandardMaterial(name, this.scene);
        m.disableLighting = true;
        m.emissiveColor = light ? Color3.White() : Color3.Black();
        m.diffuseColor = light ? Color3.White() : Color3.Black();
        m.diffuseTexture = this.texture(name, canvas);
        m.diffuseTexture.hasAlpha = true;
        m.useAlphaFromDiffuseTexture = true;
        m.backFaceCulling = false;
        m.zOffset = -1;
        if (light) m.alphaMode = 1; // added to what is behind
        return m;
    }

    texture(name, canvas, tile = false) {
        const t = new DynamicTexture(name, canvas, this.scene, !this.isMobile || tile, Texture.TRILINEAR_SAMPLINGMODE);
        t.anisotropicFilteringLevel = this.isMobile ? 2 : 8;
        // Drawn textures stretch their edge unless told to repeat
        t.wrapU = t.wrapV = tile ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
        t.update();
        return t;
    }

    // A flat picture that shows its colours as they are. Local place in metres, seen from -z.
    picture(name, canvas, w, h, place, m, clear = false) {
        const mesh = CreatePlane(name, { width: w, height: h }, this.scene);
        const mat = new StandardMaterial(name, this.scene);
        mat.disableLighting = true;
        mat.emissiveColor = Color3.White();
        mat.diffuseTexture = this.texture(name, canvas);
        if (clear) { mat.diffuseTexture.hasAlpha = true; mat.useAlphaFromDiffuseTexture = true; mesh.alphaIndex = 30; }
        mesh.material = mat;
        mesh.layerMask = MAIN;
        mesh.isPickable = false;
        const local = Matrix.RotationX(place.tilt || 0).multiply(Matrix.Translation(place.x || 0, place.y, place.z)).multiply(m);
        place3(mesh, local);
        mesh.parent = this.root;
        return mesh;
    }

    text(name, words, options, place, m) {
        return this.picture(name, textCanvas(words, options), options.w, options.h, place, m, !options.background);
    }

    // Seen upside down in the floor.
    reflect(mesh) {
        if (!this.mirror || !mesh) return;
        const twin = mesh.clone(`${mesh.name}.mirror`, this.mirror, true);
        twin.isPickable = false;
        twin.unfreezeWorldMatrix();
        twin.computeWorldMatrix(true);
        twin.freezeWorldMatrix();
    }

    // An unseen box that takes the pointer, so nothing behind it can be clicked.
    blocker(w, h, d, x, y, z, m) {
        const box = CreateBox("blocker", { width: w, height: h, depth: d }, this.scene);
        place3(box, Matrix.Translation(x, y, z).multiply(m));
        box.parent = this.root;
        box.visibility = 0;
        box.layerMask = MAIN;
        box.freezeWorldMatrix();
    }

    // A shadow on the floor (y up) or behind something on a wall.
    floorShadow(b, m, w, d, z = 0) { b.shadow.quad([[-w / 2, 0.012, z - d / 2], [w / 2, 0.012, z - d / 2], [w / 2, 0.012, z + d / 2], [-w / 2, 0.012, z + d / 2]], [0, 1, 0], m); }
    wallShadow(b, m, w, h, y) { b.shadow.quad([[-w / 2, y - h / 2, -0.106], [w / 2, y - h / 2, -0.106], [w / 2, y + h / 2, -0.106], [-w / 2, y + h / 2, -0.106]], [0, 0, -1], m); }

    /* ---------- rooms ---------- */

    room(room) {
        const theme = THEMES[room.key];
        const b = new Proxy({}, { get: (t, k) => t[k] || (t[k] = new Bucket()), ownKeys: (t) => Reflect.ownKeys(t), getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k) });
        const spots = [...room.slots, ...(room.awards && room.awards.list.length ? this.caseSpots(room.awards) : [])];
        this.walls(room, theme, b, spots);
        this.floor(room, theme, b, spots);
        this.ceiling(room, theme, b);
        room.slots.forEach((slot, i) => this.display(slot, i, b, room));
        if (room.key === "atrium") this.tree(b);
        if (room.awards && room.awards.list.length) this.awards(room.awards, b);
        if (room.sign) this.instructions(room.sign, b);
        (room.benches || []).forEach((bench) => this.bench(bench, b));
        for (const key of Object.keys(b)) {
            const mesh = b[key].mesh(`${room.key}.${key}`, this.scene, this.mat[key], this.root);
            if (!mesh) continue;
            if (key === "oak" || key === "stone") mesh.alphaIndex = 10;
            else if (key === "shadow") mesh.alphaIndex = 20;
            else if (key === "glow") mesh.alphaIndex = 25;
            else this.reflect(mesh);
        }
        this.mapShape(room, theme);
    }

    // Lamplight at a point of a wall: a soft pool above and around each display, darker towards the floor, the ceiling and the corners.
    shade(theme, height, along, y, length, pools) {
        let v = 0.5 + 0.18 * Math.min(1, y / 1.2) - 0.24 * Math.max(0, (y - height * 0.6) / (height * 0.4));
        v -= 0.12 * (Math.exp(-along / 0.7) + Math.exp(-(length - along) / 0.7));
        for (const p of pools) v += 0.72 * Math.exp(-(((along - p) / 1.3) ** 2)) * Math.exp(-(((y - height * 0.58) / 1.7) ** 2));
        return Math.max(0.12, Math.min(1.3, v)) * theme.light;
    }

    walls(room, theme, b, spots) {
        const color = lin(theme.wall);
        const { x0, x1, z0, z1, height } = room;
        const along = {
            N: (s) => Math.abs(s.z - z1) < 0.1 && s.x - x0, S: (s) => Math.abs(s.z - z0) < 0.1 && x1 - s.x,
            E: (s) => Math.abs(s.x - x1) < 0.1 && z1 - s.z, W: (s) => Math.abs(s.x - x0) < 0.1 && s.z - z0,
        };
        for (const { side, x, z, turn, length, door, pieces } of wallsOf(room)) {
            const m = RY(turn, x, z);
            const pools = spots.map(along[side]).filter((v) => v !== false);
            for (const { from, to, bottom, top } of pieces) {
                const nx = Math.max(1, Math.round((to - from) / 0.45));
                const ny = Math.max(1, Math.round((top - bottom) / 0.45));
                for (let i = 0; i < nx; i++) {
                    for (let j = 0; j < ny; j++) {
                        const [u0, u1] = [from + ((to - from) * i) / nx, from + ((to - from) * (i + 1)) / nx];
                        const [v0, v1] = [bottom + ((top - bottom) * j) / ny, bottom + ((top - bottom) * (j + 1)) / ny];
                        const at = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
                        b.wall.quad(at.map(([u, v]) => [u - length / 2, v, -0.1]), [0, 0, -1], m, at.flatMap(([u, v]) => [u / 2.5, v / 2.5]), at.map(([u, v]) => { const s = this.shade(theme, height, u, v, length, pools); return color.map((c) => Math.min(1, c * s)); }));
                    }
                }
                if (bottom === 0) b.black.box(to - from, 0.16, 0.04, (from + to) / 2 - length / 2, 0.08, -0.12, m);
                this.blocker(to - from, top - bottom, 0.5, (from + to) / 2 - length / 2, (bottom + top) / 2, 0.1, m);
            }
            if (door) {
                const lead = side === { north: "S", south: "N", east: "W", west: "E" }[room.wing];
                if (!lead) {
                    // The doorway belongs to the room it leads out of.
                    for (const s of [-1, 1]) b.brass.box(0.09, PORTAL.height, 0.46, s * (PORTAL.width / 2 - 0.045), PORTAL.height / 2, 0, m);
                    b.brass.box(PORTAL.width, 0.09, 0.46, 0, PORTAL.height - 0.045, 0, m);
                    b.brass.box(PORTAL.width, 0.016, 0.3, 0, 0.004, 0, m); // the sill between two floors
                    const next = this.plan.rooms.find((r) => r !== room && this.meets(room, r, side));
                    if (next) this.text(`sign.${next.key}`, next.name, { w: 4.2, h: 0.62, px: 180, color: room.key === "atrium" ? "#7a5a1e" : "#e9c27a", sign: true, lines: 1, size: 0.8 }, { y: PORTAL.height + 0.52, z: -0.13 }, m);
                }
            }
        }
    }

    meets(a, r, side) {
        const same = (p, q) => Math.abs(p - q) < 0.01;
        return { N: same(a.z1, r.z0), S: same(a.z0, r.z1), E: same(a.x1, r.x0), W: same(a.x0, r.x1) }[side] && (side === "N" || side === "S" ? r.x0 < 0 && r.x1 > 0 : r.z0 < 0 && r.z1 > 0);
    }

    floor(room, theme, b, spots) {
        const { x0, x1, z0, z1 } = room;
        const nx = Math.round((x1 - x0) / 0.4);
        const nz = Math.round((z1 - z0) / 0.4);
        // Stone in the hall and the arcade, oak elsewhere, laid along the way one walks.
        const kind = ["atrium", "arcade"].includes(room.key) ? "stone" : "oak";
        const east = room.wing === "east" || room.wing === "west";
        const uv = ([x, z]) => (kind === "stone" ? [x / STONE, z / STONE] : east ? [x / OAK[0], z / OAK[1]] : [z / OAK[0], x / OAK[1]]);
        const light = (x, z) => {
            const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
            let v = 0.66 - 0.34 * Math.exp(-edge / 0.45);
            if (room.skylight) v += 0.55 * Math.exp(-((x * x + z * z) / 30));
            for (const s of spots) {
                // The pool falls a little in front of the display.
                const [fx, fz] = [s.x - Math.sin(s.turn) * 1.2, s.z - Math.cos(s.turn) * 1.2];
                v += 0.3 * Math.exp(-(((x - fx) ** 2 + (z - fz) ** 2) / 1.8));
            }
            const w = Math.min(1.15, v) * (room.key === "arcade" ? 0.55 : 1);
            return room.key === "arcade" ? [w * 0.95, w * 0.75, w * 1.35].map((c) => Math.min(1, c)) : [w, w, w].map((c) => Math.min(1, c));
        };
        for (let i = 0; i < nx; i++) {
            for (let j = 0; j < nz; j++) {
                const [a, c] = [x0 + ((x1 - x0) * i) / nx, x0 + ((x1 - x0) * (i + 1)) / nx];
                const [d, e] = [z0 + ((z1 - z0) * j) / nz, z0 + ((z1 - z0) * (j + 1)) / nz];
                const at = [[a, d], [c, d], [c, e], [a, e]];
                b[kind].quad(at.map(([x, z]) => [x, 0, z]), [0, 1, 0], Matrix.Identity(), at.flatMap(uv), at.map(([x, z]) => light(x, z)));
            }
        }
    }

    ceiling(room, theme, b) {
        const { x0, x1, z0, z1, height } = room;
        const I = Matrix.Identity();
        const flat = (bucket, a, c, d, e, y, color) => bucket.quad([[a, y, e], [c, y, e], [c, y, d], [a, y, d]], [0, -1, 0], I, undefined, [color, color, color, color]);
        if (room.skylight) {
            const o = 3.1; // how far the glass stays from the walls
            const white = lin("#d9d2c4");
            flat(b.wall, x0, x1, z0, z0 + o, height, white);
            flat(b.wall, x0, x1, z1 - o, z1, height, white);
            flat(b.wall, x0, x0 + o, z0 + o, z1 - o, height, white);
            flat(b.wall, x1 - o, x1, z0 + o, z1 - o, height, white);
            flat(b.sky, x0 + o, x1 - o, z0 + o, z1 - o, height + 0.3, [1, 1, 1]);
            for (let k = 0; k <= 4; k++) {
                const p = x0 + o + ((x1 - x0 - 2 * o) * k) / 4;
                b.black.box(0.1, 0.22, z1 - z0 - 2 * o, p, height + 0.1, 0, I);
                b.black.box(x1 - x0 - 2 * o, 0.22, 0.1, 0, height + 0.1, p, I);
            }
            return;
        }
        flat(b.wall, x0, x1, z0, z1, height, room.key === "arcade" ? lin("#0d0b1c") : lin("#3a3734"));
        // Lamp rails, or neon in the arcade.
        const east = x1 - x0 > z1 - z0;
        if (room.key === "arcade") {
            const tint = (k, f = 1) => { const c = lin(NEON[k]).map((v) => v * f); return [c, c, c, c]; };
            for (let x = x0 + 1.5, k = 0; x < x1 - 1; x += 3, k++) {
                b[`neon${k % 2}`].box(0.05, 0.05, z1 - z0 - 0.5, x, height - 0.08, 0, I);
                b.glow.quad([[x - 1, height - 0.01, z0], [x + 1, height - 0.01, z0], [x + 1, height - 0.01, z1], [x - 1, height - 0.01, z1]], [0, -1, 0], I, [0, 0.5, 1, 0.5, 1, 0.5, 0, 0.5], tint(k % 2, 0.55));
            }
            for (const [k, z, d] of [[0, z1 - 0.16, 0.05], [1, z0 + 0.16, -0.05]]) {
                b[`neon${k}`].box(x1 - x0 - 0.3, 0.05, 0.05, (x0 + x1) / 2, 4.05, z, I);
                b.glow.quad([[x0, 3, z + d], [x1, 3, z + d], [x1, 5, z + d], [x0, 5, z + d]], [0, 0, -Math.sign(d)], I, [0.5, 0, 0.5, 0, 0.5, 1, 0.5, 1], tint(k, 0.7));
            }
            return;
        }
        for (const s of [-1, 1]) {
            if (east) {
                b.black.box(x1 - x0 - 1, 0.06, 0.08, (x0 + x1) / 2, height - 0.12, s * ((z1 - z0) / 2 - 1.6), I);
                for (let x = x0 + 1.5; x < x1 - 1; x += 1.5) b.lamp.box(0.16, 0.05, 0.12, x, height - 0.17, s * ((z1 - z0) / 2 - 1.6), I);
            } else {
                b.black.box(0.08, 0.06, z1 - z0 - 1, s * ((x1 - x0) / 2 - 1.6), height - 0.12, (z0 + z1) / 2, I);
                for (let z = z0 + 1.5; z < z1 - 1; z += 1.5) b.lamp.box(0.12, 0.05, 0.16, s * ((x1 - x0) / 2 - 1.6), height - 0.17, z, I);
            }
        }
    }

    tree(b) {
        const I = Matrix.Identity();
        b.wood.lathe([[0, 0.42], [1.8, 0.42], [1.8, 0]], 0, 0, 0, 1, I, 40);
        b.black.lathe([[0, 0.62], [1.15, 0.62], [1.15, 0.4]], 0, 0, 0, 1, I, 40);
        b.bark.lathe([[0.14, 0.6], [0.09, 2.6], [0.05, 3.6]], 0, 0, 0, 1, I, 10);
        let seed = 11;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const count = this.isMobile ? 500 : 1100;
        for (let i = 0; i < count; i++) {
            const [u, t, r] = [rnd() * 2 - 1, rnd() * 2 * Math.PI, 0.7 + 0.3 * rnd()];
            const q = Math.sqrt(1 - u * u);
            const m = Matrix.RotationYawPitchRoll(rnd() * 6.3, rnd() * 3, 0).multiply(Matrix.Translation(q * Math.cos(t) * 1.25 * r, 3.75 + u * r, q * Math.sin(t) * 1.25 * r));
            b.leaf.quad([[-0.09, 0, 0], [0, -0.2, 0], [0.09, 0, 0], [0, 0.2, 0]], [q * Math.cos(t), u, q * Math.sin(t)], Matrix.Identity().multiply(m));
        }
        this.floorShadow(b, I, 5.6, 5.6);
        this.blocker(0.3, 3.6, 0.3, 0, 1.8, 0, I);
    }

    bench(at, b) {
        const m = RY(at.turn, at.x, at.z);
        b.wood.box(2.2, 0.09, 0.55, 0, 0.415, 0, m);
        for (const s of [-1, 1]) b.black.box(0.08, 0.37, 0.46, s * 0.85, 0.185, 0, m);
        this.floorShadow(b, m, 3, 1.3);
    }

    /* ---------- displays ---------- */

    display(slot, i, b, room) {
        const { entry, style } = slot;
        const m = RY(slot.turn, slot.x, slot.z);
        const s = STYLES[style];
        const k = slot.hero ? HERO : 1;
        const [w, h] = [s.w * k, s.h * k];
        const name = `entry.${entry.id}`;
        const canvas = canvasFor(style);
        paint(canvas, style, null, entry);
        const wallY = slot.hero ? 2.6 : 2.3;
        const targets = [];
        const show = (place, turned = m) => { const p = this.picture(name, canvas, w, h, place, turned); targets.push(p); return p; };
        const hit = (hw, hh, hd, y, z) => {
            const box = CreateBox(`hit.${entry.id}`, { width: hw, height: hh, depth: hd }, this.scene);
            place3(box, Matrix.Translation(0, y, z).multiply(m));
            box.parent = this.root;
            box.visibility = 0;
            box.layerMask = MAIN;
            this.clickable(box, targets, entry);
        };
        const label = (y, z = -0.12) => this.text(`label.${entry.id}`, entry.title, { w: 1.5, h: 0.32, px: 200, background: "#f3f0e9", size: 0.4 }, { y, z }, m);

        if (!["slab", "cabinet"].includes(style)) this.wallShadow(b, m, w + 0.95, h + (style === "screen" ? 1.4 : 0.95), wallY - 0.1);
        if (style === "frame") {
            b.brass.box(w + 0.14, h + 0.14, 0.08, 0, wallY, -0.14, m);
            show({ y: wallY, z: -0.19 });
            label(wallY - h / 2 - 0.36);
            hit(w, h, 0.2, wallY, -0.2);
        } else if (style === "lightbox") {
            b.black.box(w + 0.1, h + 0.1, 0.26, 0, wallY, -0.22, m);
            show({ y: wallY, z: -0.36 });
            this.text(`label.${entry.id}`, entry.title, { w: 1.9, h: 0.3, px: 180, color: "#ffe2b0", size: 0.55, lines: 1 }, { y: wallY - h / 2 - 0.33, z: -0.12 }, m);
            hit(w, h, 0.3, wallY, -0.25);
        } else if (style === "screen") {
            b.black.box(w + 0.16, h + 0.62, 0.1, 0, wallY + 0.02, -0.15, m);
            show({ y: wallY + 0.2, z: -0.21 });
            this.text(`label.${entry.id}`, entry.title, { w: w * 0.95, h: 0.34, px: 180, color: "#7fe0ff", size: 0.5 }, { y: wallY - h / 2 - 0.03, z: -0.21 }, m);
            b.wood.box(w + 0.16, 0.06, 0.5, 0, 0.8, -0.34, m);
            hit(w, h + 0.4, 0.2, wallY, -0.2);
        } else if (style === "poster") {
            b.wood.box(w + 0.1, h + 0.1, 0.05, 0, wallY, -0.13, m);
            b.brass.box(w + 0.26, 0.07, 0.07, 0, wallY + h / 2 + 0.08, -0.14, m);
            show({ y: wallY, z: -0.17 });
            hit(w, h, 0.2, wallY, -0.18);
        } else if (style === "clipping") {
            const y = wallY + 0.12;
            const tilted = Matrix.RotationZ(((i % 3) - 1) * 0.028).multiply(Matrix.Translation(0, y, 0)).multiply(m);
            b.cork.box(2.25, 3, 0.05, 0, y, -0.12, m);
            show({ y: 0, z: -0.17 }, tilted);
            b.red.box(0.08, 0.08, 0.06, 0, h / 2 - 0.05, -0.2, tilted);
            hit(w, h, 0.2, y, -0.2);
        } else if (style === "photo") {
            const y = 2.35;
            const tilted = Matrix.RotationZ((i % 2 ? 1 : -1) * 0.03).multiply(Matrix.Translation(0, y, 0)).multiply(m);
            show({ y: 0, z: -0.15 }, tilted);
            hit(w, h, 0.2, y, -0.2);
            for (let q = 0; q < 6; q++) b.lamp.box(0.07, 0.09, 0.07, -1.35 + q * 0.54, 3.95 + 0.1 * Math.cos(((q + i * 6) * Math.PI) / 3), -0.18, m);
        } else if (style === "slab") {
            b.black.box(w + 0.3, h + 1.05, 0.26, 0, (h + 1.05) / 2, 0, m);
            const back = RY(slot.turn + Math.PI, slot.x, slot.z);
            const first = show({ y: h / 2 + 0.85, z: -0.14 });
            const second = first.clone(`${name}.back`);
            place3(second, Matrix.Translation(0, h / 2 + 0.85, -0.14).multiply(back));
            targets.push(second);
            for (const [side, mm] of [["", m], [".back", back]]) this.text(`label.${entry.id}${side}`, entry.title, { w, h: 0.4, px: 180, color: "#e9c27a", size: 0.62, lines: 1, sign: true }, { y: 0.45, z: -0.14 }, mm);
            hit(w + 0.3, h + 1, 0.4, h / 2 + 0.6, 0);
            this.floorShadow(b, m, w + 1.7, 1.9);
        } else if (style === "cabinet") {
            this.cabinet(slot, i, b, m, show, entry);
            hit(1.3, 2.6, 1, 1.4, -0.6);
            this.floorShadow(b, m, 2.4, 2.3, -0.55);
            const c = lin(NEON[i % 3]).map((v) => v * 0.75);
            b.glow.quad([[-1.75, -0.4, -0.108], [1.75, -0.4, -0.108], [1.75, 4.2, -0.108], [-1.75, 4.2, -0.108]], [0, 0, -1], m, undefined, [c, c, c, c]);
            const f = c.map((v) => v * 0.5);
            b.glow.quad([[-1.5, 0.016, -3.2], [1.5, 0.016, -3.2], [1.5, 0.016, -0.6], [-1.5, 0.016, -0.6]], [0, 1, 0], m, undefined, [f, f, f, f]);
        }
        targets.forEach((t) => this.reflect(t));
        this.queue.push({ entry, style, canvas, texture: targets[0].material.diffuseTexture, first: ["community", "atrium"].includes(room.key) });
    }

    cabinet(slot, i, b, m, show, entry) {
        const glow = b[`neon${i % 3}`];
        // Outline of the side panels, from the wall forwards: [depth, height].
        const side = [[0, 0], [-0.95, 0], [-1, 0.95], [-1.12, 1.05], [-0.62, 1.25], [-0.42, 2.3], [-0.72, 2.42], [-0.72, 2.8], [0, 2.8]];
        for (const s of [-1, 1]) {
            const x = s * 0.62;
            for (let k = 0; k < side.length - 1; k++) {
                const [[z0, y0], [z1, y1]] = [side[k], side[k + 1]];
                b.black.quad([[x - 0.04, y0, z0], [x + 0.04, y0, z0], [x + 0.04, y1, z1], [x - 0.04, y1, z1]], [0, 0.3, -1], m);
                if (k >= 2 && k < 7) glow.quad([[x - 0.045, y0, z0 - 0.012], [x + 0.045, y0, z0 - 0.012], [x + 0.045, y1, z1 - 0.012], [x - 0.045, y1, z1 - 0.012]], [0, 0, -1], m);
            }
            // The panel itself: slices between the outline and the wall.
            for (const f of [-0.04, 0.04]) for (let k = 1; k < side.length - 2; k++) {
                const [[z0, y0], [z1, y1]] = [side[k], side[k + 1]];
                b.dark.quad([[x + f, y0, 0], [x + f, y0, z0], [x + f, y1, z1], [x + f, y1, 0]], [Math.sign(f), 0, 0], m);
            }
        }
        b.dark.box(1.16, 0.95, 0.7, 0, 0.475, -0.55, m);
        b.dark.quad([[-0.58, 1.02, -1.1], [0.58, 1.02, -1.1], [0.58, 1.22, -0.62], [-0.58, 1.22, -0.62]], [0, 0.92, -0.38], m);
        for (let q = 0; q < 3; q++) b[`neon${q}`].box(0.07, 0.05, 0.07, 0.12 + q * 0.14, 1.15, -0.86, m);
        b.black.box(0.04, 0.2, 0.04, -0.28, 1.2, -0.86, m);
        b.red.box(0.1, 0.1, 0.1, -0.28, 1.32, -0.86, m);
        const tilt = -Math.atan2(0.2, 1.05);
        b.black.quad([[-0.58, 1.22, -0.6], [0.58, 1.22, -0.6], [0.58, 2.32, -0.4], [-0.58, 2.32, -0.4]], [0, 0.1, -1], m);
        show({ y: 1.77, z: -0.52, tilt: -tilt });
        b.black.box(1.16, 0.4, 0.6, 0, 2.6, -0.4, m);
        this.text(`label.${entry.id}`, entry.title, { w: 1.12, h: 0.34, px: 260, background: "#fff3d6", size: 0.5, lines: 2 }, { y: 2.6, z: -0.715 }, m);
    }

    clickable(box, targets, entry) {
        box.isPickable = true;
        box.actionManager = new ActionManager(this.scene);
        const size = targets.map((t) => t.scaling.clone());
        const grow = (f) => () => targets.forEach((t, n) => { t.scaling = size[n].scale(f); });
        box.metadata = { entry, grow: (on) => grow(on ? 1.03 : 1)() }; // for the headset, which has no mouse
        box.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger, () => this.onOpen(entry)));
        box.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPointerOverTrigger, grow(1.03)));
        box.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPointerOutTrigger, grow(1)));
    }

    /* ---------- awards ---------- */

    caseSpots(a) {
        const n = Math.max(1, a.columns);
        return Array.from({ length: n }, (_, i) => { const p = Vector3.TransformCoordinates(new Vector3((i - (n - 1) / 2) * 1.5, 0, 0), RY(a.turn, a.x, a.z)); return { x: p.x, z: p.z, turn: a.turn }; });
    }

    awards(a, b) {
        const m = RY(a.turn, a.x, a.z);
        const width = a.columns * 1.5 + 0.5;
        const back = "#2b2e39";
        // The case reaches below the lower shelf, so its name plates stay clear of the bottom edge.
        const [bottom, top] = [0.2, 3.9];
        const [tall, middle] = [top - bottom, (top + bottom) / 2];
        b.dark.box(width, tall, 0.12, 0, middle, -0.16, m);
        for (const y of [bottom, top]) b.black.box(width + 0.16, 0.1, 0.8, 0, y, -0.45, m);
        for (const s of [-1, 1]) b.black.box(0.08, tall, 0.8, s * (width / 2 + 0.04), middle, -0.45, m);
        this.text("sign.awards", "Awards", { w: 3, h: 0.5, px: 180, color: "#e9c27a", sign: true, lines: 1, size: 0.85 }, { y: 3.6, z: -0.24 }, m);
        const shelves = [1.98, 0.62];
        for (const y of shelves) {
            b.wood.box(width, 0.05, 0.62, 0, y, -0.52, m);
            b.lamp.box(width - 0.1, 0.02, 0.03, 0, y + 1.33, -0.26, m);
        }
        // Newest first: the upper shelf from the left, then the lower one.
        a.list.forEach((award, i) => {
            const x = ((i % a.columns) - (a.columns - 1) / 2) * 1.5;
            const y = shelves[Math.floor(i / a.columns)] + 0.03;
            const parts = [];
            const medal = [1, 2, 3].includes(award.place) ? `place${award.place - 1}` : "brass";
            if (award.place || award.kind === "hackathon") {
                const metal = b[medal];
                b.black.box(0.42, 0.12, 0.42, x, y + 0.06, -0.55, m);
                metal.lathe([[0, 0.12], [0.17, 0.12], [0.17, 0.16], [0.05, 0.2], [0.04, 0.32], [0.13, 0.4], [0.19, 0.54], [0.2, 0.68], [0.175, 0.68], [0.12, 0.48], [0, 0.44]], x, y, -0.55, 1.2, m);
                for (const s of [-1, 1]) {
                    metal.box(0.13, 0.03, 0.04, x + s * 0.29, y + 0.76, -0.55, m);
                    metal.box(0.03, 0.2, 0.04, x + s * 0.35, y + 0.66, -0.55, m);
                    metal.box(0.13, 0.03, 0.04, x + s * 0.27, y + 0.56, -0.55, m);
                }
            } else {
                b.wood.box(1.22, 0.94, 0.05, x, y + 0.5, -0.4, m);
                parts.push(this.picture(`award.${i}`, certificateCanvas(award), 1.12, 0.84, { x, y: y + 0.5, z: -0.435 }, m));
            }
            const place = award.place ? ["1st place", "2nd place", "3rd place"][award.place - 1] : null;
            this.text(`awardlabel.${i}`, award.title, { w: 1.36, h: 0.3, px: 260, background: back, color: "#f3e3c0", size: 0.4, sub: [place, award.year].filter(Boolean).join(", ") }, { x, y: y - 0.17, z: -0.84 }, m);
            const entry = award.entry === null ? null : this.plan.rooms.flatMap((r) => r.slots).find((s) => s.entry.id === award.entry)?.entry;
            if (entry) {
                const box = CreateBox(`hit.award.${i}`, { width: 1.3, height: 1.2, depth: 0.6 }, this.scene);
                box.position = Vector3.TransformCoordinates(new Vector3(x, y + 0.45, -0.5), m);
                box.rotation.y = a.turn;
                box.parent = this.root;
                box.visibility = 0;
                box.layerMask = MAIN;
                this.clickable(box, parts, entry);
            }
        });
        this.floorShadow(b, m, width + 1.4, 2.2, -0.4);
    }

    instructions(sign, b) {
        const m = RY(sign.turn, sign.x, sign.z);
        this.picture("help", helpCanvas(this.isMobile), 3, 2.5, { y: 2.4, z: -0.18 }, m);
        this.wallShadow(b, m, 4.1, 3.6, 2.3);
        b.black.box(3.12, 2.62, 0.06, 0, 2.4, -0.14, m);
    }

    /* ---------- ground and minimap ---------- */

    ground() {
        const { rooms } = this.plan;
        const [x0, x1] = [Math.min(...rooms.map((r) => r.x0)), Math.max(...rooms.map((r) => r.x1))];
        const [z0, z1] = [Math.min(...rooms.map((r) => r.z0)), Math.max(...rooms.map((r) => r.z1))];
        this.mapGround(x1 - x0 + 200, z1 - z0 + 200, (x0 + x1) / 2, -0.7, (z0 + z1) / 2, "#2b2b31");
    }

    mapShape(room, theme) {
        const shape = (...a) => this.mapGround(...a);
        const [w, d, x, z] = [room.x1 - room.x0, room.z1 - room.z0, (room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2];
        shape(w, d, x, -0.6, z, "#101014");
        shape(w - 0.5, d - 0.5, x, -0.5, z, theme.map);
        for (const door of room.doors) {
            const [dx, dz] = { N: [x, room.z1], S: [x, room.z0], E: [room.x1, z], W: [room.x0, z] }[door];
            const flat = door === "N" || door === "S";
            shape(flat ? PORTAL.width : 0.8, flat ? 0.8 : PORTAL.width, dx, -0.4, dz, "#c79a4b");
        }
        for (const s of room.slots) shape(0.7, 0.7, s.x - Math.sin(s.turn) * 0.5, -0.4, s.z - Math.cos(s.turn) * 0.5, "#ffffff");
    }

    // A flat patch only the minimap sees.
    mapGround(w, d, x, y, z, hex) {
        const g = CreateGround("map", { width: w, height: d }, this.scene);
        const mat = new StandardMaterial("map", this.scene);
        mat.disableLighting = true;
        mat.emissiveColor = Color3.FromHexString(hex);
        g.material = mat;
        g.position.set(x, y, z);
        g.parent = this.root;
        g.layerMask = MAP;
        g.isPickable = false;
    }

    /* ---------- pictures ---------- */

    // Resolves when the pictures around the entrance are in; the others follow, nearest first.
    load(onProgress) {
        const { x, z } = this.plan.spawn;
        const where = new Map(this.plan.rooms.flatMap((r) => r.slots.map((s) => [s.entry.id, Math.hypot(s.x - x, s.z - z)])));
        this.queue.sort((a, b) => b.first - a.first || where.get(a.entry.id) - where.get(b.entry.id));
        const waiting = this.queue.filter((q) => q.first).length;
        let loaded = 0;
        return new Promise((done) => {
            if (!waiting) done();
            const next = () => {
                const job = this.queue.shift();
                if (!job || this.disposed) return;
                const img = new Image();
                const finish = (ok) => {
                    if (this.disposed) return;
                    if (ok) {
                        paint(job.canvas, job.style, img, job.entry);
                        job.texture.update();
                    }
                    if (job.first) {
                        loaded++;
                        onProgress((loaded / waiting) * 100);
                        if (loaded === waiting) done();
                    }
                    next();
                };
                img.crossOrigin = "anonymous";
                img.onload = () => finish(true);
                img.onerror = () => { console.warn(`VR gallery: no picture for ${job.entry.title}`); finish(false); };
                if (job.entry.image) img.src = job.entry.image;
                else finish(false);
            };
            for (let i = 0; i < LOADS_AT_ONCE; i++) next();
        });
    }

    dispose() { this.disposed = true; }
}
