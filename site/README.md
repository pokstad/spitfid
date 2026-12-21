# Spit Fid: the site

A site about the spit fiddle (harmonica) and the git fiddle (guitar): learning harmonica and playing it alongside a guitar, built with [Hugo](https://gohugo.io) and the [Hextra](https://github.com/imfing/hextra) theme. It's published to GitHub Pages.

This folder is the whole site, and every path below is relative to it. The rest of the repo is described in the [README at the top](../README.md).

## Local development

Requires Hugo and Go (`brew install hugo go`). From this folder:

```
./run.sh
```

or, from anywhere in the repo, `invoke site.serve`.

## Adding a riff or song

Add a Markdown file to `content/riffs` or `content/songs` with this front matter:

```yaml
---
title: Blues walk-down
harp: C
position: 2
scales: [Blues]
---
```

Riffs and songs can also set `youtube:` to a YouTube video ID, which is embedded under the details. Add `youtube_short: true` for a vertical Short. For a song, use the most-viewed upload unless another version shows the harmonica part better.

`scales` can list several, and each must match the title of a page in `content/scales`. The key is worked out from the harp and position. The lists and filters update themselves, and the build fails if something is missing or misspelled.

## Adding a scale

Add a Markdown file to `content/scales`. List the scale's notes as tab for a C harmonica, one octave from the home note up, for each position it's played in:

```yaml
---
title: Blues
weight: 40
toc: false
positions:
  2: "-2 -3' 4 -4' -4 -5 6"
  3: "-4 -5 6 -6' -6 7 -8"
---

A short description.

{{< scale-positions >}}
```

The Scales page lists it under each position, and its own page shows it across the whole harmonica.

## Adding a song with guitar chords

A song page can show its guitar chords, with the notes of each chord picked out on the harmonica:

```yaml
---
title: Something in the Orange
artist: Zach Bryan
album: American Heartbreak (2022)
harp: G
position: 1
scales: [Major]
progression: Pop progression   # optional: lists it on that progression's page
note: One line for the progression page.
parts:
  - name: Chorus
    chords: [Cadd9, G, D, Em]
---

{{< song-chords >}}
```

Each chord needs a shape in `data/guitar_chords.yaml` for its guitar diagram.

## Adding a guitar progression

Add a Markdown file to `content/guitar`:

```yaml
---
title: Rock with a flat seven
weight: 50
toc: false
numerals: [I, ♭VII, IV]
feel: Classic and Southern rock
position: 2
scales: [Mixolydian]
keys: [D, A, G, E]
---

A short description.
```

The chords and harmonica for each key are worked out from the Roman numerals and position. Add `m` to a key for a minor song, such as `Am`.

To list a recording to play along with, add a song page (below) with `progression` set to the progression's title.

## The skill map

`content/skills` holds one page per skill, and its `_index.md` draws them all as a subway map. The map's lines are listed, top to bottom, under `tracks` in `_index.md`'s front matter. Each skill page is a station, and its front matter places it on the map:

```yaml
---
title: "A first blues lick"
description: "Play a short blues lick around holes 3 to 5, with a bent 4 draw."
track: blues                          # the line it's on
col: 4                                # its column, left to right
requires: [cross-harp, bend-4]        # skills to learn first, by file name
practice: [riffs/easy-blues-lick]     # pages to practice it on
weight: 305                           # sidebar order: line × 100 + col + 1 (Basics 0, Tone 1, Bending 2…)
youtube:                              # up to five how-to videos, best first
  - { id: 4cOAR5VX5tI, caption: "7 Easy Blues Harmonica Licks — Tomlin Leckie" }
---
```

Every skill in `requires` must sit in an earlier column, and one on another line is drawn as a dashed transfer. Each skill page shows its line, what it comes after, what it leads to and where to practice it. The lesson itself goes in the page's body: until there is one, the page says so. Videos are chosen by relevance first, then ranked by views and likes; `node --test` checks there are no more than five. `node --test` and the build both fail if a prerequisite or practice page is missing or out of place.

## Adding sheet music and playback

A riff or song can have an [ABC notation](https://abcnotation.com/wiki/abc:standard:v2.1) file at `assets/abc/<section>/<page file name>.abc`, such as `assets/abc/riffs/blues-walk-down.abc`. Its page then shows the sheet music under the tab, with a Play button, a loop switch and a speed control. Playback uses [abcjs](https://abcjs.net) (in `assets/js/vendor`) with its harmonica sound, which is downloaded from the abcjs sound library when someone presses Play.

```
X:1
T:Blues walk-down
C:C harp, 2nd position
M:4/4
L:1/4
Q:1/4=80
K:G
%%MIDI program 22
"^-4"d "^-4'"_d "^4"c "^-3'"_B | "^-2"G4 |]
```

`%%MIDI program 22` picks the harmonica sound, and `Q:` sets the tempo. Write each note's hole above it, such as `"^-4'"_d`: the page marks those holes on a harmonica chart and lights each one as it plays. Write a double stop or split as a chord with one label, such as `"^-(45)"[d=f]`. The title and `C:` lines are kept for reading the file and aren't shown on the page. The ABC file and the tab are written separately, so if one changes, update the other by hand.

## Writing tab

Use the `harptab` shortcode. The notation is documented in `layouts/_shortcodes/harptab.html`, including bends (`-3'`), overblows (`6o`) and holes played together (`-(45)`, `(14)`).

```
{{< harptab >}}
4:Twin- 4:kle, 6:twin- 6:kle, | -6:lit- -6:tle 6:star,
{{< /harptab >}}
```

## Chord finder

The page at `content/tools/chords.md` uses the `chord-finder` shortcode: pick a guitar chord, such as G7 or Bm7♭5, from its menus to see its guitar shape and the run of holes, all blown or all drawn, that plays it on your harp. The music is in `assets/js/chords/chords.js`, and `tests/chords.test.mjs` checks it. Guitar shapes come from `data/guitar_chords.yaml` first, then from barre shapes; the tests check that every shape in that file is the chord it's named.

## Harp listener

The page at `content/tools/listen.md` uses the `harp-listener` shortcode, which listens through the microphone, shows the hole being played, and writes the holes played as tab under the chart as you go. Its script is a few modules in `assets/js/listener`, which Hugo bundles into one file:

- `pitch.js` finds the pitch of a sound and names notes.
- `tracker.js` turns pitches into notes, for the chart and the tab.
- `take.js` tidies notes into tab, a line for each phrase. Its `analyze` works out the notes in a whole recording, which the tests and `hear.mjs` use.
- `export.js` saves the notes as MIDI and JSON. (Its `toWav` is used by the tests.)
- `main.js` runs the page.

Downloaded MIDI files are marked 120 bpm with 500 ticks a beat, so a tick is a millisecond. Each note carries its pitch bends (with the bend range set to two half steps) and its hole as a lyric. The JSON format (`"format": "harp-take/1"`) is described above `toJson` in `export.js`.

The settings that decide what counts as a note, such as how quiet is silent or how long a note must last, are at the top of `pitch.js`, `tracker.js` and `take.js`, each with a comment saying what it does. It remembers the harp in the same place as the scale pages' menu (`localStorage` key `harp`).

- `harp.js` is the harmonica's layout, and which hole each pitch is shown as.
- `scales.js` works out which scale is being played. Give a `ScaleFinder` each finished note and it ranks 120 scales (ten kinds in every key) by how likely each is, with the chosen harp's usual positions settling scales that share notes.
- `clock.js` waits for the browser's audio clock to run steadily after the microphone opens. Until it does, sound can arrive a little too fast or slow, which reads every note sharp or flat, so no holes light and nothing is written to the tab.

The tests need Node 22 or later and nothing else. From this folder:

```
node --test
```

or, from anywhere in the repo, `invoke site.test`. GitHub Actions runs them (in `.github/workflows/site.yml`) on every pull request and every push to `main` that changes the site. The site is only built and published to GitHub Pages once they all pass.

`tests/listener/hearing.test.mjs` plays made-up harmonica notes to the listener, the way the page reads the microphone, and checks it lights the right hole: every hole in low, middle and high keys, bends, vibrato, fast tonguing, and every riff and song in `assets/abc`. Real takes can be added to `tests/listener/recordings` with the tab that was played (its README says how), and

```
node tests/listener/hear.mjs take.wav C
```

shows what the listener hears in any recording, note by note.

## Deployment

Pushing a change to the site to `main` builds and deploys it to GitHub Pages, through `.github/workflows/site.yml`. Changes elsewhere in the repo don't redeploy it. In the repository settings, set the Pages source to "GitHub Actions".

The footer links the commit each published version was built from. The workflow passes it to Hugo as `HUGO_PARAMS_COMMIT`, and a local build without it leaves that line out. To preview it locally:

```
HUGO_PARAMS_COMMIT=$(git rev-parse HEAD) ./run.sh
```
