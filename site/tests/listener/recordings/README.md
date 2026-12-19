# Recordings

Real takes to test the listener with. Each is a WAV file and a text file of the
same name saying what was played:

```
harp: C
-2 -3' -3 4 | -4 -4 5
```

The first line gives the harp's key. The rest is the tab, as the site writes it,
with a hole for each note in the order played. Bar lines and line breaks are
ignored. Write a pitch two holes share as the listener shows it: on a C harp,
draw 2 rather than blow 3.

To add one, record a take on the Harp listener page, download its audio, and save
it here with its tab. `node --test` then checks the listener hears that tab, and

```
node tests/listener/hear.mjs tests/listener/recordings/<name>.wav C
```

shows what it heard, note by note, which helps see where it went wrong.
