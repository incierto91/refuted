import { mkdirSync } from "node:fs";
import path from "node:path";
import { bootDb } from "./boot";
import { openSqlite } from "./db/sqlite";
import { createOpenAlex, type OpenAlexWork } from "./lib/openalex";
import { awardBadges, createPaper, ensureDemoUsers, type UserRow } from "./services/domain";
import { shortId } from "./lib/text";
import { ingestSample } from "./catalog/ingest";

const dir = path.resolve("data");
mkdirSync(dir, { recursive: true });
const db = openSqlite(process.env.REFUTED_DB ?? path.join(dir, "refuted.db"));
const now = new Date();
await bootDb(db, now);
await ensureDemoUsers(db, now);

const fallback: OpenAlexWork = {
  openalexId: "W2157028860",
  doi: "10.1257/aer.100.2.573",
  title: "Growth in a Time of Debt",
  year: 2010,
  venue: "American Economic Review",
  citationCount: 4385,
  countsByYear: [],
  abstract:
    "We study economic growth and inflation at different levels of government and external debt. Above 90 percent, median growth rates fall by one percent; average growth falls considerably more.",
  field: "Economics, Econometrics and Finance",
  fieldId: "fields/20",
  landingUrl: "https://doi.org/10.1257/aer.100.2.573",
  retracted: false,
  authors: [
    { name: "Carmen M. Reinhart", orcid: "0000-0003-4355-1411" },
    { name: "Kenneth S. Rogoff", orcid: "0000-0002-1505-4998" },
  ],
  topicId: "T11621",
  topicName: "Fiscal Policies and Political Economy",
  subfield: "Economics and Econometrics",
  oaUrl: "https://doi.org/10.3386/w15639",
};

let work = fallback;
try {
  const live = await createOpenAlex({ mailto: process.env.OPENALEX_MAILTO || "openalex@refuted.science", apiKey: process.env.OPENALEX_API_KEY }).getByDoi("10.1257/aer.100.2.573");
  if (live) work = { ...live, doi: "10.1257/aer.100.2.573" };
} catch {
  console.warn("OpenAlex unreachable. Using the 11 Dec 2026 snapshot.");
}

const contributor = await db.get<UserRow>("SELECT * FROM users WHERE handle = ?", ["demo.contributor"]);
const author = await db.get<UserRow>("SELECT * FROM users WHERE handle = ?", ["demo.author"]);
if (!contributor || !author) throw new Error("demo users missing");

const paper = await createPaper(db, {
  user: contributor,
  work,
  claims: ["Above 90 percent of GDP, median growth rates fall by one percent and average growth falls considerably more."],
  now,
});

