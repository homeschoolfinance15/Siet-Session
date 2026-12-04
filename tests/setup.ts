import { config } from "dotenv";

// Integration tests use TEST_DATABASE_URL (a separate database), never the dev/prod one.
config({ path: ".env.test", quiet: true });
config({ path: ".env", quiet: true });
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.DATABASE_URL_UNPOOLED = process.env.TEST_DATABASE_URL;
}
process.env.ENCRYPTION_KEY ||= Buffer.alloc(32, 7).toString("base64");
// Integration tests use the local filesystem storage driver in a temp folder.
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.LOCAL_STORAGE_DIR ||= ".data/test-storage";
