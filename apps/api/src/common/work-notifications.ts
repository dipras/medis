import { Prisma } from "@prisma/client";
import { inputRoles, verificationRoles } from "./security";
// Store workflow metadata only; clinical content stays in the scoped record.
export async function notifyWork(
  tx: Prisma.TransactionClient,
  record: {
    id: string;
    organizationId: string;
    assignedToId: string;
    reviewerId?: string | null;
    revision: number;
  },
  kind: "assigned" | "submitted" | "returned" | "finalized",
) {
  let userIds: string[];
  if (kind === "submitted") {
    const users = await tx.user.findMany({
      where: {
        ...(record.reviewerId ? { id: record.reviewerId } : {}),
        organizationId: record.organizationId,
        active: true,
        role: { in: [...verificationRoles] },
      },
      select: { id: true },
    });
    userIds = users.map((u) => u.id);
  } else {
    const user = await tx.user.findFirst({
      where: {
        id: record.assignedToId,
        organizationId: record.organizationId,
        active: true,
        role: { in: [...inputRoles] },
      },
      select: { id: true },
    });
    userIds = user ? [user.id] : [];
  }
  if (userIds.length)
    await tx.workNotification.createMany({
      data: userIds.map((userId) => ({
        userId,
        organizationId: record.organizationId,
        recordId: record.id,
        kind,
        eventKey: `${record.id}:${record.revision}:${kind}`,
      })),
      skipDuplicates: true,
    });
}