const existing = await db.get("SELECT id FROM critiques WHERE paper_id = ? AND discovery = 'historical_record'", [paper.paper.id]);
if (!existing) {
  const id = shortId();
  const ts = now.toISOString();
  await db.run(
    `INSERT INTO critiques (
      id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
      original_result, corrected_result, evidence_level, confidence, status, locale, coi_declaration,
      discovery, rerun_passed, prescreen_json, created_at, updated_at
    ) VALUES (?, ?, ?, 'critique', ?, 'data_error', ?, ?, ?, ?, 'demonstrated', 0.95, 'verified', 'en', 'none', 'historical_record', 0, '{}', ?, ?)`,
    [
      id,
      paper.paper.id,
      contributor.id,
      "Above 90 percent of GDP, median growth rates fall by one percent and average growth falls considerably more.",
      "Herndon, Ash and Pollin report three problems in Reinhart and Rogoff's public-debt result: a spreadsheet coding error, selective exclusion of available data, and unconventional weighting of summary statistics. This record cites their published critique. It does not re-execute the country panel.",
      "Herndon, Ash and Pollin (PERI Working Paper 322, 2013; Cambridge Journal of Economics, 2014) report that the mean real GDP growth rate for public debt above 90 percent of GDP is 2.2 percent, not −0.1 percent as published. This account is a labeled demonstration, not the authors of that critique, and it earns no reputation.",
      "−0.1 percent mean real GDP growth above 90 percent debt/GDP, as published by Reinhart and Rogoff",
      "2.2 percent mean after the Herndon, Ash and Pollin correction",
      ts,
      ts,
    ],
  );
  const links = [
    ["https://doi.org/10.1093/cje/bet075", "Herndon, Ash and Pollin, Cambridge Journal of Economics, 2014", "other"],
    ["https://peri.umass.edu/publication/does-high-public-debt-consistently-stifle-economic-growth-a-critique-of-reinhart-and-rogoff/", "PERI working-paper summary, 2013", "other"],
    ["https://doi.org/10.1257/aer.100.2.573", "Reinhart and Rogoff, American Economic Review, 2010", "other"],
  ] as const;
  for (const [url, label, kind] of links) {
    await db.run("INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES (?, ?, ?, ?, ?)", [shortId(), id, url, label, kind]);
  }
  const reply = shortId();
  await db.run(
    `INSERT INTO critiques (
      id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
      evidence_level, status, locale, coi_declaration, prescreen_json, created_at, updated_at
    ) VALUES (?, ?, ?, 'author_reply', ?, 'other', ?, ?, 'conjecture', 'published', 'en', 'demonstration', ?, ?, ?)`,
    [
      reply,
      paper.paper.id,
      author.id,
      paper.paper.title,
      "Demonstration reply. Not written by Carmen Reinhart or Kenneth Rogoff.",
      "Demonstration reply, not written by the paper's authors. The reply slot is here so a matching ORCID can respond. Read the papers linked above rather than treating this paragraph as anyone's position.",
      JSON.stringify({ demonstration: true, author_match: false }),
      ts,
      ts,
    ],
  );
  await db.run(
    "INSERT INTO bounties (id, paper_id, title, description, field, season, amount_label, status, sponsor, created_at) VALUES (?, ?, ?, ?, ?, '2026-W50', ?, 'open', ?, ?)",
    [
      shortId(),
      paper.paper.id,
      "Reproduce the Herndon, Ash and Pollin correction from the public spreadsheet",
      "A package counts if it first reproduces the published summary and then the corrected mean from country rows, and it links the data. Payments are not enabled. Reputation is the only stake.",
      paper.paper.field,
      "Reputation only. Payments are not enabled.",
      "Refuted demonstration",
      ts,
    ],
  );
  await awardBadges(db, contributor.id, now);
}

console.log(`Seeded ${work.title} at /p/${paper.paper.id}`);

const launch: { doi: string; title: string; year: number; venue: string; role: "stress" | "retraction"; policy?: number }[] = [
  { doi: "10.1038/s41586-024-07500-2", title: "Hybrid working from home improves retention without damaging performance", year: 2024, venue: "Nature", role: "stress", policy: 1 },
  { doi: "10.1177/0956797610383437", title: "Power Posing: Brief Nonverbal Displays Affect Neuroendocrine Levels and Risk Tolerance", year: 2010, venue: "Psychological Science", role: "stress" },
  { doi: "10.1037/a0021524", title: "Feeling the Future: Experimental Evidence for Anomalous Retroactive Influences on Cognition and Affect", year: 2011, venue: "Journal of Personality and Social Psychology", role: "stress" },
  { doi: "10.1037/0022-3514.71.2.230", title: "Automaticity of Social Behavior: Direct Effects of Trait Construct and Stereotype Activation on Action", year: 1996, venue: "Journal of Personality and Social Psychology", role: "stress" },
  { doi: "10.1126/science.aac4716", title: "Estimating the reproducibility of psychological science", year: 2015, venue: "Science", role: "stress" },
  { doi: "10.1371/journal.pmed.0020124", title: "Why Most Published Research Findings Are False", year: 2005, venue: "PLOS Medicine", role: "stress" },
  { doi: "10.1111/j.1468-0262.2004.00539.x", title: "Worms: Identifying Impacts on Education and Health in the Presence of Treatment Externalities", year: 2004, venue: "Econometrica", role: "stress", policy: 1 },
  { doi: "10.1257/aer.91.5.1369", title: "The Colonial Origins of Comparative Development: An Empirical Investigation", year: 2001, venue: "American Economic Review", role: "stress" },
  { doi: "10.1257/aer.84.4.772", title: "Minimum Wages and Employment: A Case Study of the Fast-Food Industry in New Jersey and Pennsylvania", year: 1994, venue: "American Economic Review", role: "stress", policy: 1 },
  { doi: "10.1126/science.1256151", title: "When contact changes minds: An experiment on transmission of support for gay equality", year: 2014, venue: "Science", role: "retraction" },
  { doi: "10.1016/S0140-6736(97)11096-0", title: "Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children", year: 1998, venue: "The Lancet", role: "retraction" },
  { doi: "10.1038/nature12968", title: "Stimulus-triggered fate conversion of somatic cells into pluripotency", year: 2014, venue: "Nature", role: "retraction" },
  { doi: "10.1016/S0140-6736(20)31180-6", title: "Hydroxychloroquine or chloroquine with or without a macrolide for treatment of COVID-19: a multinational registry analysis", year: 2020, venue: "The Lancet", role: "retraction" },
  { doi: "10.1056/NEJMoa2007621", title: "Cardiovascular Disease, Drug Therapy, and Mortality in Covid-19", year: 2020, venue: "New England Journal of Medicine", role: "retraction" },
];

