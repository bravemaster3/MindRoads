import { plainSum } from "./sums.ts";

/**
 * In a course about health an invented sum is worse than none. A model asked for a calculation
 * made up "creatinine / age x 100", solved it twice in the same way, and called the result eGFR.
 * So a sum stays only with a formula that the course was given, or one that is a plain definition.
 */
const HEALTH =
  /medic|medec|médec|health|clinic|nurs|pharma|dentist|surg|anatom|patholog|physiolog|epidemiolog|psychiatr|veterinar|läkar|sjuksköt|infirmi|salud|gesundheit|pflege/i;
export const isAboutHealth = (about: string): boolean => HEALTH.test(about);

/** Definitions in one step, where a formula of its own would be hard to invent. */
const DEFINITIONS =
  /(?<![\p{L}\d])(?:NNT|NNH|ARR|RRR|ABI|BMI|PPV|NPV|Km|K_m|Vmax|V_\{?max\}?|anion ?gap|anjongap|sensitivit\p{L}*|specificit\p{L}*|spécificité)(?![\p{L}\d])/iu;
const DOSE = /(\d+(?:[.,]\d+)?)\s*(m?g|[µμ]g|ml|mmol|IE|IU|E)\s*\/\s*kg/gi;
const doses = (text: string) =>
  [...text.matchAll(DOSE)].map(([, n, unit]) => `${n!.replace(",", ".")} ${unit!.toLowerCase()}`);
const NUMBER = /\d+(?:\.\d+)?/g;

/** "6 / 3 = 2", or a rule in words such as "(creatinine / age) x 100". Not "120/80" or "mL/min". */
export const hasSum = (text: string): boolean => {
  const plain = plainSum(text);
  return (
    /[\d)]\s*[-+*/^]\s*[\d(][^=\n]*[=≈]\s*-?\d/.test(plain) ||
    /[\p{L}\d)]\s+[*/]\s+[\p{L}\d(]/u.test(plain) ||
    /[\p{L}\d)]\s*\*\s*[\d(]/u.test(plain)
  );
};

/** A formula that stands in what the course was given, with the same name and the same constants. */
const isGiven = (text: string, given: string): boolean => {
  const said = plainSum(text);
  const words = new Set(said.toLowerCase().match(/[\p{L}\d]+/gu));
  const numbers = new Set(said.match(NUMBER)?.map(Number));
  return plainSum(given)
    .split("\n")
    .some((line) =>
      [...line.matchAll(/([\p{L}\d]+)\s*=\s*([^=]+)/gu)].some(
        ([, name, rule]) =>
          /\p{L}/u.test(name!) &&
          /[\p{L}\d)]\s*[-+*/^]\s*[\p{L}\d(]/u.test(rule!) &&
          words.has(name!.toLowerCase()) &&
          (rule!.match(NUMBER) ?? [])
            .map(Number)
            .every((n) => n === 1 || n === 100 || numbers.has(n)),
      ),
    );
};

/** What to tell the model about a calculation that nothing supports. Empty when all is well. */
export const inventedSum = (text: string, given: string): string[] => {
  const known = new Set(doses(given));
  const mine = doses(text);
  if (mine.length > 0 && mine.every((x) => known.has(x))) return [];
  return mine.length === 0 && (DEFINITIONS.test(text) || isGiven(text, given))
    ? []
    : [
        "it calculates with a formula or numbers that nobody gave. Leave the calculation out, and ask for a finding, a diagnosis, a reason or the next step",
      ];
};
