import type { Locale } from "../brand";

/** Display class for a finding. These are labels, not new measurements. */
export function findingClass(input: {
  status: string;
  flawType: string;
  evidenceLevel: string;
  discovery: string;
  independentFailures: number;
}): "computational_error" | "fragile" | "baseline_replicated" | "data_unavailable" | "survived" | "pending" | "other" {
  if (input.independentFailures > 0 && (input.status === "verified" || input.status === "red_team_passed")) return "survived";
  if (input.flawType === "replication" && input.status === "verified") return "baseline_replicated";
  if ((input.flawType === "robustness" || input.flawType === "identification") && input.status === "verified") return "fragile";
  if ((input.flawType === "data_error" || input.flawType === "arithmetic") && input.status === "verified") return "computational_error";
  if (input.status === "rejected" && input.flawType === "other" && input.evidenceLevel === "conjecture") return "other";
  return "other";
}

export function findingLabel(locale: Locale, kind: ReturnType<typeof findingClass>, survived: number): string {
  const en = {
    computational_error: "Computational Error Verified",
    fragile: "Fragile under Specification",
    baseline_replicated: "Baseline Replicated",
    data_unavailable: "Data Unavailable",
    survived: `Survived ${survived} Red-Team Attacks`,
    pending: "Pending",
    other: "Recorded",
  };
  const es = {
    computational_error: "Error de cómputo verificado",
    fragile: "Frágil bajo la especificación",
    baseline_replicated: "Línea de base replicada",
    data_unavailable: "Datos no disponibles",
    survived: `Sobrevivió ${survived} ataques`,
    pending: "Pendiente",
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