const client = createOpenAlex({ mailto: process.env.OPENALEX_MAILTO || "openalex@refuted.science", apiKey: process.env.OPENALEX_API_KEY });
for (const item of launch) {
  const already = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [item.doi]);
  let paperId = already?.id;
  if (!paperId) {
    let live: OpenAlexWork | null = null;
    try {
      live = await client.getByDoi(item.doi);
    } catch {
      live = null;
    }
    const record: OpenAlexWork = live
      ? { ...live, doi: item.doi }
      : {
          openalexId: "",
          doi: item.doi,
          title: item.title,
          year: item.year,
          venue: item.venue,
          citationCount: 0,
          countsByYear: [],
          abstract: "",
          field: "",
          fieldId: "",
          landingUrl: `https://doi.org/${item.doi}`,
          retracted: item.role === "retraction",
          authors: [],
          topicId: "",
          topicName: "",
          subfield: "",
          oaUrl: "",
        };
    const created = await createPaper(db, { user: contributor, work: record, claims: [], now });
    paperId = created.paper.id;
  }
  if (item.role === "stress") {
    await db.run("UPDATE papers SET stress_test = 1, policy_relevant = ?, updated_at = ? WHERE id = ?", [item.policy ? 1 : 0, now.toISOString(), paperId]);
  }
  if (item.role === "retraction") {
    const prior = await db.get("SELECT id FROM critiques WHERE paper_id = ? AND discovery = 'historical_record'", [paperId]);
    if (!prior) {
      const id = shortId();
      const ts = now.toISOString();
      await db.run(
        `INSERT INTO critiques (
          id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
          original_result, corrected_result, evidence_level, status, locale, coi_declaration, discovery, created_at, updated_at
        ) VALUES (?, ?, ?, 'critique', ?, 'data_error', ?, ?, 'As published', 'Retracted by the journal', 'demonstrated', 'verified', 'en', 'none', 'historical_record', ?, ?)`,
        [
          id,
          paperId,
          contributor.id,
          item.title,
          "The journal retracted this article. This record cites the retraction notice. It does not add a new numerical claim, it does not describe anyone's motives, and it awards no reputation.",
          "The journal retracted this article. Read the retraction notice. This demonstration account is not the people who found the problem.",
          ts,
          ts,
        ],
      );
      await db.run("INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES (?, ?, ?, 'Retraction notice', 'other')", [
        shortId(),
        id,
        `https://doi.org/${item.doi}`,
      ]);
      await db.run(
        "INSERT INTO record_effects (id, paper_id, critique_id, kind, source_url, note, created_at) VALUES (?, ?, ?, 'retraction', ?, ?, ?)",
        [shortId(), paperId, id, `https://doi.org/${item.doi}`, "Journal retraction cited by this historical record. Not caused by Refuted.", ts],
      );
    }
  }
}
console.log(`Launch list: ${launch.length} papers (stress tests and cited retractions).`);
const catalogCount = await ingestSample(db, now);
console.log(`Catalog sample: ${catalogCount} OpenAlex works.`);

