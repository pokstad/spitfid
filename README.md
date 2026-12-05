# Spit and Git

A site about the spit fiddle (harmonica) and the git fiddle (guitar): learning harmonica and playing it alongside a guitar, built with [Hugo](https://gohugo.io) and the [Hextra](https://github.com/imfing/hextra) theme.

## Local development

Requires Hugo and Go (`brew install hugo go`).

```
./run.sh
```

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

Songs can also set `youtube:` to a YouTube video ID, which is embedded under the song's details. Use the most-viewed upload of the song.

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

## Writing tab

Use the `harptab` shortcode. The notation is documented in `layouts/_shortcodes/harptab.html`.

```
{{< harptab >}}
4:Twin- 4:kle, 6:twin- 6:kle, | -6:lit- -6:tle 6:star,
{{< /harptab >}}
```

## Deployment

Pushing to `main` builds and deploys the site to GitHub Pages. In the repository settings, set the Pages source to "GitHub Actions".
