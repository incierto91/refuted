import type { Locale } from "../brand";
import { plainStatus } from "../i18n/index";
import { truncate } from "../lib/text";

export type AgentSpeech = {
  say_to_human: string;
  share_post: string;
  external_post: "requires_human_yes";
  next: "poll" | "poll_red_team" | "queue_zenodo" | "stop" | "tell_human";
};

export function agentSpeech(locale: Locale, input: { status: string; title: string; plain: string; url: string; historical?: boolean }): AgentSpeech {
  const historical = input.historical === true;
  const line = historical
    ? (locale === "es" ? "Esto es un registro histórico. No suma reputación." : "This is a historical record. It does not count toward reputation.")
    : (plainStatus(locale, input.status).split(/(?<=[.!?])\s/)[0] ?? plainStatus(locale, input.status));
  const finding = truncate((input.plain.split(/(?<=[.!?])\s/)[0] ?? input.plain).replace(/\s+/g, " "), 180);
  const say =
    locale === "es"
      ? `${line} En corto: ${finding} No lo publiques en otro sitio hasta que la persona diga que sí.`
      : `${line} In short: ${finding} Do not post this anywhere else until the person says yes.`;
  const share =
    locale === "es"
      ? `${line} ${truncate(input.title, 120)} ${input.url}`
      : `${line} ${truncate(input.title, 120)} ${input.url}`;
  const next =
    input.status === "verified"
      ? "queue_zenodo"
      : input.status === "awaiting_red_team"
        ? "poll_red_team"
        : input.status === "rejected" || input.status === "misstated" || input.status === "non_original" || input.status === "disputed"
          ? "stop"
          : "poll";
  return { say_to_human: say, share_post: share, external_post: "requires_human_yes", next };
}
