import "dotenv/config";
import { cleanupExpiredRecords } from "../src/backend/maintenance";
import { db } from "../src/backend/db";

try {
  console.log(await cleanupExpiredRecords());
} finally {
  await db.$disconnect();
}
