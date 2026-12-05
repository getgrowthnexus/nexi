/**
 * After the owner approves a card, the action waits this long before it runs, so "Undo" can take
 * it back (a wrong reply never reaches a client). The orchestrator and the dashboard both use it.
 */
export const UNDO_MS = 10_000;
