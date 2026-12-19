// Checks the skill pages in content/skills, whose front matter the skill map
// (layouts/_shortcodes/skill-map.html) draws: the lines come from _index.md,
// and each other page is a station whose id is its file name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const dir = new URL("../content/skills/", import.meta.url);
const frontMatter = (file) => readFileSync(new URL(file, dir), "utf8").split(/^---$/m)[1];
// The few front matter shapes skill pages use: plain values and [a, b] lists.
const field = (text, key) => {
  const value = text.match(new RegExp(`^${key}:[ \\t]*(.*)$`, "m"))?.[1].trim();
  if (value?.startsWith("[")) return value.slice(1, -1).split(",").map((item) => item.trim()).filter(Boolean);
  return value?.replace(/^"(.*)"$/, "$1");
};

const tracks = [...frontMatter("_index.md").matchAll(/^\s+- \{ id: ([\w-]+),/gm)].map((match) => match[1]);
const skills = readdirSync(dir)
  .filter((file) => file.endsWith(".md") && file !== "_index.md")
  .map((file) => {
    const text = frontMatter(file);
    return {
      id: file.slice(0, -3),
      title: field(text, "title"),
      description: field(text, "description"),
      track: field(text, "track"),
      col: Number(field(text, "col")),
      requires: field(text, "requires") ?? [],
      practice: field(text, "practice") ?? [],
    };
  });
const byId = new Map(skills.map((skill) => [skill.id, skill]));

test("the map has lines, and every skill has a title, description, known line and column", () => {
  assert.ok(tracks.length >= 2);
  for (const skill of skills) {
    assert.ok(skill.title && skill.description, `${skill.id} has a title and description`);
    assert.ok(tracks.includes(skill.track), `${skill.id} is on ${skill.track}`);
    assert.ok(Number.isInteger(skill.col) && skill.col >= 0, `${skill.id} has a column`);
  }
});

test("every line has stations, no two in the same column", () => {
  for (const track of tracks) {
    const cols = skills.filter((skill) => skill.track === track).map(({ col }) => col);
    assert.ok(cols.length, `${track} has stations`);
    assert.equal(new Set(cols).size, cols.length, `${track} has two stations in one column`);
  }
});

test("prerequisites exist and sit to the left, so there are no loops", () => {
  for (const skill of skills) {
    for (const id of skill.requires) {
      assert.ok(byId.has(id), `${skill.id} requires unknown ${id}`);
      assert.ok(byId.get(id).col < skill.col, `${skill.id} requires ${id}, which isn't to its left`);
    }
  }
});

test("only the first station on the map needs nothing", () => {
  assert.deepEqual(skills.filter(({ requires }) => !requires.length).map(({ id }) => id), ["hold"]);
});

test("every practice page exists", () => {
  for (const skill of skills) {
    for (const page of skill.practice) {
      const file = new URL(`../content/${page}`, import.meta.url).pathname;
      assert.ok(existsSync(`${file}.md`) || existsSync(`${file}/_index.md`), `${skill.id} links to ${page}`);
    }
  }
});

test("each skill embeds at most five YouTube videos, none twice", () => {
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".md") && name !== "_index.md")) {
    const ids = [...frontMatter(file).matchAll(/^\s+- \{ id: ([\w-]+), caption: ".+" \}$/gm)].map((match) => match[1]);
    assert.ok(ids.length <= 5, `${file} has ${ids.length} videos`);
    assert.equal(new Set(ids).size, ids.length, `${file} repeats a video`);
    for (const id of ids) assert.match(id, /^[\w-]{11}$/, `${file}: ${id} isn't a YouTube id`);
  }
});
