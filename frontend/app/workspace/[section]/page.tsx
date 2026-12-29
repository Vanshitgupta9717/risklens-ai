import { requireUser } from "@/lib/auth/server";
import { notFound } from "next/navigation";
import { Workspace } from "@/components/workspace";
const titles: Record<string, string> = {
  overview: "Risk Overview", transactions: "Transaction Review", risks: "Risk Register",
  controls: "Internal Controls", policies: "Policy Library", assistant: "AI Risk Assistant",
  reports: "Review Reports", settings: "Workspace Settings",
};
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: `${titles[section] || "Page not found"} | RiskLens AI` };
}
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (
    ![
      "overview",
      "transactions",
      "risks",
      "controls",
      "policies",
      "assistant",
      "reports",
      "settings",
    ].includes(section)
  )
    notFound();
  const user = await requireUser(`/workspace/${section}`);
  return <Workspace section={section} name={user.user_metadata.full_name || user.email || "Your account"} />;
}
