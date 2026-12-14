import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { resolveLocale } from "@/lib/locale";

export default getRequestConfig(async () => {
  const locale = resolveLocale((await cookies()).get("locale")?.value);
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default };
});
