import { parentPort, workerData } from "node:worker_threads";
import { runJob } from "./runner";
import type { Job, Resources, Stats } from "./runner";

export interface WorkerReply { id: number; stats: Stats }

const res = workerData as Resources;
parentPort?.on("message", (job: Job) => {
  const reply: WorkerReply = { id: job.id, stats: runJob(job, res) };
  parentPort?.postMessage(reply);
});
