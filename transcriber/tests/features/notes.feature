@issue-5
Feature: Split recordings into the notes a player would write down
  Issue #5. Issue #4 finds a note wherever the pitch holds steady. A player writes down
  something different: a hole articulated three times is three notes, a long note with
  vibrato is one, and the pitches a bend slides through on its way aren't notes at all.

  Each scenario names what it's tested on. "VCSL" means built from the VCSL blow notes,
  so it can be tested now. "Recordings" means real playing that hasn't been recorded
  yet. A scenario is @pending until the work it describes is done.

  Rule: A note articulated again is a new note

    Scenario: A hole articulated three times with no silence between is three notes
      Tested on VCSL: one held note, with a 30 ms dip of 20 dB where each new note is
      articulated. VCSL's vibrato dips by up to 10 dB, and mustn't split a note.

      Given hole 4 blow on a C harp, articulated 3 times with no gap
      When the phrase is transcribed
      Then its notes are 4 4 4
      And each note starts within 50 ms of when it was articulated

    @pending
    Scenario: Real repeated notes are split where the player articulates them
      Waiting on recordings of repeated notes, articulated with the tongue ("ta", "da",
      "ta-ka") and with the throat ("huh").

      Given the recordings of repeated notes
      When each is transcribed
      Then each is scored against the notes played

  Rule: Vibrato and slurs don't split a note, or join two

    Scenario Outline: A long note with <vibrato> on the <harp> harp is one note
      Tested on VCSL: every 1.5 second note played with <style>. VCSL doesn't say how
      its plain vibrato is made.

      Given every note on the <harp> harp played <style>
      When each is transcribed
      Then each is one note, shown as its hole's tab

      Examples:
        | vibrato        | harp | style        |
        | hand vibrato   | F    | hand-vibrato |
        | VCSL's vibrato | C    | vibrato      |
        | VCSL's vibrato | F    | vibrato      |

    @pending
    Scenario: A long note with throat vibrato is one note
      Waiting on recordings of throat vibrato.

      Given a 2 second recording of throat vibrato
      When it is transcribed
      Then it is one note, shown as its hole's tab

    Scenario: A slur from one hole to the next is two notes
      Tested on VCSL, with each note faded into the next over 40 ms, as a player's
      breath moves between holes.

      Given holes 4 5 6 5 4 blow on a C harp, slurred
      When the phrase is transcribed
      Then its notes are 4 5 6 5 4
      And each note starts within 50 ms of where the pitch changes

  Rule: Only the notes a bend lands on are written

    @pending
    Scenario: A bend's slide down to its note isn't written
      Waiting on recordings of bends played into from the unbent pitch. A pitch passed
      through in under 80 ms is part of the slide; one held longer is a note.

      Given a recording of -3 bent down to -3'' and held
      When it is transcribed
      Then its notes are -3''

    @pending
    Scenario: A held note bent down and back up is written as each pitch held
      Waiting on recordings of bends.

      Given a recording of -4 held, bent to -4' and held, then released to -4 and held
      When it is transcribed
      Then its notes are -4 -4' -4

  Rule: The room doesn't add notes or hide them

    @pending
    Scenario: Background noise adds no notes in the silences
      Not built yet. Tested on VCSL phrases mixed with a real room's noise, which needs
      a CC0 noise recording.

      Given holes 4 5 6 blow on a C harp, with 0.5 seconds of silence between them
      And a room's background noise 20 dB below the notes
      When the phrase is transcribed
      Then its notes are 4 5 6

    @pending
    Scenario: A room's echo doesn't add a note, or hide the next one
      Not built yet. Tested on VCSL phrases played through a real room's impulse
      response, which needs a CC0 one.

      Given holes 4 5 6 5 4 blow on a C harp, each 0.3 seconds
      And the echo of a room with 1 second of reverb
      When the phrase is transcribed
      Then its notes are 4 5 6 5 4

  Rule: Each kind of playing meets its accuracy threshold

    Scenario Outline: <group>: <found>% of notes found, with at most <extra>% extra
      A note counts as found when it's on the right hole and starts within 50 ms of when
      it was played. Tested on VCSL: <clips>.

      Given every clip of <group>
      When each clip is transcribed
      Then at least <found>% of the notes played are found
      And at most <extra>% of the notes found weren't played

      Examples:
        | group          | found | extra | clips                                                                     |
        | repeated notes | 95    | 5     | every normal, soft and accented note on both harps, articulated 3 times   |
        | slurs          | 95    | 5     | every hole slurred up and back, in each of 4 styles on both harps        |
        | hand vibrato   | 100   | 0     | every hand vibrato note, 1 second each from past its attack              |

    @pending
    Scenario Outline: <group>, once it can be tested: <found>% of notes found, with at most <extra>% extra
      Not built yet. A note counts as found when it's on the right hole and starts
      within 50 ms of when it was played. Tested on <tested on>.

      Given every clip of <group>
      When each clip is transcribed
      Then at least <found>% of the notes played are found
      And at most <extra>% of the notes found weren't played

      Examples:
        | group            | found | extra | tested on  |
        | throat vibrato   | 95    | 5     | recordings |
        | bends            | 90    | 10    | recordings |
        | noisy room       | 90    | 10    | VCSL       |
        | reverberant room | 90    | 10    | VCSL       |
