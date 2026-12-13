// Real takes, from tests/listener/recordings: the listener must hear the tab
// written next to each one. See the README there to add one.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { hearLive, hearTake, readWav } from "./hear.mjs";

const dir = new URL("recordings/", import.meta.url);
const takes = readdirSync(dir).filter((file) => file.endsWith(".wav"));

if (!takes.length) test("recordings", { skip: "none yet: see tests/listener/recordings/README.md" }, () => {});

for (const file of takes) {
  test(`recordings/${file}`, () => {
    const notes = new URL(file.replace(/\.wav$/, ".txt"), dir);
    assert.ok(existsSync(notes), `${file} needs a .txt file of the tab played`);
    const [first, ...rest] = readFileSync(notes, "utf8").split("\n");
    const key = first.match(/^harp:\s*(\S+)/)?.[1];
    assert.ok(key, `the first line of its .txt file should be its harp, such as "harp: C"`);
    const expected = rest.join(" ").split(/\s+/).filter((tab) => tab && tab !== "|");
    const { samples, rate } = readWav(readFileSync(new URL(file, dir)));
    assert.equal(hearTake(samples, rate, key).map((n) => n.tab).join(" "), expected.join(" "), "the take's tab");
    assert.equal(hearLive(samples, rate, key).map((n) => n.tab).join(" "), expected.join(" "), "the holes lit live");
  });
}
