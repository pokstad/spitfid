---
title: Harp listener
weight: 10
toc: false
---

Play a note and see which hole it is. Pick the key of your harmonica, press Listen, and allow the microphone when your browser asks. Nothing you play leaves your device.

{{< harp-listener >}}

When you start, the listener waits a moment for your browser's sound to settle, which can take a few seconds, before it shows any holes. Then play one hole at a time. The listener follows single notes, so for a chord or a split it shows the loudest note.

The meter shows how far the note is from its pitch. Watch it during a bend: as you pull the note down, it slides flat, then jumps to the next bend once you're past halfway.

As you play, the holes you play are written under the chart as tab, in order, with a new line after each pause. The tab lasts until you clear it or leave the page, so download anything you want to keep:

- **MIDI** opens in GarageBand, MuseScore and most music programs. It plays on a harmonica sound, follows your bends, and shows each hole as a lyric under its note.
- **Notes as JSON** lists every note with its timing and pitch, for your own programs.

Once you've played a few different notes, the listener names the scale they seem to be in, with how sure it is, and the next likeliest if they're close. It goes by the notes you play most and longest, with the latest counting most, so if you change scales it follows within a few phrases. Some scales share all their notes, such as G Mixolydian and C major, so it picks the position most played on your harp: on a C harp, that's 2nd position, G. Short licks often leave out the notes that set a scale apart, so keep playing and it gets surer.

Draw 2 and blow 3 are the same note, so the listener shows it as draw 2. If you're playing along with a recording, use headphones, or the listener will hear that too.
