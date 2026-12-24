import type { Visual } from "@mindroads/format";

/**
 * One function per drawing library. Each takes a validated spec, never raw library input, and
 * draws into an element. Libraries load on demand. Nothing here may use the network.
 */
export interface DrawContext {
  element: HTMLElement;
  dark: boolean;
  altText: string;
  /** Unique and safe to use as an element id. */
  id: string;
}
type Spec<T extends Visual["type"]> = Extract<Visual, { type: T }>;
type Cleanup = () => void;

const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--mr-${name}`).trim();

export const formula = async (v: Spec<"formula">, { element }: DrawContext): Promise<Cleanup> => {
  const [{ default: katex }] = await Promise.all([
    import("katex"),
    import("katex/dist/katex.min.css"),
  ]);
  katex.render(v.tex, element, {
    displayMode: true,
    throwOnError: true,
    trust: false,
    maxSize: 20,
    maxExpand: 200,
  });
  return () => element.replaceChildren();
};

/** Mermaid reads "#name;" as a character code, so every special character becomes one. */
const mermaidText = (text: string) =>
  `"${text.replace(/[^\p{L}\p{M}\p{N} ]/gu, (c) => `#${c.codePointAt(0)};`)}"`;

export const sequenceSource = (v: Spec<"sequence">): string =>
  [
    "sequenceDiagram",
    ...v.actors.map((a) => `participant a_${a.key} as ${mermaidText(a.label).slice(1, -1)}`),
    ...v.messages.map(
      (m) =>
        `a_${m.from}${m.reply ? "-->>" : "->>"}a_${m.to}: ${mermaidText(m.label).slice(1, -1)}`,
    ),
  ].join("\n");

const mermaidSvg = async (source: string, ctx: DrawContext): Promise<Cleanup> => {
  const [{ default: mermaid }, { default: purify }] = await Promise.all([
    import("mermaid"),
    import("dompurify"),
  ]);
  const [ink, surface, sunken, border] = [css("ink"), css("surface"), css("sunken"), css("line-1")];
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    themeVariables: {
      darkMode: ctx.dark,
      background: surface,
      primaryColor: sunken,
      primaryTextColor: ink,
      primaryBorderColor: border,
      lineColor: css("ink-soft"),
      edgeLabelBackground: surface,
      actorBkg: sunken,
      actorBorder: border,
      actorTextColor: ink,
      actorLineColor: css("rule"),
      signalColor: ink,
      signalTextColor: ink,
    },
    sequence: { mirrorActors: false, wrap: true },
  });
  const { svg } = await mermaid.render(`mermaid-${ctx.id}`, source);
  ctx.element.innerHTML = purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ["style"],
    FORBID_TAGS: ["foreignObject", "a", "image"],
  });
  // Wide drawings scroll inside their frame instead of shrinking until nobody can read them.
  const drawn = ctx.element.querySelector("svg");
  const natural = drawn?.viewBox.baseVal.width ?? 0;
  if (drawn) drawn.style.minWidth = `${Math.round(natural * 0.8)}px`;
  drawn?.setAttribute("aria-hidden", "true");
  ctx.element.className = "mr-scroll";
  // The keyboard must reach what can be scrolled.
  ctx.element.tabIndex = 0;
  ctx.element.setAttribute("role", "group");
  ctx.element.setAttribute("aria-label", ctx.altText);
  return () => ctx.element.replaceChildren();
};
export const sequence = (v: Spec<"sequence">, ctx: DrawContext) =>
  mermaidSvg(sequenceSource(v), ctx);

export const chart = async (v: Spec<"chart">, { element }: DrawContext): Promise<Cleanup> => {
  const [vega, lite, { expressionInterpreter }] = await Promise.all([
    import("vega"),
    import("vega-lite"),
    import("vega-interpreter"),
  ]);
  const [ink, rule, line] = [css("ink"), css("rule"), css("line-1")];
  const { spec } = lite.compile({
    width: "container",
    height: 220,
    background: "transparent",
    autosize: { type: "fit", contains: "padding" },
    data: { values: v.points },
    mark: { type: v.mark, color: line, ...(v.mark === "line" ? { point: true } : {}) },
    encoding: {
      x: {
        field: "x",
        type: typeof v.points[0]?.x === "number" && v.mark !== "bar" ? "quantitative" : "nominal",
        sort: null,
        title: v.xLabel,
      },
      y: { field: "y", type: "quantitative", title: v.yLabel },
    },
    config: {
      font: "inherit",
      view: { stroke: null },
      axis: {
        labelColor: ink,
        titleColor: ink,
        gridOpacity: 0.3,
        gridColor: rule,
        labelFontSize: 13,
        titleFontSize: 13,
      },
    },
  });
  const refuse = () => Promise.reject(new Error("charts cannot load data"));
  const view = new vega.View(vega.parse(spec, undefined, { ast: true }), {
    // Walks the expression tree instead of building functions, so no eval is needed.
    expr: expressionInterpreter,
    loader: { load: refuse, sanitize: refuse, http: refuse, file: refuse },
    renderer: "svg",
    container: element,
    hover: false,
  });
  await view.runAsync();
  return () => view.finalize();
};

export const geometry = async (v: Spec<"geometry">, ctx: DrawContext): Promise<Cleanup> => {
  const { default: JXG } = await import("jsxgraph");
  ctx.element.id = `board-${ctx.id}`;
  // The package does not export its stylesheet. These are the rules the board needs.
  ctx.element.style.cssText = "aspect-ratio:4/3;position:relative;overflow:hidden";
  // "internal" draws labels as SVG text. The default writes them as HTML.
  JXG.Options.text.display = "internal";
  const [left, bottom, right, top] = v.bounds;
  const board = JXG.JSXGraph.initBoard(ctx.element.id, {
    boundingbox: [left, top, right, bottom],
    keepaspectratio: true,
    axis: false,
    showCopyright: false,
    showNavigation: false,
  });
  const [ink, line] = [css("ink"), css("line-1")];
  const points = new Map(
    v.points.map((p) => [
      p.key,
      board.create("point", [p.x, p.y], {
        name: p.label,
        fixed: !p.movable,
        color: p.movable ? css("accent") : ink,
        label: { strokeColor: ink, fontSize: 15, parse: false },
      }),
    ]),
  );
  const at = (key: string) => points.get(key)!;
  const look = { strokeColor: line, strokeWidth: 2 };
  for (const s of v.shapes) {
    if (s.kind === "circle") board.create("circle", [at(s.centre), at(s.through)], look);
    else if (s.kind === "polygon")
      board.create("polygon", s.corners.map(at), {
        fillColor: line,
        fillOpacity: 0.15,
        borders: look,
      });
    else board.create(s.kind, [at(s.from), at(s.to)], look);
  }
  return () => JXG.JSXGraph.freeBoard(board);
};

export const molecule = async (v: Spec<"molecule">, ctx: DrawContext): Promise<Cleanup> => {
  const { default: Smiles } = await import("smiles-drawer");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.style.cssText = "display:block;width:100%;max-width:360px;margin:auto";
  ctx.element.replaceChildren(svg);
  await new Promise<void>((resolve, reject) => {
    Smiles.parse(
      v.smiles,
      (tree: unknown) => {
        try {
          const drawer = new Smiles.SvgDrawer({ width: 360, height: 240, padding: 16 });
          drawer.draw(tree, svg, ctx.dark ? "dark" : "light");
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      },
      (error: unknown) => reject(new Error(String(error))),
    );
  });
  return () => ctx.element.replaceChildren();
};

const LANGUAGES = {
  python: () => import("shiki/langs/python.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  // Shiki knows these other names itself.
  sh: () => import("shiki/langs/bash.mjs"),
  shell: () => import("shiki/langs/bash.mjs"),
  js: () => import("shiki/langs/javascript.mjs"),
  ts: () => import("shiki/langs/typescript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  dockerfile: () => import("shiki/langs/docker.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  lua: () => import("shiki/langs/lua.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  r: () => import("shiki/langs/r.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
};

const CODE_LOOK = "overflow-x:auto;padding:16px;border-radius:8px;margin:0";
export const code = async (v: Spec<"code">, ctx: DrawContext): Promise<Cleanup> => {
  const language = LANGUAGES[v.language as keyof typeof LANGUAGES] as
    (typeof LANGUAGES)["python"] | undefined;
  if (!language) {
    const pre = document.createElement("pre");
    pre.textContent = v.source;
    // It scrolls sideways, so the keyboard has to reach it.
    pre.tabIndex = 0;
    pre.style.cssText = CODE_LOOK;
    ctx.element.replaceChildren(pre);
    return () => ctx.element.replaceChildren();
  }
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
  ]);
  const theme = ctx.dark ? "github-dark-high-contrast" : "github-light-high-contrast";
  const highlighter = await createHighlighterCore({
    themes: [
      ctx.dark
        ? import("shiki/themes/github-dark-high-contrast.mjs")
        : import("shiki/themes/github-light-high-contrast.mjs"),
    ],
    langs: [language()],
    // Plain JavaScript, because WebAssembly would need a weaker content security policy.
    engine: createJavaScriptRegexEngine(),
  });
  // Shiki escapes the source and only adds its own spans.
  ctx.element.innerHTML = highlighter.codeToHtml(v.source, { lang: v.language, theme });
  const pre = ctx.element.querySelector("pre");
  if (pre) pre.style.cssText += `;${CODE_LOOK}`;
  highlighter.dispose();
  return () => ctx.element.replaceChildren();
};

export const placeMap = async (v: Spec<"map">, ctx: DrawContext): Promise<Cleanup> => {
  const [maplibre, { default: workerUrl }] = await Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]);
  maplibre.setWorkerUrl(workerUrl);
  ctx.element.style.height = "260px";
  const meridians = Array.from({ length: 36 }, (_, i) => -180 + i * 10);
  const line = (coordinates: [number, number][]) => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates },
  });
  const lon = v.places.map((p) => p.lon);
  const lat = v.places.map((p) => p.lat);
  const map = new maplibre.Map({
    container: ctx.element,
    attributionControl: false,
    interactive: false,
    fadeDuration: 0,
    bounds: [
      [Math.min(...lon), Math.min(...lat)],
      [Math.max(...lon), Math.max(...lat)],
    ],
    fitBoundsOptions: { padding: 60, maxZoom: 6 },
    style: {
      version: 8,
      sources: {
        grid: {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: [
              ...meridians.map((x) =>
                line([
                  [x, -85],
                  [x, 85],
                ]),
              ),
              ...Array.from({ length: 17 }, (_, i) =>
                line([
                  [-180, -80 + i * 10],
                  [180, -80 + i * 10],
                ]),
              ),
            ],
          },
        },
      },
      layers: [
        { id: "sea", type: "background", paint: { "background-color": css("sunken") } },
        {
          id: "grid",
          type: "line",
          source: "grid",
          paint: { "line-color": css("rule"), "line-width": 1 },
        },
      ],
    },
  });
  for (const place of v.places) {
    const label = document.createElement("span");
    label.textContent = place.label;
    label.style.cssText =
      "background:var(--mr-surface);color:var(--mr-ink);border:2px solid var(--mr-line-1);border-radius:4px;padding:0 6px;font-size:14px";
    new maplibre.Marker({ element: label }).setLngLat([place.lon, place.lat]).addTo(map);
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the map did not load in time")), 15_000);
    map.once("load", () => (clearTimeout(timer), resolve()));
    map.on("error", (e) => (clearTimeout(timer), reject(new Error(e.error.message))));
  });
  return () => map.remove();
};

export interface Tune {
  cleanup: Cleanup;
  play: (onEnd: () => void) => Promise<{ seconds: number; notes: number }>;
  stop: () => void;
}

interface NoteEvent {
  cmd: string;
  pitch?: number;
  start?: number;
  duration?: number;
}

/**
 * Notation by abcjs, sound by a plain Web Audio tone. The abcjs player downloads its piano
 * samples from a public website, which breaks offline use, so it is not used.
 */
export const music = async (v: Spec<"music">, { element }: DrawContext): Promise<Tune> => {
  const { default: abcjs } = await import("abcjs");
  const [tune] = abcjs.renderAbc(element, v.abc, {
    // As wide as its frame, with as many bars per line as stay readable.
    staffwidth: Math.max(240, element.clientWidth - 24),
    wrap: { minSpacing: 1.6, maxSpacing: 2.8, preferredMeasuresPerLine: 4 },
    responsive: "resize",
    foregroundColor: css("ink"),
    paddingleft: 0,
    paddingright: 0,
  });
  if (!tune || !element.querySelector("svg")) throw new Error("the notation could not be read");
  let audio: AudioContext | null = null;
  const stop = () => {
    void audio?.close();
    audio = null;
  };
  return {
    cleanup: () => {
      stop();
      element.replaceChildren();
    },
    stop,
    play: async (onEnd) => {
      stop();
      const context = new AudioContext();
      audio = context;
      await context.resume();
      const { tracks } = tune.setUpAudio({}) as unknown as { tracks: NoteEvent[][] };
      const whole = tune.millisecondsPerMeasure() / 1000 / tune.getBarLength();
      const from = context.currentTime + 0.1;
      let end = 0;
      let notes = 0;
      for (const event of tracks.flat()) {
        if (event.cmd !== "note" || event.pitch === undefined) continue;
        const start = (event.start ?? 0) * whole;
        const length = Math.max(0.05, (event.duration ?? 0) * whole);
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.type = "triangle";
        tone.frequency.value = 440 * 2 ** ((event.pitch - 69) / 12);
        volume.gain.setValueAtTime(0, from + start);
        volume.gain.linearRampToValueAtTime(0.25, from + start + 0.015);
        volume.gain.exponentialRampToValueAtTime(0.001, from + start + length);
        tone.connect(volume).connect(context.destination);
        tone.start(from + start);
        tone.stop(from + start + length);
        end = Math.max(end, start + length);
        notes += 1;
        tone.onended = () => {
          notes -= 1;
          if (notes === 0 && audio === context) onEnd();
        };
      }
      return { seconds: end, notes };
    },
  };
};
