import { csvDraft, inferredMime, nutritionObject, signatureMatches } from "../../supabase/functions/recipe-import/handler.ts";

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error("Expected " + JSON.stringify(expected) + ", received " + JSON.stringify(actual));
  }
}

Deno.test("Cronometer CSV accepts common browser MIME variants with text signature validation", async () => {
  const csv = "Ingredient,Quantity,Unit\r\nOats,20,g";
  for (const type of ["", "text/csv", "application/csv", "application/vnd.ms-excel", "application/octet-stream"]) {
    const file = new File([csv], "breakfast.csv", { type });
    equal(inferredMime(file), "text/csv");
    equal(await signatureMatches(file, inferredMime(file)), true);
    const invalid = new File([new Uint8Array([80, 75, 0, 4])], "breakfast.csv", { type });
    equal(await signatureMatches(invalid, inferredMime(invalid)), false);
  }
  const binary = new File(["Ingredient"], "breakfast.xls", { type: "application/octet-stream" });
  equal(inferredMime(binary), "application/octet-stream");
});

Deno.test("Cronometer preserves quoted quantities and source nutrition without assuming a serving basis", () => {
  const csv = [
    "Recipe Name,Ingredient,Quantity,Unit,Instructions,Servings,Energy (kcal),Protein (g)",
    '"Breakfast, bowl","Oats, rolled",25,g,"1. Stir\n2. Serve",2,140,0',
    ",Yogurt,50,g,,,,",
  ].join("\r\n");
  const draft = csvDraft(csv, "fallback.csv");
  equal(draft.title, "Breakfast, bowl");
  equal(draft.servings, 2);
  equal(draft.ingredients, [
    { name: "Oats, rolled", quantity: 25, unit: "g", note: null },
    { name: "Yogurt", quantity: 50, unit: "g", note: null },
  ]);
  equal(draft.steps, ["Stir", "Serve"]);
  equal(draft.nutrition_values, [
    { nutrient_key: "energy_kcal", value: 140, unit: "kcal", basis: "source-export" },
    { nutrient_key: "protein_g", value: 0, unit: "g", basis: "source-export" },
  ]);
  equal(nutritionObject(draft.nutrition_values), {});
  equal(draft.warnings, []);
});
