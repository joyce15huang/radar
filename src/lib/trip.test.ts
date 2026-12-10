import { describe, expect, it } from "vitest";
import { buildSchedule, cleanPostDoc, cleanLegData, cleanPost, cleanStayData, placeStay, postStats, toItinDays, type Leg, type Stay } from "./trip";

const stay = (id: string, from: number, nights: number): Stay => ({ id, name: id, url: null, image: null, site: null, from, nights, by: "u" });

describe("trip", () => {
  it("cleans a stay to fit the nights", () => {
    expect(cleanStayData({ name: "Casa", from: 0, nights: 9 }, 6)).toMatchObject({ from: 0, nights: 1 });
    expect(cleanStayData({ name: "Casa", from: 2, nights: 3 }, 6)).toMatchObject({ from: 2, nights: 3 });
    expect(cleanStayData({ name: "Casa", from: 5, nights: 1 }, 6)).toBeNull();
    expect(cleanStayData({ name: "", from: 0 }, 6)).toBeNull();
    expect(cleanStayData({ name: "x", from: 0, url: "javascript:alert(1)" }, 6)?.url).toBeNull();
  });
  it("needs a day and something to show for a leg", () => {
    expect(cleanLegData({ mode: "flight", title: "UA 1", day: 0, time: "07:05" }, 6)).toMatchObject({ mode: "flight", time: "07:05" });
    expect(cleanLegData({ mode: "rocket", to: "Cozumel", day: 0 }, 6)?.mode).toBe("other");
    expect(cleanLegData({ title: "x", day: 9 }, 6)).toBeNull();
  });
  it("placing a stay trims or removes what it covers", () => {
    const r = placeStay([stay("a", 0, 3), stay("b", 3, 2)], "new", 2, 2);
    expect(r.removed).toEqual([]);
    expect(r.keep.find((s) => s.id === "a")).toMatchObject({ from: 0, nights: 2 });
    expect(r.keep.find((s) => s.id === "b")).toMatchObject({ from: 4, nights: 1 });
    expect(placeStay([stay("a", 1, 1)], "new", 0, 3).removed).toEqual(["a"]);
    // extending a stay over itself doesn't touch it
    expect(placeStay([stay("a", 0, 1)], "a", 0, 3).keep).toEqual([]);
  });
  it("builds the schedule", () => {
    const legs: Leg[] = [
      { id: "l2", mode: "bus", title: "ADO", from: "Cancún", to: "Playa", day: 0, time: "17:00", by: "u", riders: [] },
      { id: "l1", mode: "flight", title: "UA 1234", from: "SFO", to: "CUN", day: 0, time: "07:05", by: "u", riders: [] },
    ];
    const s = buildSchedule(4, [stay("Casa", 0, 2)], legs, [{ id: "p", title: "Diving", day: 1, endDay: 2, time: "morning", by: "u" }]);
    expect(s[0].items.map((i) => i.id)).toEqual(["l1", "l2"]);
    expect(s[0].items[0].title).toBe("UA 1234 · SFO → CUN");
    expect(s[0].stay?.name).toBe("Casa");
    expect(s[2].stay).toBeNull();
    expect(s[2].items[0]).toMatchObject({ title: "Diving", sub: "2 of 2" });
    expect(s[3].lastDay).toBe(true);
    expect(toItinDays(s)[1]).toEqual({ items: [{ time: "morning", title: "Diving · 1 of 2", place: null }], stay: "Casa" });
  });
  it("cleans the post", () => {
    const p = cleanPost([
      { t: "h", runs: [{ text: "Day 1" }] },
      { t: "p", runs: [{ text: "Skip ", b: true }, { text: "the shuttle", b: true }, { text: " ok", href: "javascript:x" }] },
      { t: "img", path: "../../etc/passwd" },
      { t: "img", path: "0b0e7e2a-1111-4222-8333-444455556666/0b0e7e2a-1111-4222-8333-444455556667.jpg", caption: "Reef" },
      { t: "script", runs: [{ text: "x" }] },
      { t: "p", runs: [{ text: "   " }] },
    ]);
    expect(p).toHaveLength(3);
    expect(p[1]).toEqual({ t: "p", runs: [{ text: "Skip the shuttle", b: true }, { text: " ok" }] });
    expect(postStats(p)).toMatchObject({ photos: 1, words: 6 });
    expect(cleanPostDoc({ title: " Week ", blocks: [{ t: "p", runs: [{ text: "hi" }] }] })).toEqual({ title: "Week", blocks: [{ t: "p", runs: [{ text: "hi" }] }] });
    expect(cleanPostDoc(null)).toEqual({ title: "", blocks: [] });
  });
});
