// What a headset shows instead of web page elements, in the same style: see-through dark cards and round buttons (VrHud.css). HeadsetPanel stands in
// front of the visitor with an entry or the menu; HeadsetTag names what one points at. Pointing lights up a button with a mesh of its own, so the
// large card is only drawn again when it changes.
import { Color3, CreatePlane, DynamicTexture, Matrix, StandardMaterial, Texture, Vector3 } from "./babylon";
import { linksOf } from "../links";
import { CHOICES } from "./headsetComfort";
import { SIGN_FONT, TEXT_FONT, blank, picture, wrap, write } from "./galleryPainter";

export const SIZE = { w: 1.6, h: 1.2 }; // metres
const PX = 1000; // a metre
const [W, H] = [SIZE.w * PX, SIZE.h * PX];
const INK = { button: "rgba(18, 18, 24, 0.84)", card: "rgba(18, 18, 24, 0.88)", line: "rgba(255, 255, 255, 0.18)", faint: "rgba(255, 255, 255, 0.1)", on: "rgba(255, 255, 255, 0.92)", text: "#ffffff", soft: "rgba(255, 255, 255, 0.68)", dark: "#121218", here: "#00d6ff" };
const PILL = { h: 88, size: 34, side: 40, gap: 18 };
const FOOT = 1110; // where the buttons under an entry stand, whatever its height, so they stay put while one leafs through
const MENU = { x: 140, w: 1320, y: 230 };
const APPEAR = 0.18; // seconds
const TABS = [["rooms", "Rooms"], ["settings", "Settings"], ["controls", "Controls"]];
const CONTROLS = [["Left stick", "Walk"], ["Right stick, sideways", "Turn"], ["Right stick, forward", "Aim, let go to jump there"], ["Trigger", "Open what you point at"], ["A or X", "Menu"], ["Bare hands", "Pinch: open, go to a floor spot, or the menu"]];
// Drawn on a 24 by 24 field
const SHEET = { line: "M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h6" };
const OUT = { line: "M12 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5" };
const CAT = { solid: "M12 1.3a11 11 0 0 0-3.5 21.4c.6.1.8-.2.8-.5v-2c-3.1.7-3.7-1.3-3.7-1.3-.5-1.3-1.2-1.6-1.2-1.6-1-.7.1-.7.1-.7 1.1.1 1.7 1.1 1.7 1.1 1 1.7 2.6 1.2 3.2.9.1-.7.4-1.2.7-1.5-2.4-.3-5-1.2-5-5.4 0-1.2.4-2.2 1.1-3-.1-.3-.5-1.4.1-2.9 0 0 .9-.3 3 1.1a10.5 10.5 0 0 1 5.5 0c2.1-1.4 3-1.1 3-1.1.6 1.5.2 2.6.1 2.9.7.8 1.1 1.8 1.1 3 0 4.2-2.6 5.1-5 5.4.4.3.8 1 .8 2v3c0 .3.2.7.8.5A11 11 0 0 0 12 1.3z" };
const ICONS = { "View PDF": SHEET, "Read More": SHEET, GitHub: CAT };

const outline = (ctx, { x, y, w, h }, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); else ctx.rect(x, y, w, h);
};
const fill = (ctx, box, r, colour) => { outline(ctx, box, r); ctx.fillStyle = colour; ctx.fill(); };
const glass = (ctx, box, r, colour) => {
    fill(ctx, box, r, colour);
    ctx.strokeStyle = INK.line;
    ctx.lineWidth = 2.5;
    ctx.stroke();
};
const widthOf = (ctx, words, size, weight = 600) => { ctx.font = `${weight} ${size}px ${TEXT_FONT}`; return ctx.measureText(words).width; };

function icon(ctx, { line, solid }, x, y, size, colour) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = ctx.fillStyle = colour;
    if (solid) ctx.fill(new Path2D(solid)); else ctx.stroke(new Path2D(line));
    ctx.restore();
}

