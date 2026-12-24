import { planGallery } from "./galleryPlan";

const entry = (id, ...mainCategory) => ({ id, title: `E${id}`, mainCategory, categories: [] });
const many = (from, count, ...cats) => Array.from({ length: count }, (_, i) => entry(from + i, ...cats));
const roomOf = (plan, id) => plan.rooms.filter((r) => r.slots.some((s) => s.entry.id === id)).map((r) => r.key);

function check(data) {
    const plan = planGallery(data);
    for (const e of data.portfolio) expect(roomOf(plan, e.id)).not.toEqual([]);
    for (const r of plan.rooms) {
        for (const s of r.slots) {
            expect(s.x >= r.x0 - 1e-6 && s.x <= r.x1 + 1e-6 && s.z >= r.z0 - 1e-6 && s.z <= r.z1 + 1e-6).toBe(true);
            for (const t of r.slots) if (t !== s) expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeGreaterThan(1.9);
        }
        for (const o of plan.rooms) if (o !== r) expect(r.x0 < o.x1 - 1e-6 && o.x0 < r.x1 - 1e-6 && r.z0 < o.z1 - 1e-6 && o.z0 < r.z1 - 1e-6).toBe(false);
    }
    return plan;
}

test("the category decides the room, and an unknown one goes to the Lab", () => {
    const portfolio = [entry(1, "AR/VR", "Game"), entry(2, "AR/VR"), entry(3, "In the Media", "Community Engagements"), entry(4, "In the Media"), entry(5, "Design"), entry(6, "Robotics"), { ...entry(7, "Research"), publicationType: "poster" }, entry(8)];
    const plan = check({ portfolio, featured: [2] });
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((id) => roomOf(plan, id)[0])).toEqual(["arcade", "atrium", "community", "press", "design", "lab", "papers", "lab"]);
});

test("the first three featured stand in the atrium, else the newest; a featured paper keeps its poster", () => {
    const portfolio = [...many(1, 9, "ML"), { ...entry(20, "AR/VR"), doi: "10.5555/x" }];
    const atrium = (featured) => check({ portfolio, featured }).rooms[0].slots.map((s) => s.entry.id);
    expect(atrium([3, 99, 20, 1, 2])).toEqual([3, 20, 1]);
    expect(atrium([])).toEqual([20, 9, 8]);
    expect(roomOf(planGallery({ portfolio, featured: [20] }), 20)).toEqual(["atrium", "papers"]);
});

test("the walls grow with the portfolio, and an empty one still has an entrance", () => {
    const some = (n) => [...many(0, n, "AR/VR"), ...many(1000, n, "Design"), ...many(2000, n, "Game"), ...many(3000, n, "ML"), ...many(4000, n, "In the Media"), ...many(5000, n, "Community Engagements")];
    const size = (plan) => { const r = plan.rooms.find((x) => x.key === "lenses"); return r.x1 - r.x0; };
    expect(size(check({ portfolio: some(40) }))).toBeGreaterThan(size(check({ portfolio: some(10) })));
    for (const n of [1, 2, 3, 5, 7]) check({ portfolio: some(n), awards: many(0, n) });
    const empty = check({ portfolio: [] });
    expect(empty.rooms.map((r) => r.key)).toEqual(["atrium", "community"]);
    expect(empty.spawn.z).toBeLessThan(-8);
});
