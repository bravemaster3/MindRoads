import { build, explain, practice, predict, text, visual } from "./build.ts";

const wiki = "https://en.wikipedia.org/wiki/";

export const electronics = () =>
  build({
    slug: "electronics",
    title: "Sensors and electronics",
    summary:
      "From the first volt to a lamp that knows when it is evening. Read circuits, measure the world, and write the code between the two.",
    level: "intermediate",
    outcomes: [
      "Choose the resistors for a sensor and defend the choice with numbers",
      "Turn a raw reading into degrees or brightness",
      "Explain why a reading jumps, and calm it",
      "Build and program a small device that senses and reacts",
    ],
    assumedKnowledge: ["You can solve x = a / b", "You have seen a few lines of code before"],
    estimatedHours: 14,
    category: "technology",
    tags: ["electronics", "sensors", "microcontrollers", "programming"],
    sources: {
      ohm: ["Ohm's law", `${wiki}Ohm%27s_law`],
      divider: ["Voltage divider", `${wiki}Voltage_divider`],
      thermistor: ["Thermistor", `${wiki}Thermistor`],
      ldr: ["Photoresistor", `${wiki}Photoresistor`],
      adc: ["Analog-to-digital converter", `${wiki}Analog-to-digital_converter`],
      mcu: ["Microcontroller", `${wiki}Microcontroller`],
      pwm: ["Pulse-width modulation", `${wiki}Pulse-width_modulation`],
      i2c: ["I2C", `${wiki}I%C2%B2C`],
      average: ["Moving average", `${wiki}Moving_average`],
    },
    stages: [
      {
        title: "Read a circuit",
        steps: [
          {
            key: "ohm",
            title: "Voltage, current and resistance",
            goal: "Predict the current in a simple circuit",
            minutes: 25,
            topics: {
              Voltage:
                "The push between two points, in volts. It is always a difference: one point alone has no voltage.",
              Current: "How much charge flows each second, in amperes. Sensors use thousandths.",
              Resistance: "How strongly a part holds the current back, in ohms.",
              "Ohm's law": "$V = I \\cdot R$. Know two of them and you can work out the third.",
              "Protecting an LED":
                "An LED hardly limits its own current. A resistor in series does it instead.",
            },
            blocks: [
              predict(
                "You connect an LED straight to a strong 5 V supply, without a resistor. **What happens, and why?**",
                "It flashes once and dies. An LED does not hold the current back enough by itself, so far too much flows.",
              ),
              text(
                "Voltage pushes, resistance holds back, and current is what comes out of that fight. For many materials the rule is simple: twice the push, twice the current. [[claim:law]]\n\nThat gives **Ohm's law**, $V = I \\cdot R$. Not everything obeys it. An LED is the first exception you will meet. [[claim:exception]]",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "Voltage (V)",
                  yLabel: "Current (mA)",
                  x: [0, 5],
                  y: [0, 50],
                  curves: [{ label: "Current", formula: "1000 * x / r" }],
                  sliders: [
                    {
                      key: "r",
                      label: "Resistance (ohm)",
                      min: 100,
                      max: 1000,
                      step: 10,
                      value: 220,
                    },
                  ],
                },
                "Move the slider. More resistance makes the line flatter: the same push moves less.",
                "A straight line from zero. The larger the resistance, the flatter it is.",
              ),
              {
                type: "worked_example",
                problem:
                  "A red LED needs about 10 mA and keeps 2.0 V for itself. The supply gives 3.3 V. Which resistor?",
                parts: [
                  { text: "The resistor gets what is left: $3.3 - 2.0 = 1.3$ V.", hidden: false },
                  {
                    text: "The same 10 mA flows through both parts, so $I = 0.010$ A.",
                    hidden: false,
                  },
                  { text: "$R = V / I = 1.3 / 0.010 = 130$ ohm.", hidden: true },
                  { text: "Take the next common value above it: 150 ohm.", hidden: true },
                ],
              },
              practice({
                kind: "numeric",
                prompt:
                  "The same LED, 2.0 V and 10 mA, but now on a 5 V supply. Which resistance limits it to exactly 10 mA?",
                data: { unit: "ohm" },
                answer: { value: 300, tolerance: 1 },
                hints: [
                  "How much voltage is left for the resistor?",
                  "3 V are left. Write the current in amperes, not in milliamperes.",
                ],
                explanation: "$(5 - 2) / 0.010 = 300$ ohm.",
              }),
              explain(
                "Why does an LED need a resistor, although a light bulb does not?",
                "the LED does not limit its own current",
                "the resistor sets the current",
              ),
            ],
            claims: {
              law: [
                "In a conductor that follows Ohm's law, the current is proportional to the voltage",
                [
                  "ohm",
                  "the electric current flowing in a conductor is directly proportional to the voltage",
                ],
              ],
              exception: [
                "Some materials do not follow Ohm's law",
                ["ohm", "some materials do not obey Ohm's law; these are called non-ohmic"],
              ],
            },
          },
          {
            key: "divider",
            title: "The voltage divider",
            goal: "Turn a changing resistance into a changing voltage",
            minutes: 30,
            topics: {
              "Two resistors in series":
                "The same current runs through both, so each takes a share of the voltage that matches its resistance.",
              "The formula":
                "$V_{out} = V_{in} \\cdot R_2 / (R_1 + R_2)$, where $R_2$ is at the bottom.",
              "Loading it":
                "Whatever you connect to the output draws current and pulls the voltage down.",
            },
            blocks: [
              predict(
                "A small computer can measure voltage, but not resistance. Your sensor only changes its resistance. **How could one extra resistor solve that?**",
                "Put the two in series across the supply. They share the voltage, and when the sensor changes, its share changes too.",
              ),
              text(
                "Two resistors in a row split the voltage between them. Take the output from the point where they meet. [[claim:divide]]\n\nThis one idea stands behind most simple sensors: light, heat, pressure, bending.",
              ),
              visual(
                {
                  type: "illustration",
                  svg: `<svg viewBox="0 0 320 230"><g fill="none" stroke="var(--mr-ink)" stroke-width="2.5"><path d="M90 28V52M90 104V126M90 178V202M70 202H110M78 209H102M85 216H95M90 115H196"/><rect x="76" y="52" width="28" height="52" rx="4" stroke="var(--mr-line-1)" fill="var(--mr-line-1)" fill-opacity="0.18"/><rect x="76" y="126" width="28" height="52" rx="4" stroke="var(--mr-line-2)" fill="var(--mr-line-2)" fill-opacity="0.18"/></g><circle cx="90" cy="115" r="5"/><circle cx="200" cy="115" r="5" fill="var(--mr-line-3)"/><g font-size="15"><text x="104" y="26">supply, 3.3 V</text><text x="116" y="83">R1, on top</text><text x="116" y="158">R2, at the bottom</text><text x="212" y="120">output</text><text x="120" y="212">ground, 0 V</text></g></svg>`,
                },
                "The output sits between the two resistors.",
                "From top to bottom: 3.3 volt supply, resistor R1, a junction with the output, resistor R2, ground.",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "R2, at the bottom (kilo-ohm)",
                  yLabel: "Output (V)",
                  x: [0, 50],
                  y: [0, 3.5],
                  curves: [{ label: "Output", formula: "3.3 * x / (x + top)" }],
                  sliders: [
                    { key: "top", label: "R1 (kilo-ohm)", min: 1, max: 47, step: 1, value: 10 },
                  ],
                },
                "Steep means sensitive. The curve is steep around the point where both resistors are equal.",
                "The output rises quickly at first and then flattens towards 3.3 volt. A larger R1 moves the steep part to the right.",
              ),
              practice({
                kind: "numeric",
                prompt:
                  "R1 is 10 kilo-ohm, R2 is 15 kilo-ohm and the supply gives 5 V. What is the output?",
                data: { unit: "V" },
                answer: { value: 3, tolerance: 0.01 },
                hints: [
                  "Which share of the total resistance is at the bottom?",
                  "15 out of 25. Take that share of 5 V.",
                ],
                explanation: "$5 \\cdot 15 / 25 = 3$ V.",
              }),
              practice({
                kind: "choice",
                prompt:
                  "Your sensor swings between 5 and 20 kilo-ohm. Which fixed resistor gives a clearly changing output?",
                data: { options: ["100 ohm", "10 kilo-ohm", "1 mega-ohm"] },
                answer: { correct: [1] },
                hints: [
                  "What does the plot show when one resistor is far larger than the other?",
                  "Look for a value in the middle of the sensor's own range.",
                ],
                explanation:
                  "Near the middle of the range, the shares change most. With 100 ohm or 1 mega-ohm, one part always takes almost everything.",
              }),
              explain(
                "Explain to somebody who builds their first sensor why it needs a second resistor.",
                "the sensor changes resistance",
                "the computer measures voltage",
                "the pair shares the supply voltage",
              ),
            ],
            claims: {
              divide: [
                "A voltage divider gives a fraction of its input voltage, taken between two resistors in series",
                [
                  "divider",
                  "two resistors connected in series, with the input voltage applied across the resistor pair",
                ],
              ],
            },
          },
          {
            key: "bench",
            title: "Build without smoke",
            goal: "Set up a breadboard and find a fault with a meter",
            minutes: 40,
            needs: ["ohm"],
            topics: {
              Breadboard:
                "Holes in one short row are joined inside. The long side rails carry the supply.",
              "Short circuit":
                "A path with almost no resistance from supply to ground. A lot of current flows, and parts get hot.",
              Multimeter: "Measure voltage across a part, and current through it.",
            },
            blocks: [
              {
                type: "warning",
                body: "Work only with batteries or a USB supply, never with mains voltage. If something smells or gets hot, unplug first and think later.",
              },
              predict(
                "You want the voltage of one resistor. **Do you cut the circuit open, or touch it on both sides?**",
                "Touch both sides. Voltage is a difference between two points. Only current has to flow through the meter.",
              ),
              visual(
                {
                  type: "flow",
                  direction: "down",
                  nodes: [
                    {
                      key: "dead",
                      label: "Nothing works",
                      detail:
                        "Do not change parts at random. Each measurement cuts the search in half.",
                    },
                    {
                      key: "supply",
                      label: "Voltage at the supply rail?",
                      detail: "Meter on volts, black on ground, red on the rail.",
                    },
                    {
                      key: "feed",
                      label: "Check cable and rail",
                      detail: "Many long rails have a gap in the middle.",
                    },
                    { key: "part", label: "Voltage across the part?" },
                    {
                      key: "wire",
                      label: "Look for a wrong row",
                      detail: "The most common fault: a leg one hole too far.",
                    },
                    {
                      key: "swap",
                      label: "Turn or replace the part",
                      detail: "LEDs and many sensors only work one way round.",
                    },
                  ],
                  edges: [
                    { from: "dead", to: "supply" },
                    { from: "supply", to: "feed", label: "no" },
                    { from: "supply", to: "part", label: "yes" },
                    { from: "part", to: "wire", label: "no" },
                    { from: "part", to: "swap", label: "yes" },
                  ],
                },
                "Choose a box to see how to do that check.",
                "Fault finding: first the supply, then the voltage across the part. No voltage means a wiring fault. Voltage but no function means the part.",
              ),
              practice({
                kind: "do_it_offline",
                prompt:
                  "Build the LED circuit from the first step, then break it on purpose and find the fault.",
                data: {
                  checklist: [
                    "LED and resistor in series, supply still unplugged",
                    "Check each row, then plug it in",
                    "Measure the voltage across the resistor and across the LED",
                    "Ask somebody to move one wire, and find it with the meter",
                  ],
                },
                answer: {
                  successLooksLike: "The two voltages add up to the voltage of the supply.",
                },
                hints: [
                  "Dark? Turn the LED around: the longer leg goes towards the plus side.",
                  "The meter shows zero? Is it set to volts, and the red cable in the volt socket?",
                ],
                explanation:
                  "Parts in series share the supply. If the sum is wrong, a connection is bad.",
              }),
            ],
          },
        ],
      },
      {
        title: "Measure the world",
        steps: [
          {
            key: "heat",
            title: "Temperature with a thermistor",
            goal: "Turn the resistance of a thermistor into degrees",
            minutes: 35,
            needs: ["divider", "bench"],
            topics: {
              "NTC and PTC": "With NTC, the resistance falls as it warms. With PTC, it rises.",
              "The B value": "One number from the data sheet that says how steep the curve is.",
              "Self-heating": "The measuring current warms the sensor a little. Keep it small.",
            },
            blocks: [
              predict(
                "Every resistor changes a little with temperature, and engineers fight it. **Who would want that effect as strong as possible?**",
                "Whoever wants to measure temperature. A thermistor is a resistor made to do exactly what others avoid.",
              ),
              text(
                "In an NTC thermistor, warmth shakes electrons free, and the resistance falls. [[claim:ntc]]\n\nThe curve is far from straight. Near its working point, one formula fits well: $R = R_0 \\cdot e^{B (1/T - 1/T_0)}$. Here $T$ is in **kelvin**, and forgetting that is the classic mistake.",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "Temperature (°C)",
                  yLabel: "Resistance (kilo-ohm)",
                  x: [0, 80],
                  y: [0, 40],
                  curves: [
                    {
                      label: "10 kilo-ohm at 25 °C",
                      formula: "10 * exp(b * (1 / (x + 273.15) - 1 / 298.15))",
                    },
                  ],
                  sliders: [
                    { key: "b", label: "B value", min: 3000, max: 4500, step: 50, value: 3950 },
                  ],
                },
                "All curves meet at 25 °C and 10 kilo-ohm. The B value only decides how steep they are.",
                "The resistance falls steeply when it is cold and slowly when it is warm.",
              ),
              visual(
                {
                  type: "code",
                  language: "python",
                  source: `from math import log\n\nR0, T0, B = 10_000, 298.15, 3950\n\ndef celsius(ohms):\n    """The formula above, solved for the temperature."""\n    kelvin = 1 / (1 / T0 + log(ohms / R0) / B)\n    return kelvin - 273.15\n\nprint(round(celsius(10_000), 1))  # 25.0\n`,
                },
                "The way back: from ohms to degrees.",
                "Python code that computes the temperature in degrees Celsius from the resistance.",
              ),
              practice({
                kind: "choice",
                prompt:
                  "The NTC sits at the bottom of the divider, a 10 kilo-ohm resistor on top. It gets warmer. What does the output do?",
                data: { options: ["It rises", "It falls", "It stays the same"] },
                answer: { correct: [1] },
                hints: [
                  "What happens to the resistance of an NTC?",
                  "The bottom part gets smaller. What happens to its share of the voltage?",
                ],
                explanation:
                  "Warmer means less resistance at the bottom, so a smaller share and a lower output.",
              }),
              explain(
                'Why can you not simply say "so many ohms per degree" for a thermistor?',
                "the curve is not a straight line",
                "it is steeper when cold",
              ),
            ],
            claims: {
              ntc: [
                "The resistance of an NTC thermistor falls as the temperature rises",
                ["thermistor", "resistance decreases as temperature rises"],
              ],
            },
          },
          {
            key: "light",
            title: "Light with a photoresistor",
            goal: "Choose the resistor that makes evening visible",
            minutes: 25,
            needs: ["divider", "bench"],
            topics: {
              "Dark and bright": "Megaohms in the dark, a few hundred ohms in strong light.",
              "Slow by nature":
                "It needs some milliseconds to react. Fine for evening, too slow for data.",
            },
            blocks: [
              predict(
                "A photoresistor goes from a few hundred ohms in sunlight to megaohms at night. **Which light level should decide your fixed resistor?**",
                "The one you care about. For a lamp that switches on at dusk, dusk belongs in the steep part of the curve.",
              ),
              text(
                "More light, less resistance. The range is enormous. [[claim:range]]\n\nNo single resistor covers all of it. Measure the sensor at the moment you want to detect, then use about that value as its partner. It also reacts slowly. [[claim:slow]]",
              ),
              visual(
                {
                  type: "compare_table",
                  columns: ["Where", "Sensor, for example", "Output with 10 kilo-ohm below"],
                  rows: [
                    ["Night", "1000 kilo-ohm", "0.03 V"],
                    ["Dusk", "10 kilo-ohm", "1.65 V"],
                    ["Office", "2 kilo-ohm", "2.75 V"],
                    ["Sun", "0.3 kilo-ohm", "3.20 V"],
                  ],
                },
                "The sensor is on top here, so more light gives a higher output. Your sensor will have its own values.",
                "Output at 3.3 volt supply: 0.03 volt at night, 1.65 at dusk, 2.75 in an office and 3.20 in the sun.",
              ),
              practice({
                kind: "numeric",
                prompt:
                  "Your sensor shows 30 kilo-ohm at dusk. It is on top, with 10 kilo-ohm below, at 3.3 V. What is the output at dusk?",
                data: { unit: "V" },
                answer: { value: 0.825, tolerance: 0.01 },
                hints: [
                  "It is the divider again. Which part is at the bottom?",
                  "The bottom has 10 out of 40 kilo-ohm.",
                ],
                explanation: "$3.3 \\cdot 10 / 40 = 0.825$ V.",
              }),
              explain(
                "Why does a sensor for starlight need another partner resistor than one for sunlight?",
                "the resistance range is enormous",
                "the divider is sensitive near equal resistors",
              ),
            ],
            claims: {
              range: [
                "A photoresistor ranges from several megaohms in the dark to a few hundred ohms in light",
                [
                  "ldr",
                  "In the dark, a photoresistor can have a resistance as high as several megaohms (MΩ)",
                ],
              ],
              slow: [
                "A photoresistor reacts to light with a delay of around 10 milliseconds",
                [
                  "ldr",
                  "a certain degree of latency between exposure to light and the subsequent decrease in resistance",
                ],
              ],
            },
          },
          {
            key: "adc",
            title: "From volts to numbers",
            goal: "Work out what a raw reading means",
            minutes: 30,
            needs: ["divider"],
            topics: {
              Resolution: "How many steps there are. 10 bits give 1024 steps, 12 bits give 4096.",
              "Sampling rate": "How often it looks. Too rarely, and fast changes stay invisible.",
              Reference:
                "The voltage that counts as full scale. If it drifts, every reading drifts.",
            },
            blocks: [
              predict(
                "A 10 bit converter knows 1024 different numbers. It measures from 0 to 3.3 V. **What is the smallest change it can see?**",
                "About 3 thousandths of a volt: 3.3 V shared among 1024 steps.",
              ),
              text(
                "An **analog to digital converter** rounds a smooth voltage to the nearest step. That rounding is a small error you cannot avoid. [[claim:round]]\n\nIt also looks only now and then. What happens between two looks is lost. [[claim:sample]]",
              ),
              visual(
                {
                  type: "mindmap",
                  nodes: [
                    { key: "adc", label: "A good reading" },
                    {
                      key: "fine",
                      label: "Fine enough",
                      parent: "adc",
                      detail:
                        "Full scale divided by the number of steps is the smallest visible change.",
                    },
                    {
                      key: "bits",
                      label: "More bits",
                      parent: "fine",
                      detail:
                        "Each extra bit doubles the number of steps. It does not remove noise.",
                    },
                    {
                      key: "range",
                      label: "Use the whole range",
                      parent: "fine",
                      detail:
                        "A signal that only moves by 0.1 V uses few of the steps. Choose the divider well first.",
                    },
                    {
                      key: "often",
                      label: "Often enough",
                      parent: "adc",
                      detail: "More than twice as fast as the fastest change you care about.",
                    },
                    { key: "true", label: "True", parent: "adc" },
                    {
                      key: "ref",
                      label: "Steady reference",
                      parent: "true",
                      detail:
                        "The converter compares with this voltage. A shaky supply makes shaky readings.",
                    },
                  ],
                },
                "Choose a branch to see what it means.",
                "A good reading is fine enough, taken often enough, and true. Bits and range make it fine, a steady reference makes it true.",
              ),
              visual(
                {
                  type: "formula",
                  tex: "V = V_{ref} \\cdot \\frac{\\text{reading}}{2^{\\text{bits}}}",
                },
                "From the raw number back to volts.",
                "Voltage equals the reference times the reading divided by two to the power of the bits.",
              ),
              practice({
                kind: "numeric",
                prompt:
                  "A 12 bit converter with a 3.3 V reference gives 1241. Which voltage is that?",
                data: { unit: "V" },
                answer: { value: 1, tolerance: 0.01 },
                hints: ["How many steps does it have?", "Calculate $3.3 \\cdot 1241 / 4096$."],
                explanation: "$3.3 \\cdot 1241 / 4096 = 1.00$ V.",
              }),
              explain(
                "Why does a converter with more bits not always give a better measurement?",
                "noise stays",
                "the reference must be steady",
                "the signal must use the range",
              ),
            ],
            claims: {
              round: [
                "Converting to numbers always adds a small rounding error",
                ["adc", "it necessarily introduces a small amount of quantization error"],
              ],
              sample: [
                "A converter measures at intervals, not all the time",
                ["adc", "an ADC does the conversion periodically, sampling the input"],
              ],
            },
          },
        ],
      },
      {
        title: "Make it think",
        steps: [
          {
            key: "code",
            title: "Read a sensor in code",
            goal: "Write a loop that measures and decides",
            minutes: 45,
            needs: ["heat", "light", "adc"],
            topics: {
              Microcontroller:
                "A whole small computer on one chip, with pins that touch the outside world.",
              "The loop": "Read, decide, act, wait. Then again, as long as there is power.",
              "Two thresholds":
                "Switch on below one value, and off only above a higher one. That stops the flicker.",
            },
            blocks: [
              predict(
                "Your lamp switches on when the reading falls below 500. At dusk it sits around 500. **What will the lamp do?**",
                "It flickers. The reading trembles around the limit, so the decision changes many times a second.",
              ),
              text(
                "A **microcontroller** is a small computer on one chip. [[claim:chip]] Its program is usually one endless loop.\n\nThe cure for the flicker is to use two limits instead of one. The gap between them is called **hysteresis**.",
              ),
              visual(
                {
                  type: "code",
                  language: "python",
                  source: `from machine import ADC, Pin\nfrom time import sleep\n\nsensor = ADC(26)\nlamp = Pin(15, Pin.OUT)\non = False\n\nwhile True:\n    volts = 3.3 * sensor.read_u16() / 65535\n    if volts < 1.4:\n        on = True\n    elif volts > 1.8:\n        on = False\n    # Between the two limits, nothing changes.\n    lamp.value(on)\n    sleep(0.1)\n`,
                },
                "MicroPython on a Raspberry Pi Pico. Between 1.4 V and 1.8 V, the lamp stays as it is.",
                "A loop reads the sensor, switches the lamp on below 1.4 volt and off above 1.8 volt, then waits a tenth of a second.",
              ),
              practice({
                kind: "choice",
                prompt: "The lamp is on and the reading is 1.6 V. What does the program do?",
                data: { options: ["Switch it off", "Leave it on", "Switch it off and on again"] },
                answer: { correct: [1] },
                hints: [
                  "Which of the two conditions is true at 1.6?",
                  "Neither is true. So what is `on` afterwards?",
                ],
                explanation:
                  "1.6 lies between the limits. Neither line runs, so the lamp keeps its state.",
              }),
              practice({
                kind: "do_it_offline",
                prompt: "Run the loop with your own sensor, and print the reading.",
                data: {
                  checklist: [
                    "Print the volts ten times a second",
                    "Cover the sensor with your hand, and note both values",
                    "Set the two limits between them",
                  ],
                },
                answer: { successLooksLike: "The lamp follows your hand, without any flicker." },
                hints: [
                  "It works the wrong way round? Then the sensor is at the bottom instead of on top.",
                  "Always the same number? Check that the middle of the divider reaches the right pin.",
                ],
                explanation: "The limits belong to your room, not to the example.",
              }),
              explain("What is hysteresis good for?", "two limits", "no flicker near one limit"),
            ],
            claims: {
              chip: [
                "A microcontroller is a small computer on a single chip",
                ["mcu", "is a small computer on a single integrated circuit"],
              ],
            },
          },
          {
            key: "noise",
            title: "Calm a nervous reading",
            goal: "Smooth a signal and know the price",
            minutes: 30,
            needs: ["code"],
            topics: {
              Noise: "Small random jumps in every measurement.",
              "Moving average": "The mean of the last few readings.",
              Lag: "A smoothed value arrives late. More calm costs more delay.",
            },
            blocks: [
              predict(
                "You average the last 50 readings, and the curve is beautifully smooth. **What did you lose?**",
                "Speed. A sudden change now shows only slowly, because 49 old readings still vote.",
              ),
              text(
                "A **moving average** hides the short jumps and keeps the long trend. [[claim:smooth]] The price is that it runs behind. [[claim:lag]]",
              ),
              visual(
                {
                  type: "code",
                  language: "python",
                  source: `from collections import deque\n\nlast = deque((), 8)\n\ndef calm(reading):\n    last.append(reading)\n    return sum(last) / len(last)\n`,
                },
                "Eight readings. The oldest one drops out by itself.",
                "Python code that keeps the last eight readings and returns their mean.",
              ),
              practice({
                kind: "choice",
                prompt: "Which task can bear the most smoothing?",
                data: {
                  options: [
                    "A knob that sets the volume",
                    "The temperature of a room",
                    "A sensor that notices a fall",
                  ],
                },
                answer: { correct: [1] },
                hints: [
                  "In which of them does a delay hurt least?",
                  "How fast can each of these really change?",
                ],
                explanation: "A room changes over minutes, so a delay of seconds costs nothing.",
              }),
              explain(
                "How do you decide how many readings to average?",
                "more readings are calmer",
                "more readings are slower",
                "it depends on how fast the signal changes",
              ),
            ],
            claims: {
              smooth: [
                "A moving average smooths short fluctuations and shows the trend",
                [
                  "average",
                  "to smooth out short-term fluctuations and highlight longer-term trends",
                ],
              ],
              lag: [
                "A simple moving average runs behind the newest value",
                [
                  "average",
                  "a simple moving average lags behind the latest datum by half the sample width",
                ],
              ],
            },
          },
          {
            key: "pwm",
            title: "Dim and drive",
            goal: "Control brightness with a pin that only knows on and off",
            minutes: 30,
            needs: ["code"],
            topics: {
              "Duty cycle": "The share of the time that the pin is on.",
              Frequency: "How often it repeats. Fast enough, and the eye sees only the average.",
              "Use a transistor":
                "A pin gives very little current. Motors and strips need a switch in between.",
            },
            blocks: [
              predict(
                "A pin can only be on or off. **How can a lamp glow at half brightness?**",
                "Switch it so fast that nobody sees it, and leave it on half of the time.",
              ),
              text(
                "This is **pulse width modulation**. What counts is the average. [[claim:mean]] The switching has to be faster than the lamp, the motor or your eye can follow.",
              ),
              visual(
                {
                  type: "plot",
                  xLabel: "Time (milliseconds)",
                  yLabel: "Pin (V)",
                  x: [0, 5],
                  y: [0, 4],
                  curves: [
                    {
                      label: "The pin",
                      formula:
                        "3.3 * (0.5 + 0.5 * sin(6.2832 * x) / sqrt(sin(6.2832 * x)^2 + 0.0001))",
                    },
                    { label: "What the lamp feels", formula: "1.65 + 0 * x" },
                  ],
                  sliders: [],
                },
                "On half of the time at 3.3 V feels like 1.65 V.",
                "The pin jumps between 0 and 3.3 volt every half millisecond. The average is a flat line at 1.65 volt.",
              ),
              {
                type: "warning",
                body: "Never connect a motor directly to a pin. It draws far more current than the chip can give. Use a transistor and a diode that catches the voltage peak.",
              },
              practice({
                kind: "numeric",
                prompt:
                  "A 5 V pin is on for 30% of the time. Which average voltage does the lamp feel?",
                data: { unit: "V" },
                answer: { value: 1.5, tolerance: 0.01 },
                hints: ["What would it be at 100%, and at 50%?", "Take 30% of 5 V."],
                explanation: "$5 \\cdot 0.30 = 1.5$ V.",
              }),
              explain(
                "Why does a lamp that is switched very fast look dim instead of flickering?",
                "the eye only sees the average",
                "the switching is fast",
              ),
            ],
            claims: {
              mean: [
                "Fast switching controls the average voltage that reaches the load",
                [
                  "pwm",
                  "PWM is useful for controlling the average power or amplitude delivered by an electrical signal",
                ],
              ],
            },
          },
          {
            key: "bus",
            title: "Many sensors, two wires",
            goal: "Follow a conversation on an I2C bus",
            minutes: 35,
            needs: ["code"],
            topics: {
              "Clock and data": "One wire sets the beat, the other carries the bits.",
              Address: "Each device has a number, so only one of them answers.",
              "Pull-up resistors":
                "Devices only pull the wires down. Resistors bring them back up.",
            },
            blocks: [
              predict(
                "Ten sensors share the same two wires. **How does only the right one answer?**",
                "The controller first sends an address. Everybody listens, and only the device with that number replies.",
              ),
              text(
                "**I2C** is a common way to connect small sensors that already contain their own converter. Addresses usually have 7 bits. [[claim:address]]",
              ),
              visual(
                {
                  type: "sequence",
                  actors: [
                    { key: "chip", label: "Your chip" },
                    { key: "sensor", label: "Sensor 0x76" },
                  ],
                  messages: [
                    {
                      from: "chip",
                      to: "sensor",
                      label: "0x76, are you there? I want to write",
                      reply: false,
                    },
                    { from: "sensor", to: "chip", label: "Yes", reply: true },
                    { from: "chip", to: "sensor", label: "Go to register 0xFA", reply: false },
                    { from: "sensor", to: "chip", label: "Yes", reply: true },
                    { from: "chip", to: "sensor", label: "0x76, now I want to read", reply: false },
                    { from: "sensor", to: "chip", label: "Here is the temperature", reply: true },
                  ],
                },
                "Every byte gets an answer. Silence means a wrong address or a loose wire.",
                "The chip calls the address, names a register, then calls again to read. The sensor confirms each time and sends the value.",
              ),
              practice({
                kind: "choice",
                prompt:
                  "Two identical sensors with the same fixed address share the bus. What happens?",
                data: {
                  options: [
                    "Both answer at once and the data is garbled",
                    "The nearer one wins",
                    "The bus gives one a new address",
                  ],
                },
                answer: { correct: [0] },
                hints: [
                  "What does a device do when it hears its own number?",
                  "Both hear it. Who then stays silent?",
                ],
                explanation:
                  "Both answer. Use the address pin that many sensors have, or a second bus.",
              }),
              explain(
                "Why do two wires suffice for many sensors?",
                "every device has an address",
                "one clock for all",
              ),
            ],
            claims: {
              address: [
                "The standard I2C address has 7 bits",
                ["i2c", "The I2C reference design has a 7-bit address space"],
              ],
            },
          },
        ],
      },
      {
        title: "Build something real",
        steps: [
          {
            key: "lamp",
            title: "A lamp that knows the evening",
            goal: "Combine sensing, deciding and dimming in one device",
            minutes: 120,
            needs: ["noise", "pwm"],
            topics: {
              "The plan":
                "Sensor, converter, average, two limits, dimmer. Build and test one at a time.",
              "Test in parts":
                "Print the value after every stage. The first strange number is where the fault is.",
              "Make it yours": "Add temperature, a second sensor, or a slow sunrise.",
            },
            blocks: [
              predict(
                "The finished lamp shines on its own sensor. **What will happen on the first evening?**",
                "It switches on, sees light, switches off, sees darkness, and so on. The gap between the two limits must be wider than the lamp's own light.",
              ),
              visual(
                {
                  type: "concept_map",
                  nodes: [
                    {
                      key: "light",
                      label: "Light",
                      detail:
                        "The world. It changes slowly at dusk, and suddenly when somebody walks past.",
                    },
                    {
                      key: "divider",
                      label: "Divider",
                      detail: "Photoresistor on top, 10 kilo-ohm below. More light, more volts.",
                    },
                    {
                      key: "adc",
                      label: "Converter",
                      detail: "Volts become a number, many times a second.",
                    },
                    {
                      key: "calm",
                      label: "Average",
                      detail: "Takes out the trembling, and somebody walking past.",
                    },
                    {
                      key: "decide",
                      label: "Two limits",
                      detail: "Wide enough that the lamp does not see itself.",
                    },
                    {
                      key: "pwm",
                      label: "Dimmer",
                      detail: "Fades in over a few seconds instead of snapping on.",
                    },
                    { key: "lamp", label: "Lamp" },
                  ],
                  edges: [
                    { from: "light", to: "divider" },
                    { from: "divider", to: "adc", label: "volts" },
                    { from: "adc", to: "calm", label: "numbers" },
                    { from: "calm", to: "decide" },
                    { from: "decide", to: "pwm", label: "on or off" },
                    { from: "pwm", to: "lamp" },
                  ],
                },
                "Choose a box to see its job. Each one is a step you have already done.",
                "Light goes through the divider, the converter, the average, the two limits and the dimmer to the lamp.",
              ),
              {
                type: "project",
                brief:
                  "Build the lamp. Get each stage right before you add the next one, and **write down one value per stage**.",
                checklist: [
                  "The printed volts change smoothly from bright to dark",
                  "The lamp comes on at the light level you chose",
                  "It does not flicker, even when it shines on its own sensor",
                  "It fades in instead of snapping on",
                ],
              },
              explain(
                "Follow the light through your device, from the window to the lamp.",
                "resistance becomes voltage",
                "voltage becomes a number",
                "the program decides",
                "the pin switches fast to dim",
              ),
            ],
          },
        ],
      },
    ],
  });
