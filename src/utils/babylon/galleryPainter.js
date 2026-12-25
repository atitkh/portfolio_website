// Draws the flat things of the VR gallery on canvases: pictures with their backing, posters, clippings, photos, signs and labels.
// Every display style has a fixed shape, so a room can be built before its pictures have loaded.
export const SIGN_FONT = "Italiana, Georgia, serif";
export const TEXT_FONT = "'Segoe UI', Ubuntu, Roboto, Arial, sans-serif";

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

export function wrap(ctx, text, width, maxLines) {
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

export function write(ctx, text, x, y, width, size, { lines = 1, weight = 400, font = TEXT_FONT, color = "#1d1d1f", align = "center", leading = 1.22 } = {}) {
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

const SKIES = [
    ["#5f86b8", "#c9a9b8", "#f6c9a0", "#7d86a8"], ["#7fb2d9", "#cfe3ee", "#fbeedb", "#8fa9bd"], ["#4b5f94", "#b57f9b", "#f5a97a", "#5f6590"],
    ["#86a8c9", "#e4d3cf", "#fde2b5", "#99a0b4"], ["#6d9ec4", "#b9d6e0", "#f3e7c8", "#7b98a6"],
];
// A morning over the Himalayas, for artwork that is made to lie over a photo (Snapchat filters).
function scenery(ctx, x, y, w, h, id) {
    const [top, middle, low, rock] = SKIES[Math.abs(id || 0) % SKIES.length];
    const sky = ctx.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, top);
    sky.addColorStop(0.5, middle);
    sky.addColorStop(0.8, low);
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);
    let seed = 97 + Math.abs(id || 0) * 131;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    [0.52, 0.6, 0.69].forEach((level, k) => {
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        const peaks = 7 + k * 2;
        for (let i = 0; i <= peaks; i++) {
            const up = (i % 2 ? 0.1 : 0.02) * (1 - k * 0.22) * (0.6 + rnd() * 0.8);
            ctx.lineTo(x + (w * i) / peaks, y + h * (level - up));
        }
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
        ctx.globalAlpha = 0.28 + k * 0.17;
        ctx.fillStyle = rock;
        ctx.fill();
    });
    ctx.globalAlpha = 1;
    const mist = ctx.createLinearGradient(0, y + h * 0.6, 0, y + h);
    mist.addColorStop(0, "rgba(255,255,255,0)");
    mist.addColorStop(1, "rgba(255,255,255,0.55)");
    ctx.fillStyle = mist;
    ctx.fillRect(x, y + h * 0.6, w, h * 0.4);
}

// Is a good part of the picture see-through?
function seeThrough(small) {
    const px = small.getContext("2d").getImageData(0, 0, small.width, small.height).data;
    let clear = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 60) clear++;
    return clear / (px.length / 4) > 0.2;
}

// Is it nearly all one light colour?
function mostly(small, colour) {
    const [r, g, b] = colour.match(/\d+/g).map(Number);
    if (Math.min(r, g, b) < 215) return false;
    const px = small.getContext("2d").getImageData(0, 0, small.width, small.height).data;
    let same = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - r) + Math.abs(px[i + 1] - g) + Math.abs(px[i + 2] - b) < 30) same++;
    return same / (px.length / 4) > 0.62;
}

