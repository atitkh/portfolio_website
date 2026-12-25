import { blocksOf, entranceOf, fromLocal, planGallery } from "./galleryPlan";
import { Walker } from "./walker";

const entry = (id, ...mainCategory) => ({ id, title: `E${id}`, mainCategory, categories: [] });
const some = (n) => ["AR/VR", "Design", "Game", "ML", "In the Media", "Community Engagements"].flatMap((c, k) => Array.from({ length: n }, (_, i) => entry(k * 1000 + i, c)));
const paper = { ...entry(9001, "Research"), publicationType: "poster" };
const plan = planGallery({ portfolio: [...some(9), paper], awards: some(1).concat(entry(1)), featured: [1, 2, 9001] });
const blocks = blocksOf(plan);
const walker = () => new Walker(blocks);

test("every entry can be stood in front of, and every room can be walked to from the entrance", () => {
    const w = walker();
    for (const r of plan.rooms) {
        for (const s of r.slots) { const p = fromLocal(s, 0, -1.7); expect([s.entry.title, w.free(p.x, p.z)]).toEqual([s.entry.title, true]); }
        const e = entranceOf(plan, r);
        expect([r.key, w.free(e.x, e.z)]).toEqual([r.key, true]);
    }
    // flood fill over free floor
    const key = (i, j) => `${i},${j}`;
    const start = [Math.round(plan.spawn.x / 0.4), Math.round(plan.spawn.z / 0.4)];
    const seen = new Set([key(...start)]);
    const queue = [start];
    while (queue.length) {
        const [i, j] = queue.pop();
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const k = key(i + a, j + b);
            if (seen.has(k) || !w.free((i + a) * 0.4, (j + b) * 0.4)) continue;
            seen.add(k);
            queue.push([i + a, j + b]);
        }
    }
    expect(seen.size).toBeLessThan(20000); // nobody walks out of the building
    for (const r of plan.rooms) { const e = entranceOf(plan, r); expect([r.key, seen.has(key(Math.round(e.x / 0.4), Math.round(e.z / 0.4)))]).toEqual([r.key, true]); }
});

test("walls hold at any frame rate, and walking into one at an angle slides along it", () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 10, 0.5]) {
        const w = walker();
        w.place(3, plan.spawn.z);
        for (let t = 0; t < 6; t += dt) w.move(7, 2, dt);
        const lobby = plan.rooms.find((r) => r.key === "community");
        expect(w.at.x).toBeLessThan(lobby.x1);
        expect(w.at.z).toBeGreaterThan(plan.spawn.z + 1);
        expect(w.free(w.at.x, w.at.z)).toBe(true);
    }
});

test("jumping lands again, and on a bench it lands on the bench", () => {
    const w = walker();
    w.place(0, plan.spawn.z);
    expect(w.jump()).toBe(true);
    expect(w.jump()).toBe(false);
    let top = 0;
    for (let i = 0; i < 120; i++) { w.move(0, 0, 1 / 60); top = Math.max(top, w.at.y); }
    expect(top).toBeGreaterThan(0.6);
    expect(w.at.y).toBe(0);
    const bench = plan.rooms.find((r) => r.key === "design").benches[0];
    w.place(bench.x, bench.z - 1.2);
    w.jump();
    for (let i = 0; i < 90; i++) w.move(0, i < 24 ? 3 : 0, 1 / 60);
    expect(w.at.y).toBeCloseTo(0.46);
});

test("sight stops at a wall and goes through a door", () => {
    const w = walker();
    const eye = { x: 0, y: 1.6, z: plan.spawn.z };
    expect(w.sight(eye, { x: 1, y: 0, z: 0 }, 50)).toBeLessThan(7);
    expect(w.sight({ ...eye, x: 1.9 }, { x: 0, y: 0, z: 1 }, 14)).toBe(14);
    expect(w.sight(eye, { x: 0, y: 1, z: 0 }, 3)).toBe(3);
});
