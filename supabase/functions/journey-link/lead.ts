// The bearer link proves access to a Journey, never to the paid plan.
// Rebuild the only allowed wire shape even after the private SQL projection.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";

const names = [
  "Cellular Hydration", "Systemic Detoxification", "Electrobiology Regulation",
  "The Living Diet", "Functional Training", "Holistic Recovery", "G.I. Renovation",
  "Hormonal Balancing", "Neural Repatterning", "Momentum Regimens",
  "Mentality Realignment", "Wise Budgeting",
];

function exact(value: unknown, keys: string): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === keys;
}

function safeStep(step: unknown): step is string {
  if (typeof step !== "string" || !step || step !== step.trim() || step.length > 600) return false;
  const text = step.normalize("NFKC");
  if (/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text) || /(?:https?:\/\/|www\.|data:|javascript:|\]\()/i.test(text)) return false;
  const folded = text.replace(/\s+/g, " ");
  if (folded.includes(" · ") || /(?:^|\s)(?:\(?\d{1,2}[.)]|[-*•])\s/.test(text)) return false;
  return !/\b(?:days?[\s\u2010-\u2015-]*\d+|(?:40|forty)[\s\u2010-\u2015-]*days?|build the base|continue and review|daily tracker|revitalization plan|founder.only review notes|source answers|whole person snapshot|related answers used in this review)\b/i.test(folded);
}

export function leadReport(value: unknown) {
  if (!exact(value, "drivers") || !Array.isArray(value.drivers) || value.drivers.length !== names.length) return null;
  const drivers = [];
  for (const [index, driver] of names.entries()) {
    const row = value.drivers[index];
    if (!exact(row, "driver,steps") || row.driver !== driver || !Array.isArray(row.steps) ||
      row.steps.length < 1 || row.steps.length > 3) return null;
    const steps: string[] = [];
    const seen = new Set<string>();
    for (const step of row.steps) {
      if (!safeStep(step)) return null;
      const key = step.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) return null;
      seen.add(key);
      steps.push(step);
    }
    drivers.push({ driver, steps });
  }
  return { available: true, drivers };
}

export async function readLeadReport(
  admin: SupabaseClient, hash: string, link: { contact_id: string; journey_id: string },
) {
  try {
    const { data, error } = await admin.rpc("journey_lead_roadmap", {
      p_token_hash: hash, p_contact_id: link.contact_id, p_journey_id: link.journey_id,
    });
    return error ? null : leadReport(data);
  } catch {
    // No fallback to a file, a message, an earlier release or a private draft.
    return null;
  }
}
