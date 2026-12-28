import type { Category, Tsum } from "../model.ts";

export type SourceKind = "index" | "detail" | "feed" | "announcements";
export type Source = {
  id: string;
  publisher: string;
  url: string;
  kind: SourceKind;
  authority: "official" | "reference";
  review: { terms: string; basis: string; checked: string };
  itemPath?: string;
  root?: string;
  minRows?: number;
  bootstrapOnly?: boolean;
  detailLimit?: number;
  extraDetails?: string[];
  archivePages?: number;
  adapter?: "jp-catalog" | "skill-guide" | "line-news" | "happiness-guide" | "premium-guide" | "monthly-guide";
};

export type Claim = {
  name: string;
  publisher: string;
  source: string;
  authority: Source["authority"];
  url: string;
  event: "catalog" | "debut" | "return" | "availability" | "withdrawal";
  date: string | null;
  category: Category;
  steps: number[] | null;
  skillDetail?: true;
  level: number | null;
  collectionOrder: number | null;
  detail: string | null;
};

export type SourceResult = {
  id: string;
  status: "ok" | "partial" | "failed";
  pages: number;
  count: number;
  messages: string[];
  listed?: number;
};

export type ImagePermission = {
  name: string;
  url: string;
  terms: string;
  license: string;
  scope: "owner-private" | "public-rehosting";
  sourcePage?: string;
};

export type ImageCatalog = {
  scope: "owner-private";
  url: string;
  terms: string;
  checked: string;
  termsTextSha256: string;
  basis: string;
  aliases: { name: string; detail: string; evidence: string }[];
};
export type SourcePolicy = { sources: Source[]; images: ImagePermission[]; imageCatalog?: ImageCatalog };
export type Proof = Pick<Claim, "source" | "publisher" | "url" | "event" | "date" | "category" | "steps" | "level" | "collectionOrder" | "skillDetail"> & {
  rejectedDebut?: { url: string; date: string };
};
export type Trace = { id: string; skillMax: number | null; lastReturn: string | null; proofs: Proof[]; conflicts: string[] };
export type Update = Tsum & { trace?: Trace; categoryChangeFrom?: Category };

export type AcquisitionReport = {
  id: string;
  mode: "bootstrap" | "daily" | "images";
  status: "success" | "partial" | "failed";
  startedAt: string;
  sources: SourceResult[];
  observed: number;
  additions: number;
  changes: number;
  held: number;
  unchanged: number;
  returns: number;
  discrepancyCount: number;
  discrepancies: { name: string; reason: string; urls: string[] }[];
  coverage: { count: number; category: Record<Category, number>; dated: number; level: number; steps: number; images: number; corroborated: number };
  errors: string[];
  imageSync?: { stored: number; failed: number; unavailable: number };
};
