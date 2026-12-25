// The board of the headset, where a web page cannot be shown: one drawn card that stands in front of the visitor. It shows an entry, or the menu
// with the rooms, the settings and the controls. Pointing lights up a button with a mesh of its own, so the card is only drawn when it changes.
import { Color3, CreatePlane, DynamicTexture, Matrix, StandardMaterial, Texture, Vector3 } from "./babylon";
import { CHOICES } from "./headsetComfort";
import { SIGN_FONT, blank, wrap, write } from "./galleryPainter";

export const SIZE = { w: 1.6, h: 1 }; // metres
const PX = 1000; // a metre
const [W, H] = [SIZE.w * PX, SIZE.h * PX];
const PAD = 60;
const FOOT = 960; // where every card ends, so the buttons stay put while one leafs through
const INK = { card: "#17181d", raised: "#2a2c35", line: "#3a3c47", text: "#f4efe4", soft: "#b4ae9f", gold: "#e9c27a", dark: "#17181d" };
const APPEAR = 0.18; // seconds
const TABS = [["rooms", "Rooms"], ["settings", "Settings"], ["controls", "Controls"]];
const CONTROLS = [["Left stick", "Walk"], ["Right stick, sideways", "Turn"], ["Right stick, forward", "Aim, let go to jump there"], ["Trigger", "Open what you point at"], ["A or X", "Menu"], ["Bare hands", "Pinch: open, go to a floor spot, or the menu"]];

const rounded = (ctx, { x, y, w, h }, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
};
const fill = (ctx, box, r, colour) => { rounded(ctx, box, r); ctx.fillStyle = colour; ctx.fill(); };

