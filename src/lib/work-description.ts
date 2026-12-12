/**
 * Description of work on a quote (David 2026-12-09): the rep's plain-words scope of the job.
 * Customers see it on the proposal and the contract; the crew and PM see it on the work order.
 */

/** Quote statuses where it can no longer change: the customer approved what they read. */
export const WORK_DESC_LOCKED = ["approved", "converted", "archived"];