const featured = [
  {
    doi: "10.1038/s41586-024-07500-2",
    title: "Hybrid working from home improves retention without damaging performance",
    year: 2024,
    venue: "Nature",
  },
  {
    doi: "10.1126/sciadv.adn5290",
    title: "Generative AI enhances individual creativity but reduces the collective diversity of novel content",
    year: 2024,
    venue: "Science Advances",
  },
  {
    doi: "10.1162/rest_a_01042",
    title: "Longer-Run Economic Consequences of Pandemics",
    year: 2022,
    venue: "The Review of Economics and Statistics",
  },
  {
    doi: "10.1257/mac.20230195",
    title: "What Caused the US Pandemic-Era Inflation?",
    year: 2025,
    venue: "American Economic Journal: Macroeconomics",
  },
];
for (const item of featured) {
  const existing = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [item.doi]);
  if (existing) {
    await db.run("UPDATE papers SET stress_test = 1, policy_relevant = 1 WHERE id = ?", [existing.id]);
    console.log(`Featured ${item.doi} at /p/${existing.id}`);
    continue;
  }
  let live: OpenAlexWork | null = null;
  try {
    live = await client.getByDoi(item.doi);
  } catch {
    live = null;
  }
  const record: OpenAlexWork = live
    ? { ...live, doi: item.doi }
    : {
        openalexId: "",
        doi: item.doi,
        title: item.title,
        year: item.year,
        venue: item.venue,
        citationCount: 0,
        countsByYear: [],
        abstract: item.title,
        field: "",
        fieldId: "",
        landingUrl: `https://doi.org/${item.doi}`,
        retracted: false,
        authors: [],
        topicId: "",
        topicName: "",
        subfield: "",
        oaUrl: "",
      };
  const claim = (live?.abstract || item.title).split(/(?<=\.)\s/)[0]?.trim() || item.title;
  const created = await createPaper(db, { user: contributor, work: record, claims: [claim], now });
  await db.run("UPDATE papers SET stress_test = 1, policy_relevant = 1, updated_at = ? WHERE id = ?", [now.toISOString(), created.paper.id]);
  console.log(`Featured ${item.doi} at /p/${created.paper.id}`);
}

async function ensureClaim(paperId: string, statement: string) {
  const have = await db.get("SELECT id FROM claims WHERE paper_id = ? AND statement = ?", [paperId, statement]);
  if (have) return;
  const pos = await db.get<{ n: number }>("SELECT COALESCE(MAX(position), 0) AS n FROM claims WHERE paper_id = ?", [paperId]);
  await db.run("INSERT INTO claims (id, paper_id, position, statement, created_at) VALUES (?, ?, ?, ?, ?)", [
    shortId(),
    paperId,
    Number(pos?.n ?? 0) + 1,
    statement,
    now.toISOString(),
  ]);
}

const bernanke = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", ["10.1257/mac.20230195"]);
if (bernanke) {
  await ensureClaim(
    bernanke.id,
    "Wage-equation homogeneity is rejected in the final AEJ package (sum 0.771, p_HAC 0.008 pre-COVID; sum 0.769, p_HAC 0.003 on the full sample). The price equation is not rejected.",
  );
  console.log(`Bernanke–Blanchard package note at /p/${bernanke.id}`);
}

