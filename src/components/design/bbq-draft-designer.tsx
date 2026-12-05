"use client";
import { BbqDesigner } from "@/components/bbq/bbq-designer";
import type { Accessory, BbqChoices, BbqDesign, BbqPrices } from "@/lib/bbq-design";
import type { PickedCustomer } from "./customer-picker";
import { LinkClient } from "./link-client";

/** A Ryze Design Tool BBQ island / fire pit (no client yet): the builder plus "Link to a client". */
export function BbqDraftDesigner({ initial, choices, accessories, prices, save, readOnly, search, quotesFor, link, canCreate, preset }: {
  initial: BbqDesign; choices: BbqChoices; accessories: Accessory[]; prices: BbqPrices; readOnly: boolean; canCreate: boolean;
  save: (json: string, snapshot: string | null) => Promise<{ ok: boolean; error?: string }>;
  search: (q: string) => Promise<PickedCustomer[]>;
  quotesFor: (customerId: string) => Promise<{ id: string; label: string; status: string; hasDesign: boolean; hasBbq?: boolean }[]>;
  link: (customerId: string, quoteId: string | null) => Promise<string | void>;
  /** Client picked already (started from their customer page): back goes to them. */
  preset?: PickedCustomer | null;
}) {
  return (
    <BbqDesigner initial={initial} choices={choices} accessories={accessories} prices={prices} save={save} readOnly={readOnly} backHref={preset ? `/customers/${preset.id}` : "/design"} title={preset ? preset.name : "Ryze Design Tool"} doneLabel={preset ? "Save & back to client" : "Save & back to Design Tool"}
      extra={readOnly ? undefined : (saveNow) => <LinkClient kind="bbq" saveNow={saveNow} search={search} quotesFor={quotesFor} link={link} canCreate={canCreate} preset={preset} />} />
  );
}
