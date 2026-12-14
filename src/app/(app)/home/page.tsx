import { getTranslations } from "next-intl/server";
import { allRoles } from "@/lib/roles";
import { requirePage } from "@/server/session";

export default async function AppHomePage() {
  const user = await requirePage(allRoles);
  const t = await getTranslations("appHome");
  return (
    <>
      <h1 className="text-2xl font-bold">{t("welcome", { name: user.name })}</h1>
      <p className="text-muted-foreground">{t("status")}</p>
    </>
  );
}