// A plane that shows a canvas, clear where nothing is drawn.
function board(name, canvas, w, h, scene, layerMask, alphaIndex) {
    const texture = new DynamicTexture(name, canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    texture.anisotropicFilteringLevel = 4;
    texture.hasAlpha = true;
    const m = new StandardMaterial(name, scene);
    m.disableLighting = true;
    m.emissiveColor = Color3.White();
    m.diffuseTexture = texture;
    m.useAlphaFromDiffuseTexture = true;
    m.backFaceCulling = false;
    const mesh = CreatePlane(name, { width: w, height: h }, scene);
    Object.assign(mesh, { material: m, layerMask, isPickable: false, alphaIndex });
    return { mesh, texture };
}

export class HeadsetPanel {
    // `actions`: rooms, here(), visit(key), leave(), openLink(url, entry), around(entry)
    constructor(scene, layerMask, comfort, actions) {
        this.comfort = comfort;
        this.actions = actions;
        [this.canvas, this.ctx] = blank(W, H);
        ({ mesh: this.mesh, texture: this.texture } = board("panel", this.canvas, SIZE.w, SIZE.h, scene, layerMask, 500));
        [this.litCanvas, this.litCtx] = blank(512, 128);
        ({ mesh: this.lit, texture: this.litTexture } = board("panel.lit", this.litCanvas, 1, 1, scene, layerMask, 501));
        this.lit.parent = this.mesh;
        this.buttons = [];
        this.area = { x: 0, y: 0, w: 0, h: 0 }; // what counts as the board when pointing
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
        this.heat(null);
        this.buttons = [];
        this.ctx.clearRect(0, 0, W, H);
        if (this.entry) this.drawEntry(this.entry); else this.drawMenu();
        this.texture.update();
    }

    /* ---------- pieces ---------- */

    touch(box, words, press, r = 999) { this.buttons.push({ ...box, r, words, press }); }

    pillWidth(words, mark) { return Math.max(PILL.h, widthOf(this.ctx, words, PILL.size) + 2 * PILL.side + (mark ? 56 : 0)); }

    // A round button; without `press` it only says something. Gives the x behind it.
    pill(x, y, words, press, { on = false, mark = null } = {}) {
        const { ctx } = this;
        const box = { x, y, w: this.pillWidth(words, mark), h: PILL.h };
        glass(ctx, box, 999, on ? INK.on : INK.button);
        const colour = on ? INK.dark : press ? INK.text : INK.soft;
        if (mark) icon(ctx, mark, x + PILL.side - 4, y + 25, 38, colour);
        const size = words.length === 1 ? 56 : PILL.size; // the signs × ‹ › are small letters
        write(ctx, words, x + box.w / 2 + (mark ? 26 : 0), y + (PILL.h - size) / 2 - (size > PILL.size ? 8 : 2), box.w, size, { weight: 600, color: colour });
        if (press) this.touch(box, words, press);
        return x + box.w + PILL.gap;
    }

    /* ---------- an entry ---------- */

    drawEntry(entry) {
        const { ctx } = this;
        const card = { x: 40, w: 1520 };
        const text = { x: card.x + 44 + 472 + 48 };
        text.w = card.x + card.w - 48 - text.x;
        const left = { align: "left", color: INK.text };

        // Link buttons in as many rows as they need
        const rows = [[]];
        let used = 0;
        for (const link of linksOf(entry)) {
            const w = this.pillWidth(link.name, true) + PILL.gap;
            if (used + w - PILL.gap > text.w && used) { rows.push([]); used = 0; }
            rows[rows.length - 1].push(link);
            used += w;
        }
        const linkRows = rows[0].length ? rows.length : 0;

        // As tall as its text, as far as there is room
        const about = entry.description || "";
        const tags = entry.categories || [];
        ctx.font = `700 60px ${TEXT_FONT}`;
        const titles = wrap(ctx, entry.title, text.w - 110, 2).length;
        const fixed = 44 + titles * 69 + 62 + (tags.length ? 76 : 0) + linkRows * (PILL.h + PILL.gap) + 40;
        const most = FOOT - 20 - PILL.h / 2 - 20 - 20;
        ctx.font = `400 37px ${TEXT_FONT}`;
        const lines = Math.min(wrap(ctx, about, text.w, 40).length, Math.max(0, Math.floor((most - fixed - 24) / 52)));
        const h = Math.max(620, fixed + lines * 52 + 24);
        Object.assign(card, { h, y: FOOT - PILL.h / 2 - 20 - h });
        glass(ctx, card, 44, INK.card);
        this.area = { x: card.x, y: card.y, w: card.w, h: FOOT + PILL.h / 2 - card.y };

        const frame = { x: card.x + 44, y: card.y + 44, w: 472, h: h - 88 };
        ctx.save();
        outline(ctx, frame, 28);
        ctx.clip();
        picture(ctx, this.picture, frame.x, frame.y, frame.w, frame.h, entry.id);
        ctx.restore();

        let y = write(ctx, entry.title, text.x, card.y + 44, text.w - 110, 60, { ...left, lines: 2, weight: 700, leading: 1.15 }) + 8;
        const prize = entry.win && `${entry.win.hackathon || entry.win.category} winner`;
        write(ctx, [entry.date, prize].filter(Boolean).join("  ·  "), text.x, y, text.w, 32, { ...left, color: INK.soft });
        y += 54;
        if (tags.length) { this.drawTags(tags, text.x, y, text.w); y += 76; }
        write(ctx, about, text.x, y, text.w, 37, { ...left, lines, leading: 52 / 37 });

        y = card.y + h - 40 - linkRows * (PILL.h + PILL.gap) + PILL.gap;
        for (const row of rows) {
            let x = text.x;
            for (const { name, url } of row) x = this.pill(x, y, name, () => this.actions.openLink(url, entry), { mark: ICONS[name] || OUT });
            y += PILL.h + PILL.gap;
        }
        this.pill(card.x + card.w - PILL.h - 28, card.y + 28, "×", () => this.close());

        const { list, at } = this.actions.around(entry);
        const many = list.length > 1;
        const count = `${at + 1} of ${list.length}`;
        const parts = [...(many ? [["‹", -1], [count, 0], ["›", 1]] : []), ["Menu", null]];
        // The number keeps one width, so the arrows do not move
        const wide = (words, by) => (by === 0 ? 210 : this.pillWidth(words)) + PILL.gap;
        let x = (W - parts.reduce((sum, [words, by]) => sum + wide(words, by), -PILL.gap)) / 2;
        for (const [words, by] of parts) {
            const top = FOOT - PILL.h / 2;
            if (by === 0) {
                glass(ctx, { x, y: top, w: 210, h: PILL.h }, 999, INK.button);
                write(ctx, words, x + 105, top + 25, 200, PILL.size, { weight: 600, color: INK.soft });
            } else this.pill(x, top, words, by === null ? () => this.showMenu() : () => this.showEntry(list[(at + by + list.length) % list.length]));
            x += wide(words, by);
        }
    }

    drawTags(tags, x, y, w) {
        const { ctx } = this;
        const end = x + w;
        for (const tag of tags) {
            const words = tag.toUpperCase();
            const wide = widthOf(ctx, words, 24, 700) + 44;
            if (x + wide > end) return; // one row; the rest is on the page
            outline(ctx, { x, y, w: wide, h: 50 }, 999);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
            ctx.lineWidth = 2.5;
            ctx.stroke();
            write(ctx, words, x + wide / 2, y + 12, wide, 24, { weight: 700, color: INK.text });
            x += wide + 14;
        }
    }

    /* ---------- the menu ---------- */

    drawMenu() {
        const { ctx } = this;
        const { x: left, w, y: top } = MENU;
        let x = left;
        if (this.welcome) write(ctx, "Welcome", left + 6, top - 8, 800, 92, { align: "left", font: SIGN_FONT, color: INK.text });
        else for (const [key, name] of TABS) x = this.pill(x, top, name, () => this.showMenu(key), { on: this.tab === key });
        const shut = left + w - PILL.h;
        this.pill(shut, top, "×", () => this.close());
        if (!this.welcome) this.pill(shut - PILL.gap - this.pillWidth("Leave VR"), top, "Leave VR", () => this.actions.leave());

        const y = top + PILL.h + 20;
        const h = { rooms: () => this.drawRooms(y), settings: () => this.drawSettings(y), controls: () => this.drawControls(y) }[this.tab]();
        let end = y + h;
        if (this.welcome) {
            x = this.pill(left, end + 20, "Start", () => this.close(), { on: true });
            this.pill(x, end + 20, "Pick a room", () => this.showMenu("rooms"));
            end += 20 + PILL.h;
        }
        this.area = { x: left, y: top, w, h: end - top };
    }

    drawRooms(y) {
        const { ctx } = this;
        const { rooms } = this.actions;
        const here = this.actions.here();
        const box = { x: MENU.x, y, w: MENU.w, h: Math.ceil(rooms.length / 2) * 116 + 32 };
        glass(ctx, box, 44, INK.card);
        const wide = (box.w - 38) / 2;
        rooms.forEach(({ key, name }, i) => {
            const at = { x: box.x + 16 + (i % 2) * (wide + 6), y: y + 16 + Math.floor(i / 2) * 116, w: wide, h: 110 };
            write(ctx, name, at.x + 38, at.y + 33, wide - 60, 41, { align: "left", weight: 500, color: INK.text });
            if (key === here) write(ctx, "Here", at.x + wide - 36, at.y + 39, 200, 30, { align: "right", weight: 600, color: INK.here });
            this.touch(at, name, () => this.actions.visit(key), 28);
        });
        return box.h;
    }

    // Rows with a fine line between them.
    rows(y, count, tall) {
        const box = { x: MENU.x, y, w: MENU.w, h: count * tall + 24 };
        glass(this.ctx, box, 44, INK.card);
        this.ctx.fillStyle = INK.faint;
        for (let i = 1; i < count; i++) this.ctx.fillRect(box.x + 48, y + 12 + i * tall, box.w - 96, 2);
        return box.h;
    }

    drawSettings(y) {
        const { ctx } = this;
        const h = this.rows(y, CHOICES.length, 150);
        CHOICES.forEach(({ key, name, about, off, on }, i) => {
            const row = y + 12 + i * 150;
            write(ctx, name, MENU.x + 48, row + 28, 600, 41, { align: "left", weight: 700, color: INK.text });
            write(ctx, about, MENU.x + 48, row + 84, 640, 31, { align: "left", color: INK.soft });
            const sizes = [off, on].map((words) => widthOf(ctx, words, 33) + 72);
            const track = { x: MENU.x + MENU.w - 48 - sizes[0] - sizes[1] - 16, y: row + 29, w: sizes[0] + sizes[1] + 16, h: 92 };
            fill(ctx, track, 999, INK.faint);
            let x = track.x + 8;
            [[off, false], [on, true]].forEach(([words, value], n) => {
                const at = { x, y: track.y + 8, w: sizes[n], h: 76 };
                const chosen = this.comfort[key] === value;
                if (chosen) fill(ctx, at, 999, INK.on);
                write(ctx, words, at.x + at.w / 2, at.y + 19, at.w, 33, { weight: 600, color: chosen ? INK.dark : INK.text });
                this.touch(at, words, () => { this.comfort.set(key, value); this.draw(); });
                x += sizes[n];
            });
        });
        return h;
    }

    drawControls(y) {
        const h = this.rows(y, CONTROLS.length, 92);
        CONTROLS.forEach(([key, what], i) => {
            const row = y + 12 + i * 92 + 25;
            write(this.ctx, key, MENU.x + 48, row, 460, 36, { align: "left", weight: 700, color: INK.text });
            write(this.ctx, what, MENU.x + 500, row, MENU.w - 548, 36, { align: "left", color: INK.soft });
        });
        return h;
    }

    /* ---------- pointing ---------- */

    // Where a ray meets the board: how far, and the button there. Null when it passes by.
    hit(from, dir) {
        if (!this.open) return null;
        const { from: o, along: d, area } = this;
        Vector3.TransformCoordinatesToRef(from, this.inward, o);
        Vector3.TransformNormalToRef(dir, this.inward, d);
        if (Math.abs(d.z) < 1e-6) return null;
        const far = -o.z / d.z;
        const px = (o.x + d.x * far + SIZE.w / 2) * PX;
        const py = (SIZE.h / 2 - o.y - d.y * far) * PX;
        const inside = (b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
        if (far <= 0 || !inside(area)) return null;
        return { far, button: this.buttons.find(inside) || null };
    }

    heat(button) {
        if (this.hot === button) return;
        this.hot = button;
        this.lit.setEnabled(Boolean(button));
        if (!button) return;
        const { x, y, w, h, r } = button;
        const { litCtx: ctx } = this;
        ctx.clearRect(0, 0, 512, 128);
        ctx.save();
        ctx.scale(512 / w, 128 / h);
        fill(ctx, { x: 0, y: 0, w, h }, r, "rgba(255, 255, 255, 0.18)");
        ctx.restore();
        this.litTexture.update();
        this.lit.position.set((x + w / 2) / PX - SIZE.w / 2, SIZE.h / 2 - (y + h / 2) / PX, -0.004);
        this.lit.scaling.set(w / PX, h / PX, 1);
    }
}

// The name of the piece one points at, under the pointer.
export class HeadsetTag {
    constructor(scene, layerMask) {
        [this.canvas, this.ctx] = blank(1024, 128);
        ({ mesh: this.mesh, texture: this.texture } = board("tag", this.canvas, 1.024, 0.128, scene, layerMask, 450));
        this.hide();
    }

    hide() { this.mesh.setEnabled(false); }

    show(key, name, at, eyes) {
        if (this.said !== key + name) {
            this.said = key + name;
            this.draw(key, name);
        }
        const [dx, dy, dz] = [at.x - eyes.x, at.y - eyes.y, at.z - eyes.z];
        const far = Math.max(0.5, Math.hypot(dx, dy, dz));
        // A little nearer than the piece, and as large from anywhere
        const near = Math.max(0.4, far - 0.12) / far;
        const scale = (far * near) / 1.6;
        this.mesh.position.set(eyes.x + dx * near, eyes.y + dy * near - 0.13 * scale, eyes.z + dz * near);
        this.mesh.scaling.setAll(scale);
        this.mesh.rotation.y = Math.atan2(dx, dz);
        this.mesh.setEnabled(true);
    }

    draw(key, name) {
        const { ctx } = this;
        ctx.clearRect(0, 0, 1024, 128);
        const cap = widthOf(ctx, key, 27, 700) + 34;
        ctx.font = `600 34px ${TEXT_FONT}`;
        const [words] = wrap(ctx, name, 1024 - cap - 120, 1);
        const w = cap + ctx.measureText(words).width + 90;
        const x = (1024 - w) / 2;
        glass(ctx, { x, y: 18, w, h: 92 }, 999, "rgba(18, 18, 24, 0.8)");
        fill(ctx, { x: x + 28, y: 39, w: cap, h: 50 }, 12, "#fff");
        write(ctx, key, x + 28 + cap / 2, 50, cap, 27, { weight: 700, color: INK.dark });
        write(ctx, words, x + 28 + cap + 22, 45, 900, 34, { align: "left", weight: 600, color: "#fff" });
        this.texture.update();
    }
}
