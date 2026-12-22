import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getWaitingForMainAdmin } from "@/lib/main-admin/waiting";
import { WaitingForMeClient } from "./waiting-for-me-client";

/** Phase 4.2 item 7: one list of everything waiting for Main Admin's
 * decision, each linking to its own decision screen. */
export default async function WaitingForMePage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const items = await getWaitingForMainAdmin(supabase, t);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.waitingForMe")}</h1>
      <WaitingForMeClient items={items} />
    </div>
  );
}
