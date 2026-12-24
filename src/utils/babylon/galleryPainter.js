// Draws the flat things of the VR gallery on canvases: pictures with their backing, posters, clippings, photos, signs and labels.
// Every display style has a fixed shape, so a room can be built before its pictures have loaded.
const SIGN_FONT = "Italiana, Georgia, serif";
const TEXT_FONT = "'Segoe UI', Ubuntu, Roboto, Arial, sans-serif";

export const STYLES = {
    frame: { w: 1.65, h: 2.7, px: 512 },
    lightbox: { w: 1.65, h: 2.7, px: 512 },
    screen: { w: 2.3, h: 2.3, px: 576 },
    cabinet: { w: 1.08, h: 1.0, px: 448 },
    clipping: { w: 1.65, h: 2.35, px: 512 },
    photo: { w: 2.5, h: 2.3, px: 576 },
    poster: { w: 1.95, h: 2.75, px: 704 },
    slab: { w: 2.3, h: 3.1, px: 640 },
};
// The one picture on the far wall.
export const HERO = 1.35;

function wrap(ctx, text, width, maxLines) {
    const lines = [];
    let line = "";
    for (const word of String(text || "").split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width <= width || !line) line = next;
        else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) return lines;
    const cut = lines.slice(0, maxLines);
    let end = cut[maxLines - 1];
    while (end && ctx.measureText(`${end}…`).width > width) end = end.slice(0, -1);
    cut[maxLines - 1] = `${end.trimEnd()}…`;
    return cut;
}

function write(ctx, text, x, y, width, size, { lines = 1, weight = 400, font = TEXT_FONT, color = "#1d1d1f", align = "center", leading = 1.22 } = {}) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    const all = wrap(ctx, text, width, lines);
    all.forEach((l, i) => ctx.fillText(l, x, y + i * size * leading));
    return y + all.length * size * leading;
}

// The colour around a picture when its corners all have the same one (a logo on white, art on black), else null.
function plainEdge(small) {
    const { width: w, height: h } = small;
    const px = small.getContext("2d").getImageData(0, 0, w, h).data;
    const at = (x, y) => Array.from(px.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
    const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
    const plain = corners.every((c) => c[3] > 250 && c.every((v, i) => Math.abs(v - corners[0][i]) < 14));
    return plain ? `rgb(${corners[0].slice(0, 3).join(",")})` : null;
}

// The whole picture. Where its shape leaves room: its own plain edge colour, or a soft enlarged copy of itself.
function picture(ctx, img, x, y, w, h) {
    if (!img) { ctx.fillStyle = "#26262a"; ctx.fillRect(x, y, w, h); return; }
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const fit = Math.min(w / img.width, h / img.height);
    const fill = Math.max(w / img.width, h / img.height);
    if (fill / fit > 1.02) {
        // Drawn tiny and stretched: a blur that every browser has.
        const small = document.createElement("canvas");
        small.width = 24;
        small.height = Math.max(4, Math.round((24 * img.height) / img.width));
        small.getContext("2d").drawImage(img, 0, 0, small.width, small.height);
        const plain = plainEdge(small);
        ctx.imageSmoothingEnabled = true;
        if (plain) { ctx.fillStyle = plain; ctx.fillRect(x, y, w, h); }
        else ctx.drawImage(small, x + (w - img.width * fill) / 2, y + (h - img.height * fill) / 2, img.width * fill, img.height * fill);
        if (!plain) { ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x, y, w, h); }
    }
    const s = fill / fit < 1.12 ? fill : fit; // a small difference is cropped instead
    ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.restore();
}

function poster(ctx, W, H, img, e) {
    const m = e.metadata || {};
    const pad = W * 0.07;
    ctx.fillStyle = "#fbfaf6";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#24402f";
    ctx.fillRect(0, 0, W, H * 0.018);
    let y = write(ctx, m.fullTitle || e.title, W / 2, H * 0.05, W - 2 * pad, W * 0.058, { lines: 4, weight: 700 });
    if (m.authors) y = write(ctx, m.authors, W / 2, y + H * 0.012, W - 2 * pad, W * 0.03, { lines: 2, color: "#444" });
    y = write(ctx, m.journal || e.date, W / 2, y + H * 0.008, W - 2 * pad, W * 0.027, { lines: 2, color: "#24402f" });
    const ph = H * 0.34;
    picture(ctx, img, pad, y + H * 0.02, W - 2 * pad, ph);
    y += H * 0.02 + ph + H * 0.025;
    const size = W * 0.027;
    write(ctx, m.abstract || e.description, pad, y, W - 2 * pad, size, { lines: Math.max(1, Math.floor((H - y - pad) / (size * 1.35))), align: "left", leading: 1.35, color: "#333" });
}

