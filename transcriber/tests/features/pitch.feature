@issue-4
Feature: Find the notes in a clip and name their holes
  Issue #4. The transcriber tracks the pitch of a clip, finds the notes played, and names
  the hole each was played on, as the site's tab does.

  The recordings are real harmonicas. Phrases are built by joining recorded notes, so
  their notes and timing are known exactly. Levels get harder as they go.

  Rule: The tab matches the site's

    Scenario: Every pitch in every key gets the same tab as the site's listener
      Given the harp layout in the site's listener
      Then the transcriber shows the same tab for every pitch, on a harp in every key

  Rule: Single notes are found, on the right hole and in tune

    Scenario Outline: Level <level>: <style> notes on the <harp> harp
      Given the recordings of holes <holes> blow on a <harp> harp, played <style>
      When each is transcribed
      Then each is one note, shown as its hole's tab
      And each note is within 20 cents of the harp's pitch

      Examples:
        | level | harp | style        | holes                |
        | 1     | C    | normal       | 1 2 4 5 6 7 8 9 10   |
        | 1     | F    | normal       | 1 2 3 4 5 6 7 9      |
        | 2     | C    | soft         | 1 2 3 4 5 6 7 8 9 10 |
        | 2     | F    | accented     | 1 2 3 4 5 6 7 8 9 10 |
        | 3     | C    | vibrato      | 1 2 3 4 5 6 7 8 9 10 |
        | 3     | F    | vibrato      | 1 2 3 4 5 6 7 8 10   |
        | 3     | F    | hand-vibrato | 1 2 3 4 5 6 7 8 9 10 |
        | 4     | F    | staccato-1   | 1 2 3 4 5 6 7 8 9 10 |
        | 4     | F    | staccato-2   | 1 2 3 4 5 6 7 8 9 10 |

    Scenario: Every recorded note is tested
      Then every clip in the recordings appears in the examples above

    @pending
    Scenario Outline: Draw notes and bends on a C harp
      Waiting on the recordings in issue #18.

      Given a recording of <tab> on a C harp
      When it is transcribed
      Then it is one note, shown as tab <tab>
      And the note is within 30 cents of the harp's pitch

      Examples:
        | tab   |
        | -1    |
        | -4    |
        | -1'   |
        | -2''  |
        | -3''' |
        | -4'   |
        | 8'    |
        | 10''  |

  Rule: Phrases are found note by note, at the right times

    Scenario Outline: Level <level>: <name> on the <harp> harp
      Given a phrase of holes <holes> blow on a <harp> harp, played <styles>
      And each note lasts <length> seconds, with <gap> seconds between them
      And background noise <noise>
      When the phrase is transcribed
      Then its notes are those holes' tabs, in order
      And each of its notes is within 20 cents of the harp's pitch
      And each note starts within 0.06 seconds of when it was played

      Examples:
        | level | name              | harp | styles                                          | holes                 | length | gap  | noise              |
        | 5     | spaced scale      | C    | normal                                          | 4 5 6 7 8 9 10        | 0.5    | 0.15 | none               |
        | 5     | spaced low notes  | F    | normal                                          | 1 2 3 4 3 2 1         | 0.5    | 0.15 | none               |
        | 5     | spaced vibrato    | C    | vibrato                                         | 4 5 6 7 6 5 4         | 0.6    | 0.15 | none               |
        | 6     | joined arpeggio   | C    | normal                                          | 4 5 6 7 6 5 4         | 0.4    | 0    | none               |
        | 6     | joined octaves    | C    | normal                                          | 1 4 7 10 7 4 1        | 0.4    | 0    | none               |
        | 6     | joined vibrato    | F    | vibrato                                         | 1 2 3 4 5 6 7         | 0.5    | 0    | none               |
        | 7     | repeated notes    | C    | normal                                          | 4 4 4 5 5 5           | 0.25   | 0.06 | none               |
        | 7     | repeated staccato | F    | staccato-1 staccato-2                           | 4 4 5 5 6 6 4 4       | 0.2    | 0.06 | none               |
        | 8     | fast notes        | C    | normal                                          | 4 5 6 7 6 5 4 5 6 7   | 0.12   | 0    | none               |
        | 8     | mixed styles      | F    | normal vibrato staccato-1 accented hand-vibrato | 4 5 6 7 6 5 4 3       | 0.3    | 0.05 | none               |
        | 9     | light noise       | C    | normal                                          | 4 5 6 6 7 6 5 4       | 0.3    | 0.06 | 30 dB below it     |
        | 9     | heavy noise       | C    | normal                                          | 4 5 6 6 7 6 5 4       | 0.3    | 0.06 | 15 dB below it     |

  Rule: The notes can be checked by hand

    Scenario: --json prints each note found
      Given the recording of hole 5 blow on a C harp, played normal
      When I run the transcriber on it with --harp C --json
      Then it prints one note as JSON: E5, MIDI 76, tab 5
      And the note has its start and end, in seconds from the clip's start
