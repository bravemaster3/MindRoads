/**
 * Formulas for the plot visual. A small parser and an evaluator that walks the tree: no eval, no
 * property access, no names other than the ones listed here and the plot's own sliders.
 */
export type Expression =
  | { kind: "number"; value: number }
  | { kind: "name"; name: string }
  | { kind: "call"; name: string; argument: Expression }
  | { kind: "minus"; argument: Expression }
  | { kind: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: Expression; right: Expression };

const FUNCTIONS = new Map<string, (x: number) => number>([
  ["sin", Math.sin],
  ["cos", Math.cos],
  ["tan", Math.tan],
  ["asin", Math.asin],
  ["acos", Math.acos],
  ["atan", Math.atan],
  ["sqrt", Math.sqrt],
  ["abs", Math.abs],
  ["exp", Math.exp],
  ["ln", Math.log],
  ["log10", Math.log10],
]);
const CONSTANTS = new Map([
  ["pi", Math.PI],
  ["e", Math.E],
]);
export const isReservedName = (name: string) =>
  name === "x" || FUNCTIONS.has(name) || CONSTANTS.has(name);

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)|([a-z][a-z0-9_]*)|([-+*/^()]))/y;
const MAX_LENGTH = 200;

/** Throws an Error with a readable message. `names` are the sliders. */
export const parseExpression = (text: string, names: readonly string[] = []): Expression => {
  if (text.length > MAX_LENGTH) throw new Error("the formula is too long");
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  const source = text.trimEnd();
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`cannot read the formula at "${source.slice(at, at + 10)}"`);
    tokens.push((match[1] ?? match[2] ?? match[3])!);
  }
  let at = 0;
  const take = (...options: string[]) =>
    options.includes(tokens[at] ?? "") ? tokens[at++] : undefined;
  const sum = (): Expression => {
    let left = product();
    for (let op = take("+", "-"); op; op = take("+", "-"))
      left = { kind: "binary", op: op as "+", left, right: product() };
    return left;
  };
  const product = (): Expression => {
    let left = signed();
    for (let op = take("*", "/"); op; op = take("*", "/"))
      left = { kind: "binary", op: op as "*", left, right: signed() };
    return left;
  };
  // As in mathematics: -x^2 is -(x^2), and 2^3^2 is 2^(3^2).
  const signed = (): Expression =>
    take("-") ? { kind: "minus", argument: signed() } : take("+") ? signed() : power();
  const power = (): Expression => {
    const left = atom();
    return take("^") ? { kind: "binary", op: "^", left, right: signed() } : left;
  };
  const atom = (): Expression => {
    const token = tokens[at++];
    if (token === undefined) throw new Error("the formula ends too early");
    if (token === "(") {
      const inner = sum();
      if (!take(")")) throw new Error("a bracket is not closed");
      return inner;
    }
    if (/^[\d.]/.test(token)) return { kind: "number", value: Number(token) };
    if (FUNCTIONS.has(token)) {
      if (!take("(")) throw new Error(`${token} needs brackets`);
      const argument = sum();
      if (!take(")")) throw new Error("a bracket is not closed");
      return { kind: "call", name: token, argument };
    }
    if (token === "x" || CONSTANTS.has(token) || names.includes(token))
      return { kind: "name", name: token };
    throw new Error(`the formula cannot use "${token}" here`);
  };
  const result = sum();
  if (at < tokens.length) throw new Error(`the formula cannot use "${tokens[at]}" here`);
  return result;
};

/** NaN or infinite where the formula has no value, for example 1/x at 0. */
export const evaluate = (e: Expression, values: Readonly<Record<string, number>>): number => {
  switch (e.kind) {
    case "number":
      return e.value;
    case "name":
      return CONSTANTS.get(e.name) ?? (Object.hasOwn(values, e.name) ? values[e.name]! : NaN);
    case "call":
      return FUNCTIONS.get(e.name)!(evaluate(e.argument, values));
    case "minus":
      return -evaluate(e.argument, values);
    case "binary": {
      const [l, r] = [evaluate(e.left, values), evaluate(e.right, values)];
      if (e.op === "+") return l + r;
      if (e.op === "-") return l - r;
      if (e.op === "*") return l * r;
      if (e.op === "/") return l / r;
      return l ** r;
    }
  }
};
