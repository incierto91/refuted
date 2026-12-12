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
  if (input.flawType === "replication" && input.status === "verified") return "baseline_replicated";
  if ((input.flawType === "robustness" || input.flawType === "identification") && input.status === "verified") return "fragile";
  if ((input.flawType === "data_error" || input.flawType === "arithmetic") && input.status === "verified") return "computational_error";
  return "other";
}

export function findingLabel(locale: Locale, kind: ReturnType<typeof findingClass>, survived: number): string {
  const en = {
    computational_error: "Coding Error Reproduced",
    fragile: "Fragile — Magnitude Shifted",
    baseline_replicated: "Withstood Replication (For Now)",
    data_unavailable: "Data Unavailable",
    survived: `Survived ${survived} Red-Team Attacks`,
    nonrepro: "Non-Reproducible",
    refuted: "Refuted",
    historical: "Historical record · literature cited",
    retracted: "Retracted by publisher",
    other: "Recorded",
  };
  const es = {
    computational_error: "Error de código reproducido",
    fragile: "Frágil — magnitud alterada",
    baseline_replicated: "Resiste la réplica (por ahora)",
    data_unavailable: "Datos no disponibles",
    survived: `Sobrevivió ${survived} ataques`,
    nonrepro: "No reproducible",
    refuted: "Refutado",
    historical: "Registro histórico · literatura citada",
    retracted: "Retractado por la revista",
    other: "Registrado",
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