const PAINT = {
    frame: picture0,
    lightbox: picture0,
    slab: picture0,
    screen: picture0,
    cabinet: picture0,
    poster,
    clipping(ctx, W, H, img, e) {
        ctx.fillStyle = "#f4efe2";
        ctx.fillRect(0, 0, W, H);
        const y = write(ctx, e.title, W / 2, H * 0.045, W * 0.86, W * 0.085, { lines: 2, weight: 700, font: "Georgia, serif" });
        ctx.fillStyle = "#1d1d1f";
        ctx.fillRect(W * 0.07, y + H * 0.008, W * 0.86, 2);
        picture(ctx, img, W * 0.07, y + H * 0.025, W * 0.86, H * 0.93 - y - H * 0.05);
        write(ctx, e.date, W / 2, H * 0.935, W * 0.86, W * 0.045, { color: "#555", font: "Georgia, serif" });
    },
    photo(ctx, W, H, img, e) {
        ctx.fillStyle = "#f6f4ee";
        ctx.fillRect(0, 0, W, H);
        picture(ctx, img, W * 0.04, W * 0.04, W * 0.92, H * 0.78);
        write(ctx, e.title, W / 2, H * 0.865, W * 0.9, W * 0.055, { weight: 600 });
    },
};
function picture0(ctx, W, H, img) { picture(ctx, img, 0, 0, W, H); }

export function canvasFor(style) {
    const s = STYLES[style];
    const canvas = document.createElement("canvas");
    canvas.width = s.px;
    canvas.height = Math.round((s.px * s.h) / s.w);
    return canvas;
}
export function paint(canvas, style, img, entry) {
    PAINT[style](canvas.getContext("2d"), canvas.width, canvas.height, img, entry);
}

// Text on a clear or plain background. Sizes in metres; `px` per metre.
export function textCanvas(text, { w, h, px = 200, color = "#1d1d1f", background = null, lines = 2, size = 0.42, sign = false, sub = null }) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    const ctx = canvas.getContext("2d");
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    const font = sign ? SIGN_FONT : TEXT_FONT;
    let px1 = canvas.height * size;
    const weight = sign ? 600 : 600;
    // Smaller until it fits.
    for (; px1 > 8; px1 *= 0.94) {
        ctx.font = `${weight} ${px1}px ${font}`;
        const n = wrap(ctx, text, canvas.width * 0.94, 99).length;
        const widest = Math.max(...String(text).split(/\s+/).map((x) => ctx.measureText(x).width));
        if (n <= lines && widest <= canvas.width * 0.94 && n * px1 * 1.15 + (sub ? px1 * 0.95 : 0) <= canvas.height * 0.94) break;
    }
    ctx.font = `${weight} ${px1}px ${font}`;
    const n = wrap(ctx, text, canvas.width * 0.94, lines).length;
    const total = n * px1 * 1.15 + (sub ? px1 * 0.9 : 0);
    const y = write(ctx, text, canvas.width / 2, (canvas.height - total) / 2 + px1 * 0.08, canvas.width * 0.94, px1, { lines, weight, font, color, leading: 1.15 });
    if (sub) write(ctx, sub, canvas.width / 2, y, canvas.width * 0.94, px1 * 0.7, { font, color });
    return canvas;
}

export function certificateCanvas(award) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fbf7ea";
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = "#b08a3c";
    ctx.lineWidth = 8;
    ctx.strokeRect(16, 16, 480, 352);
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, 456, 328);
    let y = write(ctx, award.title, 256, 78, 410, 50, { lines: 3, weight: 600, font: SIGN_FONT });
    y = write(ctx, award.issuer, 256, y + 18, 400, 23, { lines: 3, color: "#555" });
    write(ctx, String(award.year), 256, 300, 400, 34, { weight: 600, font: SIGN_FONT, color: "#8a6a24" });
    return canvas;
}

// Oak boards, drawn once and repeated.
export function floorCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const rows = 8;
    const h = 1024 / rows;
    for (let r = 0; r < rows; r++) {
        const shift = rnd() * 512;
        for (let c = -1; c < 3; c++) {
            const x = c * 512 + shift;
            const l = 38 + rnd() * 13;
            for (const at of [x, x - 1536]) {
                ctx.fillStyle = `hsl(25, 36%, ${l}%)`;
                ctx.fillRect(at, r * h, 512, h);
            }
            for (let k = 0; k < 26; k++) {
                const y = r * h + rnd() * h;
                ctx.strokeStyle = `rgba(${rnd() > 0.5 ? "20,10,4" : "190,140,95"},${0.05 + rnd() * 0.07})`;
                ctx.lineWidth = 1 + rnd() * 2;
                for (const at of [x, x - 1536]) {
                    ctx.beginPath();
                    ctx.moveTo(at, y);
                    ctx.bezierCurveTo(at + 170, y + 3, at + 340, y - 3, at + 512, y);
                    ctx.stroke();
                }
            }
            ctx.fillStyle = "rgba(15,8,4,0.55)";
            for (const at of [x, x - 1536]) ctx.fillRect(at, r * h, 2, h);
        }
        ctx.fillStyle = "rgba(15,8,4,0.55)";
        ctx.fillRect(0, r * h, 1024, 2);
    }
    return canvas;
}
