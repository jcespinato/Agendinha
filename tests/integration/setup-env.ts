import { afterAll } from "vitest";
import { closeDb } from "@/db/client";
import { TEST_APP_URL } from "./test-env";

process.env.DATABASE_URL = TEST_APP_URL;
process.env.TRIAL_DAYS = "7";

afterAll(async () => {
  await closeDb();
});