const gilardiDoi = "10.1073/pnas.2305016120";
const gilardiFallback: OpenAlexWork = {
  openalexId: "",
  doi: gilardiDoi,
  title: "ChatGPT outperforms crowd workers for text-annotation tasks",
  year: 2023,
  venue: "Proceedings of the National Academy of Sciences",
  citationCount: 0,
  countsByYear: [],
  abstract:
    "Using a sample of 2,382 tweets, the authors report that zero-shot ChatGPT exceeds crowd-workers on relevance, stance, topics, and frames, and that the per-annotation cost is less than $0.003.",
  field: "Social Sciences",
  fieldId: "",
  landingUrl: `https://doi.org/${gilardiDoi}`,
  retracted: false,
  authors: [
    { name: "Fabrizio Gilardi", orcid: "0000-0002-0635-3048" },
    { name: "Meysam Alizadeh", orcid: "0000-0001-6696-6471" },
    { name: "Maël Kubli", orcid: "0000-0002-5592-9648" },
  ],
  topicId: "",
  topicName: "",
  subfield: "",
  oaUrl: "https://arxiv.org/abs/2303.15056",
};
let gilardiWork = gilardiFallback;
try {
  const live = await client.getByDoi(gilardiDoi);
  if (live) gilardiWork = { ...live, doi: gilardiDoi };
} catch {
  console.warn("OpenAlex did not return 10.1073/pnas.2305016120. Using the static record.");
}
const gilardiClaim = "On average, ChatGPT's accuracy exceeds that of MTurk by about 25 percentage points.";
const gilardiPaper = await createPaper(db, { user: contributor, work: gilardiWork, claims: [gilardiClaim], now });
await ensureClaim(gilardiPaper.paper.id, gilardiClaim);
const gilardiPrior = await db.get("SELECT id FROM critiques WHERE paper_id = ? AND prescreen_json LIKE ?", [
  gilardiPaper.paper.id,
  '%"seed":"gilardi-scoring"%',
]);
if (!gilardiPrior) {
  const id = shortId();
  const ts = now.toISOString();
  await db.run(
    `INSERT INTO critiques (
      id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
      original_result, corrected_result, evidence_level, confidence, status, locale, coi_declaration,
      discovery, rerun_passed, prescreen_json, created_at, updated_at
    ) VALUES (?, ?, ?, 'critique', ?, 'data_error', ?, ?, ?, ?, 'demonstrated', 0.95, 'verified', 'en', 'none', 'historical_record', 0, ?, ?, ?)`,
    [
      id,
      gilardiPaper.paper.id,
      contributor.id,
      gilardiClaim,
      "MTurk is scored as correct only when both workers agree and that label matches gold. In the replication code that step is ifelse(`1` == `2`, `1`, FALSE): the row counts only when the two worker labels are equal, and a disagreement becomes FALSE. ChatGPT is scored per run. With per-annotation scoring the average gap falls from 25.3 percentage points to at most 8.4. On the 2021 tweets the gap falls from 20.2 to 2.5 percentage points. MTurk is higher on Relevance (82.0 versus 71.5) and on Topics (82.2 versus 61.4). Frames II also recodes 'economy' where the scheme uses 'economic'. The headline direction survives: ChatGPT is ahead on 7 of 10 tasks. The magnitude does not. This demonstration account is not Gilardi, Alizadeh, or Kubli.",
      "The published average gap is about 25 percentage points. MTurk was counted as correct only when both workers agreed and matched gold, while ChatGPT was scored on each run. Scored the same way, the average gap falls from 25.3 percentage points to at most 8.4, and the 2021-tweet gap falls from 20.2 to 2.5. MTurk is higher on Relevance (82.0 vs 71.5) and Topics (82.2 vs 61.4). A Frames II recode mixes up 'economy' and 'economic'. ChatGPT stays ahead on 7 of 10 tasks. This account is a labeled demonstration, not the authors, and it earns no reputation.",
      "25.3 percentage-point average gap, ChatGPT ahead of MTurk, with MTurk correct only when both workers agree and match gold",
      "At most 8.4 percentage points under per-annotation scoring (2021 tweets: 20.2 to 2.5). ChatGPT ahead on 7 of 10 tasks. MTurk higher on Relevance (82.0 vs 71.5) and Topics (82.2 vs 61.4).",
      JSON.stringify({ seed: "gilardi-scoring" }),
      ts,
      ts,
    ],
  );
  const links = [
    [`https://doi.org/${gilardiDoi}`, "Gilardi, Alizadeh, and Kubli, PNAS, 2023", "other"],
    ["https://doi.org/10.7910/DVN/PQYF6M", "Replication data, Harvard Dataverse", "data"],
    ["https://arxiv.org/abs/2303.15056", "arXiv preprint", "other"],
  ] as const;
  for (const [url, label, kind] of links) {
    await db.run("INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES (?, ?, ?, ?, ?)", [shortId(), id, url, label, kind]);
  }
  await awardBadges(db, contributor.id, now);
  console.log(`Gilardi scoring record at /c/${id}`);
} else {
  console.log(`Gilardi scoring record already at /p/${gilardiPaper.paper.id}`);
}