// The whole picture. Where its shape leaves room: its own plain edge colour, or a soft enlarged copy of itself.
// `outdoors` puts see-through artwork in front of the scenery; elsewhere it stays on white paper.
export function picture(ctx, img, x, y, w, h, id, outdoors = false) {
    if (!img) { ctx.fillStyle = "#26262a"; ctx.fillRect(x, y, w, h); return; }
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const fit = Math.min(w / img.width, h / img.height);
    const fill = Math.max(w / img.width, h / img.height);
    // Drawn tiny: enough to look at its edges, and stretched again it is a blur that every browser has.
    const small = document.createElement("canvas");
    small.width = 24;
    small.height = Math.max(4, Math.round((24 * img.height) / img.width));
    small.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, small.width, small.height);
    const clear = seeThrough(small);
    if (clear && !outdoors) { ctx.fillStyle = "#fdfcf9"; ctx.fillRect(x, y, w, h); }
    if (clear && outdoors) {
        scenery(ctx, x, y, w, h, id);
        // Such artwork sits at the bottom of the photo; a compact one goes in the middle.
        const tall = img.height / img.width > 1.3;
        const s = tall ? w / img.width : fit * 0.86;
        ctx.drawImage(img, x + (w - img.width * s) / 2, tall ? y + h - img.height * s : y + (h - img.height * s) / 2, img.width * s, img.height * s);
        ctx.restore();
        return;
    }
    // The same artwork saved on a light background: laid over the scenery like ink.
    const paper = outdoors && img.height / img.width > 1.3 && plainEdge(small);
    if (paper && mostly(small, paper)) {
        scenery(ctx, x, y, w, h, id);
        const s = w / img.width;
        ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(img, x, y + h - img.height * s, w, img.height * s);
        ctx.restore();
        return;
    }
    if (fill / fit > 1.02) {
        const plain = clear ? "#fdfcf9" : plainEdge(small);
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
    lightbox: outside,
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
function outside(ctx, W, H, img, e) { picture(ctx, img, 0, 0, W, H, e.id, true); }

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

// Smooth noise, 0 to 1.
function noiseMaker(seed) {
    const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
    return (x, y) => {
        const [i, j] = [Math.floor(x), Math.floor(y)];
        let [u, v] = [x - i, y - j];
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const [a, b] = [hash(i, j), hash(i + 1, j)];
        const [c, d] = [hash(i, j + 1), hash(i + 1, j + 1)];
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
}
const mix = (a, b, t) => a + (b - a) * t;

// Oak boards of 15 cm, laid in a running bond of uneven lengths. Repeats without a seam: OAK metres along the boards and across them.
export const OAK = [4.8, 2.4];
export function oakCanvas(fine = true) {
    const [W, H] = fine ? [2048, 1024] : [1024, 512];
    const [canvas, ctx] = blank(W, H);
    const data = ctx.createImageData(W, H);
    const noise = noiseMaker(11);
    const rows = 16;
    const perMetre = W / OAK[0];
    const [light, dark] = [[176, 143, 106], [118, 87, 60]];
    for (let r = 0; r < rows; r++) {
        // Three boards a row; the joints of neighbouring rows stay well apart.
        const start = ((r * 0.382) % 1) * (W / 3);
        const joints = [0, 1, 2].map((k) => Math.round(start + (k * W) / 3 + (noise(r * 7.3, k * 3.1) - 0.5) * W * 0.12));
        const [top, bottom] = [Math.round((r * H) / rows), Math.round(((r + 1) * H) / rows)];
        joints.forEach((from, k) => {
            const to = k < 2 ? joints[k + 1] : joints[0] + W;
            const id = r * 3 + k;
            const tone = noise(id * 5.17, 0.5) * 0.34;
            const [sx, sy] = [id * 13.7, id * 7.9];
            for (let y = top; y < bottom; y++) {
                const across = (y - top) / (bottom - top);
                const edge = Math.min(y - top, bottom - 1 - y);
                for (let px = from; px < to; px++) {
                    const along = (px - from) / perMetre;
                    // Growth rings, drawn out along the board; then fine fibres and pores.
                    const bend = noise(sx + along * 0.9, sy + across * 1.6) * 2.4;
                    const ring = 0.5 + 0.5 * Math.sin((across * 3.2 + bend) * 6.283);
                    const fibre = noise(sx + along * 5, sy + across * 42);
                    const pore = noise(sx + along * 16, sy + across * 70) > 0.8 ? 0.1 : 0;
                    let t = 0.16 + tone + ring * 0.2 + fibre * 0.2 + pore;
                    let shade = 1;
                    const joint = Math.min(px - from, to - 1 - px);
                    if (edge < 1 || joint < 1) shade = 0.42;
                    else if (edge < 2 || joint < 2) shade = 0.82;
                    t = Math.min(1, t);
                    const at = (y * W + (px % W)) * 4;
                    for (let c = 0; c < 3; c++) data.data[at + c] = mix(light[c], dark[c], t) * shade;
                    data.data[at + 3] = 255;
                }
            }
        });
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
}

// Large honed limestone tiles, 1.2 m, for the halls.
export const STONE = 2.4;
export function stoneCanvas(fine = true) {
    const N = fine ? 1024 : 512;
    const [canvas, ctx] = blank(N, N);
    const data = ctx.createImageData(N, N);
    const noise = noiseMaker(29);
    const half = N / 2;
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const [i, j] = [x < half ? 0 : 1, y < half ? 0 : 1];
            const [u, v] = [(x % half) / half, (y % half) / half];
            const [sx, sy] = [i * 31.7 + j * 11.3, j * 23.9 + i * 5.1];
            const cloud = noise(sx + u * 3, sy + v * 3) * 0.5 + noise(sx + u * 9, sy + v * 9) * 0.3 + noise(sx + u * 40, sy + v * 40) * 0.2;
            const vein = Math.abs(noise(sx + u * 2.2 + cloud * 1.6, sy + v * 3.1) - 0.5);
            let l = 196 + (cloud - 0.5) * 34 + (i ^ j ? -5 : 3) - (vein < 0.018 ? 14 * (1 - vein / 0.018) : 0);
            const edge = Math.min(x % half, y % half, half - 1 - (x % half), half - 1 - (y % half));
            if (edge < 1) l *= 0.62;
            else if (edge < 2) l *= 0.9;
            data.data.set([l, l * 0.965, l * 0.9, 255], (y * N + x) * 4);
        }
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
}

export const blank = (w, h) => { const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h; return [canvas, canvas.getContext("2d")]; };

// Fine plaster, almost white: the wall colour comes from the vertex colours.
export function plasterCanvas() {
    const [canvas, ctx] = blank(256, 256);
    const data = ctx.createImageData(256, 256);
    for (let i = 0; i < data.data.length; i += 4) {
        const v = 238 + Math.random() * 17;
        data.data.set([v, v, v, 255], i);
    }
    ctx.putImageData(data, 0, 0);
    ctx.globalAlpha = 0.5;
    ctx.drawImage(canvas, 0.7, 0.7);
    return canvas;
}

// A dark rectangle with soft edges, stretched to size.
export function shadowCanvas() {
    const [canvas, ctx] = blank(128, 128);
    const data = ctx.createImageData(128, 128);
    const edge = (t) => { const v = Math.min(1, Math.max(0, t / 0.34)); return v * v * (3 - 2 * v); };
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        const [u, v] = [(x + 0.5) / 128, (y + 0.5) / 128];
        data.data[(y * 128 + x) * 4 + 3] = 165 * edge(Math.min(u, 1 - u)) * edge(Math.min(v, 1 - v));
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
}

export function glowCanvas() {
    const [canvas, ctx] = blank(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${(0.75 * (1 - i / 10) ** 2).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return canvas;
}

export function helpCanvas(touch) {
    const [canvas, ctx] = blank(900, 750);
    ctx.fillStyle = "#f6f3ec";
    ctx.fillRect(0, 0, 900, 750);
    write(ctx, "Welcome", 450, 54, 800, 76, { weight: 600, font: SIGN_FONT });
    const rows = touch
        ? [["Left stick", "Walk, push further to run"], ["Drag", "Look around"], ["Pinch", "Closer or further"], ["Tap", "Open what you see"], ["Rooms", "Jump to a room"]]
        : [["W A S D", "Walk, or use the arrow keys"], ["Shift", "Run"], ["Space", "Jump"], ["Drag", "Look around"], ["Wheel", "Closer or further"], ["E  or click", "Open what you see"], ["Rooms", "Jump to a room, top left"]];
    const step = 540 / rows.length;
    rows.forEach(([key, what], i) => {
        const y = 178 + i * step;
        ctx.fillStyle = "#26262c";
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(70, y, 250, 54, 12); else ctx.rect(70, y, 250, 54);
        ctx.fill();
        write(ctx, key, 195, y + 12, 240, 28, { weight: 700, color: "#fff" });
        write(ctx, what, 356, y + 9, 520, 33, { align: "left", color: "#26262c" });
    });
    return canvas;
}
