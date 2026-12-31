"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { addCustomer } from "@/lib/customer-add";

export async function addCustomerAction(formData: FormData, anyway: boolean) {
  const session = await requireAccess("customers", "create");
  const t = (k: string) => String(formData.get(k) ?? "").trim();
  const res = await addCustomer({ firstName: t("firstName"), lastName: t("lastName"), phone: t("phone"), phone2: t("phone2"), phone2Label: t("phone2Label"),
    email: t("email"), street: t("street"), city: t("city"), zip: t("zip"), sourceId: t("sourceId"), notes: t("notes") }, session, anyway);
  if ("id" in res) revalidatePath("/customers");
  return res;
}
