import type { Metadata } from "next";
import { requireJournalMember } from "@/lib/journal-members";
import { TheatreShell } from "@/components/theatre/TheatreShell";

export const metadata: Metadata = { title: "私の観劇履歴書 | THEATRE NOTES", manifest: "/theater-log/manifest.webmanifest", appleWebApp: {capable:true,title:"観劇履歴書",statusBarStyle:"default"} };

export default async function SectionLayout({ children }: { children: React.ReactNode }) {
  await requireJournalMember();
  return <TheatreShell section="journal">{children}</TheatreShell>;
}
