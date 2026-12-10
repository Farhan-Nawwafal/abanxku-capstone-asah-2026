import "dotenv/config";
import { cleanupExpiredRecords } from "../src/lib/maintenance";
import { db } from "../src/lib/db";

try {
  console.log(await cleanupExpiredRecords());
} finally {
  await db.$disconnect();
}
