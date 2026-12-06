export type StepKind = "weigh" | "melt" | "heat" | "cool" | "add" | "blend" | "whip" | "ph" | "pour" | "fill" | "set" | "store" | "step";

/**
 * The picture for a written step, from its wording. Checked in order, so "Weigh … then heat the water"
 * is a weighing step and "stir in the preservative below 45 °C" is an adding step, not a cooling one.
 */
const RULES: [StepKind, RegExp][] = [
  ["ph", /\bph\b/i],
  ["fill", /\bfill jars|\bspoon (or pipe )?into|\binto jars|\bjar (only|once)/i],
  ["weigh", /\b(re)?weigh/i],
  ["whip", /\bwhip/i],
  ["blend", /stick blender|\bblend|emulsif(y|ier into)/i],
  ["add", /\bstir in\b|\badd (the )?(vitamin|essential|preservative|fragrance)/i],
  ["pour", /\bpour\b/i],
  ["set", /undisturbed|fully set|\bharden|\bcure\b/i],
  ["cool", /off the heat and let it cool|let it cool, stirring/i],
  ["heat", /heat the (distilled )?water/i],
  ["melt", /\bmelt|\bheat\b/i],
  ["cool", /\bcool|\bchill|\bfridge|water bath/i],
  ["store", /date the batch|\blabel|\bstore\b/i],
];

export function stepKind(text: string): StepKind {
  for (const [kind, pattern] of RULES) if (pattern.test(text)) return kind;
  return "step";
}

export const STEP_TITLES: Record<StepKind, string> = {
  weigh: "Weigh",
  melt: "Melt",
  heat: "Heat the water",
  cool: "Cool",
  add: "Stir in",
  blend: "Blend",
  whip: "Whip",
  ph: "Check pH",
  pour: "Pour",
  fill: "Fill the jars",
  set: "Let it set",
  store: "Date and store",
  step: "Step",
};
