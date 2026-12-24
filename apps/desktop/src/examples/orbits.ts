import { build, explain, practice, predict, text, visual } from "./build.ts";

const wiki = "https://en.wikipedia.org/wiki/";

export const orbits = () =>
  build({
    slug: "orbits",
    title: "How to stay in orbit",
    summary:
      "Why a space station never lands, how fast it must go, and how a spacecraft climbs to a higher orbit. With one formula and no mystery.",
    level: "starter",
    outcomes: [
      "Explain why astronauts float although gravity pulls on them",
      "Calculate the speed of any circular orbit",
      "Describe how a spacecraft changes orbit",
    ],
    assumedKnowledge: ["You can use a calculator with a square root key"],
    estimatedHours: 3,
    category: "science",
    tags: ["space", "physics", "gravity"],
    sources: {
      cannon: ["Newton's cannonball", `${wiki}Newton%27s_cannonball`],
      leo: ["Low Earth orbit", `${wiki}Low_Earth_orbit`],
      kepler: ["Kepler's laws of planetary motion", `${wiki}Kepler%27s_laws_of_planetary_motion`],
      hohmann: ["Hohmann transfer orbit", `${wiki}Hohmann_transfer_orbit`],
    },
    stages: [
      {
        title: "Falling without landing",
        steps: [
          {
            key: "fall",
            title: "An orbit is a fall that misses",
            goal: "Explain why a space station does not come down",
            minutes: 15,
            topics: {
              "Falling around":
                "A satellite falls all the time. It moves sideways so fast that the ground curves away beneath it.",
              Weightlessness:
                "Everything in the station falls together, so nothing presses on the floor. Gravity is still there.",
            },
            blocks: [
              predict(
                "Astronauts float inside the space station, 400 km above us. **How strong is gravity up there, compared with the ground?**",
                "About 90% as strong. Gravity is not missing at all. So something else must be going on.",
              ),
              text(
                "The pull of gravity in a low orbit is only slightly weaker than on the ground. [[claim:pull]] The station is falling right now, and so is everybody inside. They fall together, so nothing presses them to the floor.\n\nWhy does it never hit the ground? Because it also moves **sideways**, and very fast.",
              ),
              visual(
                {
                  type: "illustration",
                  svg: `<svg viewBox="0 0 320 240"><circle cx="160" cy="135" r="70" fill="var(--mr-line-1)" fill-opacity="0.2" stroke="var(--mr-line-1)" stroke-width="2"/><path d="M150 67L160 42L170 67Z" fill="var(--mr-ink-soft)"/><g fill="none" stroke-width="3"><path d="M160 42C178 42 190 55 195 74" stroke="var(--mr-line-2)" stroke-dasharray="2 6" stroke-linecap="round"/><path d="M160 42C215 42 250 100 226 159" stroke="var(--mr-line-4)" stroke-dasharray="10 6"/><circle cx="160" cy="135" r="93" stroke="var(--mr-line-3)"/></g><g font-size="14"><text x="172" y="94">slow</text><text x="214" y="165" text-anchor="end">faster</text><text x="80" y="60" text-anchor="end">fast enough</text></g></svg>`,
                },
                "Newton's idea: a cannon on a very high mountain. The faster the ball, the further it gets before it lands. At the right speed, it never does.",
                "Three paths from a mountain top. A slow ball lands nearby, a faster one lands further around the Earth, and the fastest circles it.",
              ),
              text(
                "The ground curves away beneath the ball as quickly as the ball falls. It keeps falling and keeps missing. **That is an orbit.** [[claim:circle]]",
              ),
              practice({
                kind: "choice",
                prompt: "A station in orbit suddenly loses all its sideways speed. What happens?",
                data: {
                  options: [
                    "It stays where it is, because there is no gravity",
                    "It falls straight down",
                    "It drifts away into space",
                  ],
                },
                answer: { correct: [1] },
                hints: [
                  "Which two things make an orbit? Only one of them is gone.",
                  "Think of the slowest cannonball.",
                ],
                explanation:
                  "Gravity still pulls. Without sideways speed there is nothing to make it miss the ground.",
              }),
              explain(
                "A child asks: why do astronauts float? Answer without saying that there is no gravity.",
                "gravity still pulls",
                "the station and the people fall together",
                "sideways speed makes them miss the ground",
              ),
            ],
            claims: {
              pull: [
                "Gravity in a low orbit is only a little weaker than on the ground",
                [
                  "leo",
                  "The pull of gravity in LEO is only slightly less than on the Earth's surface.",
                ],
              ],
              circle: [
                "At orbital speed, a ball fired from a mountain keeps circling the Earth",
                [
                  "cannon",
                  "If the speed is the orbital speed at that altitude, it will go on circling around the Earth along a fixed circular orbit",
                ],
              ],
            },
          },
          {
            key: "speed",
            title: "How fast is fast enough?",
            goal: "Calculate the speed of a circular orbit",
            minutes: 25,
            topics: {
              "Orbital speed":
                "The speed that keeps a circular orbit. It is lower the higher you are.",
              "The formula":
                "$v = \\sqrt{GM / r}$, where $r$ is measured from the centre of the planet.",
            },
            blocks: [
              predict(
                "One satellite flies low, another flies high. **Which one moves faster?**",
                "The low one. Gravity is stronger there, so it must move faster to keep missing the ground.",
              ),
              text("One formula gives the speed of every circular orbit:"),
              visual(
                { type: "formula", tex: "v = \\sqrt{\\frac{G M}{r}}" },
                "$G M$ describes how strongly the planet pulls. For the Earth it is 398,600 km³/s². $r$ is the distance to the **centre** of the Earth.",
                "The speed v is the square root of G times M divided by r.",
              ),
              text(
                "The most common mistake is to use the height above the ground. The Earth itself has a radius of 6,371 km, and that must be added.",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "Height above the ground (1,000 km)",
                  yLabel: "Speed (km/s)",
                  x: [0, 40],
                  y: [0, 12],
                  curves: [
                    { label: "Your planet", formula: "sqrt(mass * 398.6 / (6.371 + x))" },
                    { label: "The Earth", formula: "sqrt(398.6 / (6.371 + x))" },
                  ],
                  sliders: [
                    {
                      key: "mass",
                      label: "Mass of your planet (Earths)",
                      min: 0.1,
                      max: 2,
                      step: 0.1,
                      value: 1.5,
                    },
                  ],
                },
                "Higher orbits are slower. A heavier planet needs more speed at every height.",
                "Two falling curves. Speed drops from almost 8 kilometres per second near the Earth to 3 at 36,000 kilometres.",
              ),
              {
                type: "worked_example",
                problem: "The space station flies 400 km high. How fast is it?",
                parts: [
                  { text: "Distance to the centre: $r = 6371 + 400 = 6771$ km.", hidden: false },
                  { text: "Divide: $398600 / 6771 = 58.87$.", hidden: false },
                  {
                    text: "Square root: $v = 7.67$ km/s. A city is behind you in a few seconds. [[claim:leo]]",
                    hidden: true,
                  },
                ],
              },
              practice({
                kind: "numeric",
                prompt: "A satellite flies 1,500 km above the ground. What is its speed?",
                data: { unit: "km/s" },
                answer: { value: 7.12, tolerance: 0.02 },
                hints: [
                  "Is $r$ the height, or something larger?",
                  "$r = 6371 + 1500$ km.",
                  "Take the square root of $398600 / 7871$.",
                ],
                explanation: "$\\sqrt{398600 / 7871} = 7.12$ km/s.",
              }),
              visual(
                {
                  type: "code",
                  language: "python",
                  source:
                    'GM = 398_600   # km^3 / s^2, Earth\nRADIUS = 6_371  # km\n\ndef orbit_speed(height):\n    """Speed in km/s, height in km."""\n    return (GM / (RADIUS + height)) ** 0.5\n\nprint(round(orbit_speed(400), 2))  # 7.67',
                },
                "The same formula as a program, if you like to play with numbers.",
                "A Python function that adds the radius of the Earth to the height and returns the orbital speed.",
              ),
            ],
            claims: {
              leo: [
                "A low orbit needs about 7.8 km/s",
                [
                  "leo",
                  "The mean orbital velocity needed to maintain a stable low Earth orbit is about 7.8 km/s",
                ],
              ],
            },
          },
        ],
      },
      {
        title: "Moving between orbits",
        steps: [
          {
            key: "ellipse",
            title: "Most orbits are not circles",
            goal: "Say where on an ellipse an object moves fastest",
            minutes: 20,
            topics: {
              "Kepler's laws":
                "Orbits are ellipses, the sweep of area is constant, and larger orbits take longer.",
              "Lowest and highest point":
                "A satellite is fastest at its lowest point and slowest at its highest.",
            },
            blocks: [
              predict(
                "A comet swings around the Sun on a long, stretched path. **Where does it spend most of its time?**",
                "Far away from the Sun. It rushes past close to it, and dawdles far out.",
              ),
              text(
                "Johannes Kepler found that planets move on **ellipses**, with the Sun not in the middle but at one of two special points, a focus. [[claim:ellipse]]",
              ),
              visual(
                {
                  type: "illustration",
                  svg: `<svg viewBox="0 0 330 190"><ellipse cx="165" cy="90" rx="140" ry="72" fill="none" stroke="var(--mr-line-3)" stroke-width="3"/><path d="M285 90L305 90A140 72 0 0 0 268 41Z" fill="none"/><circle cx="285" cy="90" r="12" fill="var(--mr-line-5)"/><circle cx="45" cy="90" r="3" fill="var(--mr-ink-soft)"/><circle cx="305" cy="90" r="0.5" fill="none"/><circle cx="25" cy="90" r="6" fill="var(--mr-line-1)"/><circle cx="270" cy="42.500" r="6" fill="var(--mr-line-1)"/><g font-size="14" text-anchor="middle"><text x="258" y="95">Sun</text><text x="72" y="120">slow, far away</text><text x="240" y="30" text-anchor="end">fast, close by</text></g></svg>`,
                },
                "The Sun sits at one focus. The other focus is empty.",
                "An ellipse with the Sun near its right end. An object near the Sun is fast, and one at the far left end is slow.",
              ),
              text(
                "It speeds up while it falls towards the Sun and slows down while it climbs away. Kepler put it like this: a line from the Sun to the planet sweeps out equal areas in equal times. [[claim:areas]]",
              ),
              visual(
                {
                  type: "timeline",
                  events: [
                    {
                      when: "1609",
                      title: "Ellipses",
                      detail: "Kepler publishes his first two laws.",
                    },
                    {
                      when: "1619",
                      title: "Periods",
                      detail: "His third law links the size of an orbit with its time.",
                    },
                    {
                      when: "1687",
                      title: "The reason",
                      detail: "Isaac Newton explains all three with gravity.",
                    },
                  ],
                },
                "First the pattern, then the reason. [[claim:dates]]",
                "Kepler's laws of 1609 and 1619, and Newton's explanation of 1687.",
              ),
              practice({
                kind: "match",
                prompt: "What belongs together?",
                data: {
                  left: ["Closest to the Sun", "Furthest from the Sun", "The Sun's place"],
                  right: ["slowest", "one focus", "fastest"],
                },
                answer: {
                  pairs: [
                    [0, 2],
                    [1, 0],
                    [2, 1],
                  ],
                },
                hints: ["Falling makes things faster.", "Start with the closest point."],
                explanation:
                  "Close is fast, far is slow, and the Sun sits at a focus and not in the middle.",
              }),
            ],
            claims: {
              ellipse: [
                "Planets move on ellipses with the Sun at a focus",
                [
                  "kepler",
                  "The orbit of a planet is an ellipse with the Sun at one of the two foci.",
                ],
              ],
              areas: [
                "A line from the Sun to a planet sweeps out equal areas in equal times",
                [
                  "kepler",
                  "A line segment joining a planet and the Sun sweeps out equal areas during equal intervals of time.",
                ],
              ],
              dates: [
                "Kepler's laws appeared in 1609 and 1619, Newton's explanation in 1687",
                null,
              ],
            },
          },
          {
            key: "transfer",
            title: "Two pushes to a higher orbit",
            goal: "Describe how a spacecraft climbs to a higher orbit",
            minutes: 25,
            topics: {
              "Two pushes":
                "The first push raises the far side of the orbit. The second one, half a turn later, raises the near side.",
              "Hohmann transfer": "The name of this two push path between two circular orbits.",
            },
            blocks: [
              predict(
                "You want to reach a higher orbit, and higher orbits are slower. **Should you brake or speed up?**",
                "Speed up, twice. It sounds wrong, and that is what makes orbits fun.",
              ),
              text(
                "The usual way is the **Hohmann transfer**. The first push turns the circle into an ellipse that just reaches the higher orbit. At the top, a second push makes it a circle again. [[claim:two]]",
              ),
              visual(
                {
                  type: "geometry",
                  bounds: [-7, -5.5, 7, 5.5],
                  points: [
                    { key: "earth", label: "Earth", x: 0, y: 0, movable: false },
                    { key: "low", label: "First push", x: 2, y: 0, movable: false },
                    { key: "high", label: "Second push", x: -4.5, y: 0, movable: true },
                  ],
                  shapes: [
                    { kind: "circle", centre: "earth", through: "low" },
                    { kind: "circle", centre: "earth", through: "high" },
                    { kind: "segment", from: "low", to: "high" },
                  ],
                },
                "Drag the second push to choose another target. The pushes happen on opposite sides of the Earth.",
                "Two circles around the Earth. The first push is on the inner circle, the second on the opposite side of the outer one.",
              ),
              visual(
                {
                  type: "sequence",
                  actors: [
                    { key: "crew", label: "Spacecraft" },
                    { key: "orbit", label: "Its path" },
                  ],
                  messages: [
                    { from: "crew", to: "orbit", label: "First push", reply: false },
                    {
                      from: "orbit",
                      to: "crew",
                      label: "Ellipse, climbing and slowing",
                      reply: true,
                    },
                    { from: "crew", to: "orbit", label: "Second push at the top", reply: false },
                    { from: "orbit", to: "crew", label: "Higher circle", reply: true },
                  ],
                },
                "On the way up the spacecraft loses speed, like a ball thrown upwards. That is why the final speed is lower, although it pushed twice.",
                "The spacecraft pushes, its path becomes an ellipse. It pushes again at the top, and the path becomes a higher circle.",
              ),
              practice({
                kind: "short_answer",
                prompt: "What would happen without the second push?",
                data: { maxWords: 30 },
                answer: {
                  accepted: [
                    "It would stay on the ellipse and come back down to the height of the first push.",
                  ],
                },
                hints: [
                  "What shape is the path after the first push?",
                  "An ellipse is a closed path. Follow it past the top.",
                ],
                explanation:
                  "The ellipse touches both orbits. Without the second push, the craft falls back along it.",
              }),
              {
                type: "project",
                brief: "Plan a trip from 400 km to the orbit of weather satellites at 35,786 km.",
                checklist: [
                  "Calculate the speed of both circles",
                  "Draw both circles and the ellipse, with the two pushes",
                  "Explain to somebody why both pushes go forwards",
                ],
              },
              {
                type: "resource",
                sourceId: "hohmann",
                why: "The full calculation, with the size of each push.",
              },
            ],
            claims: {
              two: [
                "The Hohmann transfer needs two pushes",
                [
                  "hohmann",
                  "the first establishes the transfer orbit, and the second adjusts the orbit to match the target.",
                ],
              ],
            },
          },
        ],
      },
    ],
  });
