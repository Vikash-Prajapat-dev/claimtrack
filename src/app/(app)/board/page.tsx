import { getTranslations } from "next-intl/server";
import { DeadlineBoard } from "@/components/deadline-board";
import { boardReaders } from "@/lib/roles";
import { getBoard } from "@/server/board";
import { listPayers } from "@/server/payers";
import { listReasonCodes } from "@/server/reason-codes";
import { requirePage } from "@/server/session";

export default async function BoardPage() {
  await requirePage(boardReaders);
  const [board, payers, reasons, t] = await Promise.all([getBoard(), listPayers(), listReasonCodes(), getTranslations()]);
  const queryReasons = Object.fromEntries(
    reasons.filter((reason) => reason.kind === "QUERY").map((reason) => [reason.code, reason.label]),
  );

  return (
    <>
      <h1 className="text-2xl font-bold">{t("nav.board")}</h1>
      <DeadlineBoard initial={board} payers={payers.map(({ id, name }) => ({ id, name }))} queryReasons={queryReasons} />
    </>
  );
}
