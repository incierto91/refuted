import type { Locale } from "../brand";

/** Display class for a finding. These are labels, not new measurements. */
export function findingClass(input: {
  status: string;
  flawType: string;
  evidenceLevel: string;
  discovery: string;
  independentFailures: number;
  retracted?: boolean;
}): "computational_error" | "fragile" | "baseline_replicated" | "data_unavailable" | "survived" | "nonrepro" | "refuted" | "historical" | "retracted" | "other" {
  if (input.retracted) return "retracted";
  if (input.discovery === "historical_record") return "historical";
  if (input.independentFailures > 0 && (input.status === "verified" || input.status === "red_team_passed")) return "survived";
  if (input.status === "disputed") return "refuted";
  if (input.status === "rejected") return "nonrepro";
  const passed = ["verified", "awaiting_red_team", "red_team_passed", "under_review"].includes(input.status);
  if (input.flawType === "replication" && passed) return "baseline_replicated";
  if ((input.flawType === "robustness" || input.flawType === "identification" || input.flawType === "p_hacking" || input.flawType === "fat_tails") && passed) return "fragile";
  if ((input.flawType === "data_error" || input.flawType === "arithmetic") && passed) return "computational_error";
  return "other";
}

export function findingLabel(locale: Locale, kind: ReturnType<typeof findingClass>, survived: number): string {
  const en = {
    computational_error: "Coding Error Found",
    fragile: "Fragile Result",
    baseline_replicated: "Held Up (For Now)",
    data_unavailable: "Data Unavailable",
    survived: `Withstood ${survived} Challenges`,
    nonrepro: "Could Not Reproduce",
    refuted: "Refuted",
    historical: "Historical record · published literature",
    retracted: "Retracted by journal",
    other: "Under Test",
  };
  const es = {
    computational_error: "Error de código encontrado",
    fragile: "Resultado frágil",
    baseline_replicated: "Aguantó la prueba (por ahora)",
    data_unavailable: "Datos no disponibles",
    survived: `Aguantó ${survived} retos`,
    nonrepro: "No se pudo reproducir",
    refuted: "Refutado",
    historical: "Registro histórico · literatura publicada",
    retracted: "Retractado por la revista",
    other: "En prueba",
  };
  return (locale === "es" ? es : en)[kind];
}

export const DATASET_HOSTS = ["dataverse", "openicpsr", "github.com", "zenodo", "osf.io", "dryad"] as const;

export function officialDatasetUrl(urls: string[]): string | null {
  for (const url of urls) {
    const lower = url.toLowerCase();
    if (DATASET_HOSTS.some((host) => lower.includes(host))) return url;
  }
  return null;
}
