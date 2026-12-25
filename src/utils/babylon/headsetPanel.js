// The entry window for inside a headset, where a web page cannot be shown: one drawn board that stands in front of the visitor.
import { Color3, CreatePlane, DynamicTexture, Matrix, StandardMaterial, Texture, Vector3 } from "./babylon";
import { CHOICES } from "./headsetComfort";
import { SIGN_FONT, blank, write } from "./galleryPainter";

export const SIZE = { w: 1.6, h: 1 }; // metres
const PX = 1000; // a metre
const [W, H] = [SIZE.w * PX, SIZE.h * PX];
const PICTURE = { x: 50, y: 50, w: 560, h: 790 };
const TEXT = { x: 670, w: 870 };

const HELP = [["Left stick", "Walk"], ["Right stick, sideways", "Turn"], ["Right stick, forward", "Aim, let go to jump there"], ["Point and trigger", "Open what you see"], ["Button A or X", "This board again"], ["Bare hands", "Pinch: open, or go to the floor spot"]];

const rounded = (ctx, { x, y, w, h }, r, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    ctx.fill();
};

export class HeadsetPanel {
    constructor(scene, layerMask, comfort) {
        this.comfort = comfort;
        [this.canvas, this.ctx] = blank(W, H);
        this.texture = new DynamicTexture("panel", this.canvas, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
        this.texture.anisotropicFilteringLevel = 4;
        const m = new StandardMaterial("panel", scene);
        m.disableLighting = true;
        m.emissiveColor = Color3.White();
        m.diffuseTexture = this.texture;
        m.backFaceCulling = false;
        this.mesh = CreatePlane("panel", { width: SIZE.w, height: SIZE.h }, scene);
        Object.assign(this.mesh, { material: m, layerMask, isPickable: false });
        this.buttons = [];
        this.inward = new Matrix(); // from the room to the board; it stands still
        [this.from, this.along] = [new Vector3(), new Vector3()];
        this.close();
    }

    get open() { return this.mesh.isEnabled(); }

    close() {
        this.entry = null;
        this.picture = null;
        this.hot = null;
        this.mesh.setEnabled(false);
    }

    // At eye height in the way one faces.
    place(x, y, z, turn, scale = 1) {
        this.mesh.scaling.setAll(scale);
        this.mesh.position.set(x, y, z);
        this.mesh.rotation.y = turn;
        this.mesh.setEnabled(true);
        this.mesh.computeWorldMatrix(true);
        this.mesh.getWorldMatrix().invertToRef(this.inward);
    }

    showEntry(entry, onLinks) {
        this.close();
        this.entry = entry;
        const links = (entry.projectLink || []).length || entry.more;
        this.buttons = [
            { x: PICTURE.x, y: 870, w: PICTURE.w, h: 80, words: "Help and settings", press: () => this.showHelp() },
            ...(links ? [{ x: TEXT.x, y: 870, w: 560, h: 80, words: "Leave VR and open links", press: () => onLinks(entry) }] : []),
            { x: links ? 1250 : TEXT.x, y: 870, w: 290, h: 80, words: "Close", press: () => this.close() },
        ];
        this.draw();
        if (!entry.image) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => { if (this.entry === entry) { this.picture = img; this.draw(); } };
        img.src = entry.image;
    }

    // Takes the place of an entry when one is open.
    showHelp() {
        const { x, y, z } = this.mesh.position;
        const [was, turn, scale] = [this.open, this.mesh.rotation.y, this.mesh.scaling.x];
        this.close();
        if (was) this.place(x, y, z, turn, scale);
        this.buttons = [
            ...CHOICES.map(({ key, words }, i) => ({ x: 50 + i * 420, y: 870, w: 400, h: 80, words: words[+this.comfort[key]], press: () => { this.comfort.change(key); this.showHelp(); } })),
            { x: 1310, y: 870, w: 240, h: 80, words: "Close", press: () => this.close() },
        ];
        this.draw();
    }

    draw() {
        const { ctx, entry } = this;
        ctx.fillStyle = "#f6f3ec";
        ctx.fillRect(0, 0, W, H);
        if (entry) this.drawEntry(entry); else this.drawHelp();
        for (const b of this.buttons) {
            rounded(ctx, b, 16, b === this.hot ? "#a8803c" : "#26262c");
            write(ctx, b.words, b.x + b.w / 2, b.y + 23, b.w - 20, 33, { weight: 700, color: "#fff" });
        }
        this.texture.update();
    }

    drawHelp() {
        const { ctx } = this;
        write(ctx, "Welcome", W / 2, 50, 1200, 100, { weight: 600, font: SIGN_FONT });
        HELP.forEach(([key, what], i) => {
            const y = 200 + i * 106;
            rounded(ctx, { x: 110, y, w: 560, h: 82 }, 16, "#26262c");
            write(ctx, key, 390, y + 20, 530, 38, { weight: 700, color: "#fff" });
            write(ctx, what, 720, y + 18, 830, 42, { align: "left", color: "#26262c" });
        });
    }

    drawEntry(entry) {
        const { ctx, picture: img } = this;
        rounded(ctx, PICTURE, 18, "#dedad0");
        if (img) {
            const f = Math.min(PICTURE.w / img.width, PICTURE.h / img.height);
            const [w, h] = [img.width * f, img.height * f];
            ctx.drawImage(img, PICTURE.x + (PICTURE.w - w) / 2, PICTURE.y + (PICTURE.h - h) / 2, w, h);
        }
        const left = { align: "left", color: "#26262c" };
        const prize = entry.win && `${entry.win.hackathon || entry.win.category} winner`;
        let y = write(ctx, entry.title, TEXT.x, 55, TEXT.w, 64, { ...left, lines: 2, weight: 700 }) + 8;
        y = write(ctx, [entry.date, prize].filter(Boolean).join("  ·  "), TEXT.x, y, TEXT.w, 34, { ...left, color: "#6b675e" }) + 18;
        y = write(ctx, (entry.categories || []).join("  ·  "), TEXT.x, y, TEXT.w, 30, { ...left, color: "#8a5f3c", weight: 600, lines: 2 }) + 26;
        write(ctx, entry.description || "", TEXT.x, y, TEXT.w, 36, { ...left, lines: Math.floor((850 - y) / (36 * 1.3)), leading: 1.3 });
    }

    // Where a ray meets the board: how far, and the button there. Null when it passes by.
    hit(from, dir) {
        if (!this.open) return null;
        const { from: o, along: d } = this;
        Vector3.TransformCoordinatesToRef(from, this.inward, o);
        Vector3.TransformNormalToRef(dir, this.inward, d);
        if (Math.abs(d.z) < 1e-6) return null;
        const far = -o.z / d.z;
        const [x, y] = [o.x + d.x * far, o.y + d.y * far];
        if (far <= 0 || Math.abs(x) > SIZE.w / 2 || Math.abs(y) > SIZE.h / 2) return null;
        const [px, py] = [(x + SIZE.w / 2) * PX, (SIZE.h / 2 - y) * PX];
        return { far, button: this.buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null };
    }

    heat(button) {
        if (this.hot === button || !this.open) return;
        this.hot = button;
        this.draw();
    }
}
