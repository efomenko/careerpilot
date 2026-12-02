import { isUtcTimestamp } from "./model-validation.js";

const unfinished = ["processing", "ready_for_review", "review_in_progress", "failed", "expired"];

function hasStoredReport(importData, sessionId) {
  const markers = importData.completedBatches.filter((entry) => entry?.type === "approved-import-v1" && entry.sessionId === sessionId);
  const reports = importData.importReports.filter((entry) => entry?.type === "approved-import-v1" && entry.sessionId === sessionId);
  return markers.length === 1 && reports.length === 1;
}

/**
 * Removes import data that is no longer needed, in place on a snapshot copy
 * owned by the caller. Career data is never touched.
 *
 * - Unfinished sessions at or after `expiresAt` are removed entirely.
 * - Completed sessions are removed once their completion marker and report
 *   exist; the marker and report remain as the minimal completed reference.
 * - Receipts survive only for retained, unexpired sessions.
 * Sessions that cannot be interpreted are left untouched.
 */
export function cleanupImportData(snapshot, now) {
  if (!isUtcTimestamp(now)) throw new TypeError("Cleanup requires a UTC timestamp.");
  const data = snapshot.import;
  const retained = [];
  for (const session of data.sessions) {
    const status = session?.status;
    const expired = unfinished.includes(status) && isUtcTimestamp(session.expiresAt) && now >= session.expiresAt;
    const completed = status === "import_completed" && typeof session.id === "string" && hasStoredReport(data, session.id);
    if (!expired && !completed) retained.push(session);
  }
  const retainedById = new Map(retained.map((session) => [session?.id, session]));
  const receipts = data.approvalReceipts.filter((receipt) => {
    const session = retainedById.get(receipt?.sessionId);
    return session && session.status !== "import_completed" && session.status !== "expired"
      && !(isUtcTimestamp(receipt.expiresAt) && now >= receipt.expiresAt);
  });
  const removedSessions = data.sessions.length - retained.length;
  const removedReceipts = data.approvalReceipts.length - receipts.length;
  data.sessions = retained;
  data.approvalReceipts = receipts;
  return { removedSessions, removedReceipts };
}
