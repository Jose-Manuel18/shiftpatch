import { db, type Db } from "@/db/client";
import { auditLog } from "@/db/schema";

type Entry = Pick<typeof auditLog.$inferInsert, "actorId" | "action" | "outcome" | "target" | "detail">;

/** Writes one audit row (AGENTS.md rule 33). Pass the transaction when the change must roll back with it. */
export async function audit(entry: Entry, executor: Pick<Db, "insert"> = db): Promise<void> {
  await executor.insert(auditLog).values(entry);
}
