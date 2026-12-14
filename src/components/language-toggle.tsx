import { useLocale, useTranslations } from "next-intl";
import { setLocale } from "@/app/actions";
import { Button } from "@/components/ui/button";

export function LanguageToggle() {
  const t = useTranslations("common");
  const next = useLocale() === "en" ? "hi" : "en";
  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={next} />
      {/* Named in the other language, so someone who cannot read this one can find it. */}
      <Button type="submit" variant="outline" size="sm" lang={next}>
        {t("otherLanguage")}
      </Button>
    </form>
  );
}
