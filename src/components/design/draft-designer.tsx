"use client";
import { PergolaDesigner } from "@/components/pergola/pergola-designer";
import type { PergolaChoices, PergolaDesign } from "@/lib/pergola-design";
import type { PickedCustomer } from "./customer-picker";
import { LinkClient } from "./link-client";

/** A Ryze Design Tool pergola (no client yet): the designer plus "Link to a client". */
export function DraftDesigner({ initial, choices, save, readOnly, search, quotesFor, link, canCreate, preset }: {
  initial: PergolaDesign; choices: PergolaChoices; readOnly: boolean; canCreate: boolean;
  save: (json: string, snapshot: string | null) => Promise<{ ok: boolean; error?: string }>;
  search: (q: string) => Promise<PickedCustomer[]>;
  quotesFor: (customerId: string) => Promise<{ id: string; label: string; status: string; hasDesign: boolean }[]>;
  link: (customerId: string, quoteId: string | null) => Promise<string | void>;
  /** Client picked already (started from their customer page): back goes to them. */
  preset?: PickedCustomer | null;
}) {
  return (
    <PergolaDesigner initial={initial} choices={choices} save={save} readOnly={readOnly} backHref={preset ? `/customers/${preset.id}` : "/design"} title={preset ? preset.name : "Ryze Design Tool"} doneLabel={preset ? "Save & back to client" : "Save & back to Design Tool"}
      extra={readOnly ? undefined : (saveNow) => <LinkClient saveNow={saveNow} search={search} quotesFor={quotesFor} link={link} canCreate={canCreate} preset={preset} />} />
  );
}