export class HeadsetPanel {
    // `actions`: rooms, here(), visit(key), leave(), links(entry), around(entry)
    constructor(scene, layerMask, comfort, actions) {
        this.comfort = comfort;
        this.actions = actions;
        [this.canvas, this.ctx] = blank(W, H);
        const board = (name, canvas, size) => {
            const texture = new DynamicTexture(name, canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
            texture.anisotropicFilteringLevel = 4;
            texture.hasAlpha = true;
            const m = new StandardMaterial(name, scene);
            m.disableLighting = true;
            m.emissiveColor = Color3.White();
            m.diffuseTexture = texture;
            m.useAlphaFromDiffuseTexture = true;
            m.backFaceCulling = false;
            const mesh = CreatePlane(name, size, scene);
            Object.assign(mesh, { material: m, layerMask, isPickable: false, alphaIndex: 500 });
            return { mesh, texture };
        };
        ({ mesh: this.mesh, texture: this.texture } = board("panel", this.canvas, { width: SIZE.w, height: SIZE.h }));
        const [glow, ctx] = blank(256, 64);
        fill(ctx, { x: 0, y: 0, w: 256, h: 64 }, 14, "rgba(255, 236, 200, 0.3)");
        const lit = board("panel.lit", glow, { size: 1 });
        lit.texture.update();
        this.lit = lit.mesh;
        this.lit.parent = this.mesh;
        this.lit.alphaIndex = 501;
        this.buttons = [];
        this.inward = new Matrix(); // from the room to the board; it stands still
        [this.from, this.along] = [new Vector3(), new Vector3()];
        this.close();
    }

    get open() { return this.mesh.isEnabled(); }

    close() {
        this.entry = null;
        this.picture = null;
        this.tab = null;
        this.heat(null);
        this.mesh.setEnabled(false);
    }

    // At eye height in the way one faces.
    place(x, y, z, turn, scale = 1) {
        this.scale = scale;
        this.mesh.scaling.setAll(scale);
        this.mesh.position.set(x, y, z);
        this.mesh.rotation.y = turn;
        this.mesh.setEnabled(true);
        this.mesh.computeWorldMatrix(true);
        this.mesh.getWorldMatrix().invertToRef(this.inward);
        this.age = 0;
        this.tick(0);
    }

    // Grows into place.
    tick(dt) {
        if (!this.open || this.age >= APPEAR) return;
        this.age += dt;
        const t = Math.min(1, this.age / APPEAR);
        const soft = 1 - (1 - t) ** 3;
        this.mesh.scaling.setAll(this.scale * (0.9 + 0.1 * soft));
        this.mesh.visibility = soft;
    }

    /* ---------- what it shows ---------- */

    showEntry(entry) {
        this.tab = null;
        this.entry = entry;
        this.picture = null;
        this.draw();
        if (!entry.image) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => { if (this.entry === entry) { this.picture = img; this.draw(); } };
        img.src = entry.image;
    }

    showMenu(tab = "rooms", welcome = false) {
        this.entry = null;
        this.tab = tab;
        this.welcome = welcome;
        this.draw();
    }

    draw() {
        const { ctx } = this;
        this.heat(null);
        this.buttons = [];
        ctx.clearRect(0, 0, W, H);
        if (this.entry) this.drawEntry(this.entry); else this.drawMenu();
        this.texture.update();
    }

    card(h) {
        const box = { x: 0, y: FOOT - h, w: W, h };
        fill(this.ctx, box, 44, INK.card);
        rounded(this.ctx, { x: 2, y: box.y + 2, w: W - 4, h: h - 4 }, 42);
        this.ctx.strokeStyle = INK.line;
        this.ctx.lineWidth = 3;
        this.ctx.stroke();
        this.box = box;
        this.button({ x: W - PAD - 72, y: box.y + 36, w: 72, h: 72 }, "×", () => this.close(), { size: 52, up: 6 });
        return box;
    }

    button(at, words, press, { on = false, quiet = false, align = "center", size = 34, up = 0, chip = null } = {}) {
        const { ctx } = this;
        const { x, y, w, h } = at;
        if (!quiet || on) fill(ctx, at, 18, on ? INK.gold : INK.raised);
        if (chip) fill(ctx, { x: x + 22, y: y + h / 2 - 17, w: 34, h: 34 }, 9, chip);
        const inset = chip ? 78 : 26;
        write(ctx, words, align === "left" ? x + inset : x + w / 2, y + (h - size) / 2 - 1 - up, align === "left" ? w - inset - 20 : w - 16, size, { align, weight: 600, color: on ? INK.dark : INK.text });
        this.buttons.push({ x, y, w, h, words, press });
    }

    drawEntry(entry) {
        const { ctx, picture: img } = this;
        const text = { x: 660, w: W - 660 - PAD };
        const words = { align: "left", color: INK.text };
        const measure = (font, value, width, lines) => { ctx.font = font; return wrap(ctx, value, width, lines).length; };
        // As tall as its text needs, so a short one does not leave half a card empty
        const about = entry.description || "";
        const titles = measure("700 66px sans-serif", entry.title, text.w - 110, 2);
        const lines = Math.min(11, measure("400 39px sans-serif", about, text.w, 11));
        const h = Math.max(700, Math.min(FOOT - 10, PAD + titles * 76 + 60 + 62 + lines * 53 + 40 + 84 + PAD));
        const { y: top } = this.card(h);
        const foot = top + h - PAD - 84;

        const frame = { x: PAD, y: top + PAD, w: 540, h: foot - top - PAD - 34 };
        fill(ctx, frame, 26, "#0c0d10");
        if (img) {
            const f = Math.min(frame.w / img.width, frame.h / img.height);
            const [w, tall] = [img.width * f, img.height * f];
            ctx.save();
            rounded(ctx, frame, 26);
            ctx.clip();
            ctx.drawImage(img, frame.x + (frame.w - w) / 2, frame.y + (frame.h - tall) / 2, w, tall);
            ctx.restore();
        }

        let y = write(ctx, entry.title, text.x, top + PAD - 8, text.w - 110, 66, { ...words, lines: 2, weight: 700, leading: 1.15 }) + 6;
        const prize = entry.win && `${entry.win.hackathon || entry.win.category} winner`;
        y = write(ctx, [entry.date, prize].filter(Boolean).join("   ·   ") || " ", text.x, y, text.w, 34, { ...words, color: INK.gold, weight: 600 }) + 10;
        y = write(ctx, (entry.categories || []).join("   ·   ") || " ", text.x, y, text.w, 31, { ...words, color: INK.soft }) + 24;
        write(ctx, about, text.x, y, text.w, 39, { ...words, lines: Math.min(lines, Math.floor((foot - 20 - y) / 53)), leading: 1.36 });

        const { list, at } = this.actions.around(entry);
        if (list.length > 1) {
            const go = (by) => () => this.showEntry(list[(at + by + list.length) % list.length]);
            this.button({ x: PAD, y: foot, w: 110, h: 84 }, "‹", go(-1), { size: 60, up: 8 });
            write(ctx, `${at + 1} of ${list.length}`, PAD + 270, foot + 24, 280, 34, { color: INK.soft });
            this.button({ x: PAD + 430, y: foot, w: 110, h: 84 }, "›", go(1), { size: 60, up: 8 });
        }
        if ((entry.projectLink || []).length || entry.more) this.button({ x: text.x, y: foot, w: 560, h: 84 }, "Open links outside VR", () => this.actions.links(entry), { on: true });
        this.button({ x: W - PAD - 240, y: foot, w: 240, h: 84 }, "Menu", () => this.showMenu());
    }

    drawMenu() {
        const { ctx } = this;
        const { y: top } = this.card(900);
        if (this.welcome) write(ctx, "Welcome", PAD, top + 34, 700, 84, { align: "left", font: SIGN_FONT, color: INK.gold });
        else TABS.forEach(([key, name], i) => this.button({ x: PAD + i * 280, y: top + 36, w: 260, h: 78 }, name, () => this.showMenu(key), { on: this.tab === key, quiet: true, size: 38 }));
        const body = top + 170;
        ({ rooms: () => this.drawRooms(body), settings: () => this.drawSettings(body), controls: () => this.drawControls(body) })[this.tab]();
        const foot = top + 900 - PAD - 84;
        if (this.welcome) {
            this.button({ x: PAD, y: foot, w: 420, h: 84 }, "Start", () => this.close(), { on: true });
            this.button({ x: PAD + 450, y: foot, w: 420, h: 84 }, "Pick a room", () => this.showMenu("rooms"));
        } else this.button({ x: PAD, y: foot, w: 300, h: 84 }, "Leave VR", () => this.actions.leave());
    }

    drawRooms(y) {
        const here = this.actions.here();
        const wide = (W - 2 * PAD - 40) / 2;
        this.actions.rooms.forEach(({ key, name, colour }, i) => {
            const at = { x: PAD + (i % 2) * (wide + 40), y: y + Math.floor(i / 2) * 124, w: wide, h: 100 };
            this.button(at, name, () => this.actions.visit(key), { align: "left", size: 40, chip: colour });
            if (key === here) write(this.ctx, "You are here", at.x + wide - 26, at.y + 35, 260, 28, { align: "right", color: INK.gold, weight: 600 });
        });
    }

    drawSettings(y) {
        CHOICES.forEach(({ key, name, about, off, on }, i) => {
            const row = y + 10 + i * 165;
            write(this.ctx, name, PAD, row, 700, 44, { align: "left", weight: 700, color: INK.text });
            write(this.ctx, about, PAD, row + 58, 720, 32, { align: "left", color: INK.soft, lines: 2 });
            [[off, false], [on, true]].forEach(([words, value], n) => this.button({ x: 850 + n * 350, y: row + 4, w: 330, h: 90 }, words, () => { this.comfort.set(key, value); this.draw(); }, { on: this.comfort[key] === value }));
        });
    }

    drawControls(y) {
        CONTROLS.forEach(([key, what], i) => {
            const row = y + i * 92;
            fill(this.ctx, { x: PAD, y: row, w: 500, h: 74 }, 16, INK.raised);
            write(this.ctx, key, PAD + 250, row + 19, 470, 35, { weight: 600, color: INK.gold });
            write(this.ctx, what, PAD + 545, row + 17, W - 2 * PAD - 545, 38, { align: "left", color: INK.text });
        });
    }

    /* ---------- pointing ---------- */

    // Where a ray meets the card: how far, and the button there. Null when it passes by.
    hit(from, dir) {
        if (!this.open) return null;
        const { from: o, along: d } = this;
        Vector3.TransformCoordinatesToRef(from, this.inward, o);
        Vector3.TransformNormalToRef(dir, this.inward, d);
        if (Math.abs(d.z) < 1e-6) return null;
        const far = -o.z / d.z;
        const px = (o.x + d.x * far + SIZE.w / 2) * PX;
        const py = (SIZE.h / 2 - o.y - d.y * far) * PX;
        if (far <= 0 || px < 0 || px > W || py < this.box.y || py > this.box.y + this.box.h) return null;
        return { far, button: this.buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null };
    }

    heat(button) {
        if (this.hot === button) return;
        this.hot = button;
        this.lit.setEnabled(Boolean(button));
        if (!button) return;
        this.lit.position.set((button.x + button.w / 2) / PX - SIZE.w / 2, SIZE.h / 2 - (button.y + button.h / 2) / PX, -0.004);
        this.lit.scaling.set(button.w / PX, button.h / PX, 1);
    }
}
