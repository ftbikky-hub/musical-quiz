export const privateImageBucket = "tsum-private-thumbnails";

export type ImageRecord = {
  id: string;
  status: "stored" | "unavailable" | "failed";
  source_page: string | null;
  source_image: string | null;
  terms: string | null;
  basis: string | null;
  reason: string | null;
  checked_at: string;
};
