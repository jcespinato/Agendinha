import { describe, expect, it } from "vitest";
import { QUEUES, enqueue, getBoss, stopBoss } from "@/jobs/queue";

describe("fila de jobs (pg-boss)", () => {
  it("enfileira e processa um job com o papel da aplicação", async () => {
    const boss = await getBoss();
    const id = await enqueue(QUEUES.maintenance, { teste: true });
    expect(id).toBeTruthy();
    const [job] = await boss.fetch(QUEUES.maintenance);
    expect(job?.id).toBe(id);
    await boss.complete(QUEUES.maintenance, job.id);
    await stopBoss();
  });
});
