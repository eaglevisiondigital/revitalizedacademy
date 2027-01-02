(() => {
  "use strict";

  // Only public product data is cached. Search terms stay on this device.
  let catalog, available = [];
  const words = value => value.normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) || [];
  const validText = value => typeof value === "string" && value.trim().length > 0;
  const positive = n => Number.isFinite(n) && n > 0;
  function index(rows) {
    const ids = new Set();
    return rows.map(row => {
      const { id, brand, name, category, aliases = [], source, nutrition } = row;
      if (![brand, name, category, row.serving_unit, source].every(validText) ||
          typeof id !== "string" || !/^https:\/\//.test(source) || !/^[a-z0-9-]{1,60}$/.test(id) || ids.has(id) ||
          brand.length + name.length + 3 > 120 || !positive(row.serving_size) ||
          !positive(row.grams_per_serving) || !Array.isArray(aliases) || !aliases.every(validText) ||
          !nutrition || !Object.keys(nutrition).length ||
          !Object.entries(nutrition).every(([key, n]) =>
            /^[a-z][a-z0-9_]+$/.test(key) && Number.isFinite(n) && n >= 0)) {
        throw Error("Check the supplement labels.");
      }
      ids.add(id);
      const terms = words([brand, name, category, ...aliases, "supplements"].join(" "));
      return { label: { ...row, supplement: true }, terms };
    });
  }

  async function load() {
    const response = await fetch("/data/supplements.json", { credentials: "omit", cache: "no-cache", signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw Error("Supplement labels are unavailable.");
    available = index(await response.json());
  }

  function find(query) {
    const parts = words(query);
    if (!parts.length && query.trim()) return [];
    return available.filter(({ terms }) =>
      parts.every(part => terms.some(term => term.startsWith(part) || term + "s" === part))
    ).map(item => item.label);
  }

  async function search(query) {
    catalog ??= load().catch(error => { catalog = undefined; throw error; });
    await catalog;
    return find(query);
  }

  function summary(row, { includeCalories = true } = {}) {
    const values = [["energy_kcal", "kcal"], ["protein_g", "g protein"],
      ["carbohydrate_g", "g carbs"], ["fat_g", "g fat"], ["fiber_g", "g fiber"], ["sodium_mg", "mg sodium"]];
    return [row.serving_size + " " + row.serving_unit + " (" + row.grams_per_serving + " g)",
      ...values.filter(([key]) => (includeCalories || key !== "energy_kcal") && Number.isFinite(row.nutrition[key]))
        .map(([key, unit]) => row.nutrition[key] + " " + unit)].join(" · ");
  }
  window.RVASupplements = { search, find, summary };
})();
