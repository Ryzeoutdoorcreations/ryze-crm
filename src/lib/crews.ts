/** Who counts as field crew. Jobber's export lumped office and sales people in with installers. */
export const CREW_KINDS: Record<string, string> = { installer: "Field crew", subcontractor: "Subcontractor", staff: "Office / sales (not crew)" };
export const FIELD_KINDS = ["installer", "subcontractor"];
/** Crew members who show in crew pickers and as calendar columns. */
export const fieldCrewWhere = { active: true, kind: { in: FIELD_KINDS } };
