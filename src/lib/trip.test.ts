import { describe, expect, it } from "vitest";
import { applyDrop, buildSchedule, dayRange, cleanPlanData, nextPos, cleanPostDoc, parseClock, shortTime, cleanLegData, cleanPost, cleanStayData, placeStay, postStats, toItinDays, type Leg, type Stay } from "./trip";

const stay = (id: string, from: number, nights: number): Stay => ({ id, name: id, url: null, image: null, site: null, from, nights, links: [], photos: [], note: null, by: "u" });

describe("trip", () => {
  it("cleans a stay to fit the nights", () => {
    expect(cleanStayData({ name: "Casa", from: 0, nights: 9 }, 6)).toMatchObject({ from: 0, nights: 1 });
    expect(cleanStayData({ name: "Casa", from: 2, nights: 3 }, 6)).toMatchObject({ from: 2, nights: 3 });
    expect(cleanStayData({ name: "Casa", from: 5, nights: 1 }, 6)).toBeNull();
    expect(cleanStayData({ name: "", from: 0 }, 6)).toBeNull();
    expect(cleanStayData({ name: "x", from: 0, url: "javascript:alert(1)" }, 6)?.url).toBeNull();
    const d = cleanStayData(
      { name: "x", from: 0, links: ["https://a.com/1", "javascript:x", "https://a.com/1"], photos: ["../x.jpg", "0b0e7e2a-1111-4222-8333-444455556666/0b0e7e2a-1111-4222-8333-444455556667.jpg"], note: " conf HX92 " },
      6,
    );
    expect(d).toMatchObject({ links: ["https://a.com/1"], photos: ["0b0e7e2a-1111-4222-8333-444455556666/0b0e7e2a-1111-4222-8333-444455556667.jpg"], note: "conf HX92" });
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
      { id: "l2", mode: "bus", title: "ADO", from: "Cancún", to: "Playa", day: 0, time: "17:00", arrive: null, myConf: null, by: "u", riders: [] },
      { id: "l1", mode: "flight", title: "UA 1234", from: "SFO", to: "CUN", day: 0, time: "07:05", arrive: null, myConf: null, by: "u", riders: [] },
    ];
    const s = buildSchedule(4, [stay("Casa", 0, 2)], legs, [{ id: "p", title: "Diving", day: 1, endDay: 2, time: "morning", pos: null, free: false, links: [], photos: [], note: null, by: "u" }]);
    expect(s[0].items.map((i) => i.id)).toEqual(["l1", "l2"]);
    expect(s[0].items[0].title).toBe("UA 1234 · SFO → CUN");
    expect(s[0].stay?.name).toBe("Casa");
    expect(s[2].stay).toBeNull();
    expect(s[2].items[0]).toMatchObject({ title: "Diving", sub: "2 of 2" });
    expect(s[3].lastDay).toBe(true);
    expect(toItinDays(s)[1]).toEqual({ items: [{ time: "morning", title: "Diving · 1 of 2", place: null }], stay: "Casa", ordered: true });
  });
  it("shows a ride leaving and arriving", () => {
    const leg = (time: string, arrive: string): Leg => ({ id: "f", mode: "flight", title: "UA 1679", from: "SFO", to: "CUN", day: 0, time, arrive, myConf: "ABC123", by: "u", riders: [] });
    const bus: Leg = { id: "b", mode: "bus", title: "ADO", from: "CUN", to: "Playa", day: 0, time: "18:00", arrive: null, myConf: null, by: "u", riders: [] };
    const s = buildSchedule(3, [], [leg("08:45", "17:08"), bus], []);
    expect(s[0].items.map((i) => [i.time, i.title, i.sub])).toEqual([
      ["08:45", "Depart SFO", "UA 1679 · to CUN"],
      ["17:08", "Arrive CUN", "UA 1679"],
      ["18:00", "ADO · CUN → Playa", ""],
    ]);
    const red = buildSchedule(3, [], [leg("22:30", "06:10")], []);
    expect(red[1].items[0]).toMatchObject({ title: "Arrive CUN", sub: "UA 1679 · next day", key: "f:arr" });
    expect(cleanLegData({ title: "x", day: 0, time: "08:45", arrive: "25:00" }, 3)?.arrive).toBeNull();
    expect(s[0].items[0].conf).toBe("ABC123");
    expect(s[0].items[1].conf).toBeUndefined();
    expect(
      cleanLegData({ title: "x", day: 0, confs: { "0b0e7e2a-1111-4222-8333-444455556666": " ABC ", bad: "x", "0b0e7e2a-1111-4222-8333-444455556667": 5 } }, 3)?.confs,
    ).toEqual({ "0b0e7e2a-1111-4222-8333-444455556666": "ABC" });
  });
  it("keeps a plan's notes, links and screenshots", () => {
    const d = cleanPlanData({ title: "Tour", day: 0, note: "pickup 7a", links: ["https://x.com", "nope"], photos: ["bad"] }, 3);
    expect(d).toMatchObject({ note: "pickup 7a", links: ["https://x.com/"], photos: [] });
  });
  it("adds a new row right after the day's last item", () => {
    expect(nextPos([])).toBe(540);
    expect(nextPos([{ time: "08:45" }, { time: "17:08" }])).toBe(17 * 60 + 9);
    expect(nextPos([{ time: null, pos: 600 }])).toBe(601);
  });
  it("keeps an untimed row after the item it was added under", () => {
    const plan = (id: string, time: string | null, pos: number | null) => ({ id, title: id, day: 0, endDay: 0, time, pos, free: true, links: [], photos: [], note: null, by: "u" });
    // "Tacos" added after the 5:08p arrival, then a 6p item added later.
    const s = buildSchedule(1, [], [], [plan("tacos", null, 17 * 60 + 9), plan("arrive", "17:08", null), plan("bar", "18:00", null)]);
    expect(s[0].items.map((i) => i.id)).toEqual(["arrive", "tacos", "bar"]);
  });
  it("drops a time that no longer fits, keeping the spot", () => {
    const day = [
      { id: "brief", time: "08:00" },
      { id: "dive", time: "10:00" },
      { id: "nap", time: null, pos: 13 * 60 },
      { id: "lunch", time: "12:30" },
      { id: "flight", time: "18:00" },
    ];
    // Lunch (12:30) dragged between 8:00 and 10:00: the time doesn't fit, so it's cleared and placed halfway.
    expect(applyDrop(day, 3, 1)).toEqual({ id: "lunch", time: null, pos: 540 });
    // Dropped where it still fits: the time stays.
    expect(applyDrop(day, 3, 2)).toEqual({ id: "lunch", time: "12:30", pos: null });
    // An untimed item dragged to the very end goes just after the last one.
    expect(applyDrop(day, 2, 4)).toEqual({ id: "nap", time: null, pos: 18 * 60 + 1 });
    // …and to the very top, just before the first.
    expect(applyDrop(day, 2, 0)).toEqual({ id: "nap", time: null, pos: 479 });
  });
  it("finds the days a heading is about", () => {
    expect(dayRange("Day 1 — getting there", 6)).toEqual([0, 0]);
    expect(dayRange("Days 2–4 — Cozumel", 6)).toEqual([1, 3]);
    expect(dayRange("day 5-6", 6)).toEqual([4, 5]);
    expect(dayRange("Day 7", 6)).toBeNull();
    expect(dayRange("Day 12", 6)).toBeNull();
    expect(dayRange("Dinner day 1", 6)).toBeNull();
    expect(dayRange("Day 4 to 2", 6)).toBeNull();
  });
  it("reads typed times", () => {
    expect(parseClock("5:08p")).toBe("17:08");
    expect(parseClock("5:08 PM")).toBe("17:08");
    expect(parseClock("8:45a")).toBe("08:45");
    expect(parseClock("12a")).toBe("00:00");
    expect(parseClock("12:30p")).toBe("12:30");
    expect(parseClock("508p")).toBe("17:08");
    expect(parseClock("17:08")).toBe("17:08");
    expect(parseClock("13p")).toBeNull();
    expect(parseClock("5:61p")).toBeNull();
    expect(parseClock("soon")).toBeNull();
    expect(shortTime("17:08")).toBe("5:08p");
    expect(shortTime("08:00")).toBe("8a");
    expect(shortTime("morning")).toBe("Morning");
    expect(shortTime("night")).toBe("Evening");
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
