import type { Metadata } from "next";
import { CollectionApp } from "@/components/tsum-collection/CollectionApp";

export const metadata: Metadata = {
  title: "ツムツム管理 | TSUM COLLECTION",
  robots: { index: false, follow: false },
};

export default function TsumCollectionPage() {
  return <CollectionApp />;
}
