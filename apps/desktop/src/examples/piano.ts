import type { Visual } from "@mindroads/format";
import { build, explain, practice, predict, text, visual } from "./build.ts";

const wiki = "https://en.wikipedia.org/wiki/";
const keys = (pressed: Extract<Visual, { type: "keyboard" }>["pressed"], to = "B4"): Visual => ({
  type: "keyboard",
  from: "C4",
  to,
  pressed,
});

export const piano = () =>
  build({
    slug: "piano",
    title: "Play your first tune on the piano",
    summary:
      "Find your way on the keys, read a few notes, and play a famous melody with chords. Any keyboard will do, even a small one.",
    level: "starter",
    outcomes: [
      "Find every note on a keyboard",
      "Play a major scale with the right fingers",
      "Play the Ode to Joy with both hands",
    ],
    assumedKnowledge: [],
    estimatedHours: 5,
    category: "music",
    tags: ["piano", "music", "beginner"],
    sources: {
      keyboard: ["Musical keyboard", `${wiki}Musical_keyboard`],
      fingering: ["Fingering (music)", `${wiki}Fingering_(music)`],
      quarter: ["Quarter note", `${wiki}Quarter_note`],
      chord: ["Major chord", `${wiki}Major_chord`],
    },
    stages: [
      {
        title: "Find your way",
        steps: [
          {
            key: "keys",
            title: "A map of the keys",
            goal: "Find any C, D and E without counting",
            minutes: 10,
            topics: {
              "The pattern": "Groups of two and three black keys repeat over the whole keyboard.",
              "Finding C": "C is the white key just left of every group of two black keys.",
            },
            blocks: [
              predict(
                "Look at a keyboard. The black keys stand in groups. **What is the pattern?**",
                "Two, three, two, three, all the way up. That is your map.",
              ),
              text(
                "The white key just to the left of every **group of two** black keys is a **C**. From there the white keys go C, D, E, F, G, A, B, and then the next C begins. The whole pattern repeats. [[claim:octave]]",
              ),
              visual(
                keys([{ note: "C4" }, { note: "C5" }], "E5"),
                "Two Cs, eight white keys apart. This distance is an octave.",
                "A keyboard with two keys marked: each C sits left of a group of two black keys.",
              ),
              practice({
                kind: "label_visual",
                prompt: "Name the three marked keys, from left to right.",
                data: {
                  visual: keys([
                    { note: "D4", finger: 1 },
                    { note: "F4", finger: 2 },
                    { note: "A4", finger: 3 },
                  ]),
                  slots: ["Key 1", "Key 2", "Key 3"],
                },
                answer: { labels: ["D", "F", "A"] },
                hints: [
                  "Find C first. Where are the two black keys?",
                  "Key 1 lies between the two black keys.",
                ],
                explanation:
                  "D sits between the two black keys. F is left of the group of three, and A is two white keys further.",
              }),
              practice({
                kind: "do_it_offline",
                prompt: "Play every C on your keyboard, from low to high. Then every F.",
                data: { checklist: ["All Cs, without a wrong key", "All Fs, without a wrong key"] },
                answer: {
                  successLooksLike: "You look for the black groups and no longer count white keys.",
                },
                hints: ["C: left of two black keys.", "F: left of three black keys."],
                explanation:
                  "Say the names aloud while you play. It helps more than you would think.",
              }),
            ],
            claims: {
              octave: [
                "The pattern of keys repeats every octave",
                ["keyboard", "The entire pattern repeats at the interval of an octave."],
              ],
            },
          },
          {
            key: "fingers",
            title: "Five fingers, eight notes",
            goal: "Play the C major scale without running out of fingers",
            minutes: 20,
            topics: {
              "Finger numbers": "The thumb is 1 and the little finger is 5, on both hands.",
              "Thumb under":
                "The thumb passes under the hand, so five fingers can play eight notes.",
            },
            blocks: [
              predict(
                "A scale has eight notes, and your hand has five fingers. **How do you play it without a gap?**",
                "The thumb slips under the hand in the middle of the scale, and gives you a fresh set of fingers.",
              ),
              text(
                "Pianists number their fingers. The thumb is 1 and the little finger is 5, on both hands. [[claim:numbers]]\n\nFor C major with the right hand, play **1 2 3**, slip the thumb under, then play **1 2 3 4 5**.",
              ),
              visual(
                keys(
                  [
                    { note: "C4", finger: 1 },
                    { note: "D4", finger: 2 },
                    { note: "E4", finger: 3 },
                    { note: "F4", finger: 1 },
                    { note: "G4", finger: 2 },
                    { note: "A4", finger: 3 },
                    { note: "B4", finger: 4 },
                    { note: "C5", finger: 5 },
                  ],
                  "C5",
                ),
                "The thumb plays twice: on C and on F.",
                "The C major scale with fingers 1, 2, 3, 1, 2, 3, 4, 5.",
              ),
              visual(
                { type: "music", abc: "X:1\nM:4/4\nL:1/4\nQ:1/4=90\nK:C\nC D E F | G A B c |]" },
                "The same scale as notes. Press play and follow with your eyes.",
                "Eight notes that climb from C to the next C.",
              ),
              practice({
                kind: "choice",
                prompt: "On which note does the thumb play for the second time?",
                data: { options: ["E", "F", "G", "B"] },
                answer: { correct: [1] },
                hints: ["Count 1, 2, 3 from C.", "It is the note after E."],
                explanation: "C, D and E take fingers 1, 2 and 3. The thumb then lands on F.",
              }),
              explain(
                "How do you play eight notes with five fingers?",
                "the thumb passes under",
                "it happens after finger 3",
              ),
            ],
            claims: {
              numbers: [
                "Fingers are numbered from 1 to 5, and the thumb is 1",
                ["fingering", "the fingers are numbered from 1 to 5 on each hand: the thumb is 1"],
              ],
            },
          },
        ],
      },
      {
        title: "Make music",
        steps: [
          {
            key: "rhythm",
            title: "How long is a note?",
            goal: "Count and clap a simple rhythm",
            minutes: 15,
            topics: {
              "Note values": "A whole note lasts four beats, a half note two, a quarter note one.",
              "Keeping time": "Count out loud and evenly. Slow and steady beats fast and uneven.",
            },
            blocks: [
              predict(
                "Two notes sit on the same line, so they sound the same. One is filled in, one is hollow. **What does that tell you?**",
                "How long they last. The place says which note, and the shape says how long.",
              ),
              text(
                "Count a steady **1 2 3 4**. A filled note with a stem lasts one count and is called a quarter note. A hollow one with a stem lasts two. [[claim:half]]",
              ),
              visual(
                {
                  type: "compare_table",
                  columns: ["Note", "Looks", "Lasts"],
                  rows: [
                    ["Whole", "hollow, no stem", "4 counts"],
                    ["Half", "hollow, with a stem", "2 counts"],
                    ["Quarter", "filled, with a stem", "1 count"],
                    ["Eighth", "filled, with a flag", "half a count"],
                  ],
                },
                "Each one lasts half as long as the one above it.",
                "Whole notes last four counts, half notes two, quarter notes one and eighth notes half a count.",
              ),
              visual(
                {
                  type: "music",
                  abc: "X:1\nM:4/4\nL:1/4\nQ:1/4=90\nK:C\nG G G2 | G G G2 | G G G G | G4 |]",
                },
                "Clap along: short, short, long.",
                "Four bars on one note: two short and one long, the same again, four short, then one very long note.",
              ),
              practice({
                kind: "numeric",
                prompt:
                  "A bar holds four counts. It already has one half note. How many quarter notes still fit?",
                data: { unit: "" },
                answer: { value: 2, tolerance: 0 },
                hints: [
                  "How many counts does the half note use?",
                  "Four minus two counts are left.",
                ],
                explanation: "The half note takes two counts, so two quarter notes fill the bar.",
              }),
            ],
            claims: {
              half: [
                "A quarter note lasts half as long as a half note",
                [
                  "quarter",
                  "a quarter note's duration is one quarter that of a whole note, half the length of a half note",
                ],
              ],
            },
          },
          {
            key: "tune",
            title: "Ode to Joy, with both hands",
            goal: "Play a melody with two chords",
            minutes: 45,
            topics: {
              Melody: "The right hand plays the tune, mostly in steps to the next key.",
              Chords: "The left hand plays three keys at once below the tune.",
            },
            blocks: [
              predict(
                "Beethoven's Ode to Joy is one of the best known melodies there is. **How many different notes does its first line need?**",
                "Five: C, D, E, F and G. Your right hand does not have to move at all.",
              ),
              text(
                "Put your thumb on C, and every finger has its own key. Listen first, then play it slowly.",
              ),
              visual(
                {
                  type: "music",
                  abc: "X:1\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\nE E F G | G F E D | C C D E | E3/2 D/2 D2 |\nE E F G | G F E D | C C D E | D3/2 C/2 C2 |]",
                },
                "Start with finger 3 on E.",
                "Eight bars of the Ode to Joy in C major, using only the notes C to G.",
              ),
              text(
                "The left hand adds **chords**: three keys at once. A major chord has a root, a major third and a perfect fifth. [[claim:chord]] Two chords are enough here.",
              ),
              visual(
                keys([
                  { note: "C4", finger: 5 },
                  { note: "E4", finger: 3 },
                  { note: "G4", finger: 1 },
                ]),
                "C major, with the fingers of the left hand. Play it one octave lower than the melody.",
                "The chord of C major: C, E and G, played with fingers 5, 3 and 1.",
              ),
              visual(
                keys(
                  [
                    { note: "G4", finger: 5 },
                    { note: "B4", finger: 3 },
                    { note: "D5", finger: 1 },
                  ],
                  "E5",
                ),
                "G major. Same shape, five white keys further.",
                "The chord of G major: G, B and D, played with fingers 5, 3 and 1.",
              ),
              visual(
                {
                  type: "fretboard",
                  strings: ["G4", "C4", "E4", "A4"],
                  firstFret: 1,
                  frets: 4,
                  dots: [
                    { string: 0, fret: 0 },
                    { string: 1, fret: 0 },
                    { string: 2, fret: 0 },
                    { string: 3, fret: 3, finger: 3 },
                  ],
                  muted: [],
                },
                "Is there a ukulele at home? This is the same C major chord, for somebody to play along.",
                "C major on a ukulele: only the A string is pressed, on fret 3.",
              ),
              {
                type: "project",
                brief:
                  "Play the first line for somebody. **Slowly and without stopping** beats fast with gaps.",
                checklist: [
                  "Right hand alone, three times without stopping",
                  "Left hand alone, changing between C and G",
                  "Both hands: one chord at the start of each bar",
                ],
              },
              explain(
                "How do you build a major chord from any key?",
                "start from a root",
                "add the major third",
                "add the perfect fifth",
              ),
            ],
            claims: {
              chord: [
                "A major chord is a root with a major third and a perfect fifth",
                [
                  "chord",
                  "A major chord is a triad with a major third and a perfect fifth above the root.",
                ],
              ],
            },
          },
        ],
      },
    ],
  });
