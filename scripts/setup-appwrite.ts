/**
 * Provisions the Appwrite backend. Safe to re-run: every create is guarded
 * individually, so an interrupted run can simply be run again.
 *
 * The database, tables and bucket are guarded by a lookup first: on this
 * project's plan, re-creating a database that already exists can fail
 * with a plan-limit 403 before Appwrite even checks for an ID conflict,
 * so those three are only created when a lookup says they are missing.
 * Columns, the relationship column and indexes are guarded differently:
 * they are attempted directly and a 409 (already created by an earlier,
 * interrupted run) is treated as "already there" rather than an error.
 * This lets the script resume correctly even if a previous run died
 * partway through creating a table's columns or indexes.
 *
 * Usage: npm run setup
 */
import "dotenv/config";
import { Client, TablesDB, Storage, Permission, Role } from "node-appwrite";
import { TablesDBIndexType, RelationshipType, RelationMutate } from "node-appwrite";
import { MAX_FILE_SIZE_BYTES } from "../lib/constants";

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!;
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT!;
const apiKey = process.env.NEXT_APPWRITE_KEY!;

if (!endpoint || !project || !apiKey) {
  throw new Error(
    "Missing env. Need NEXT_PUBLIC_APPWRITE_ENDPOINT, NEXT_PUBLIC_APPWRITE_PROJECT, NEXT_APPWRITE_KEY in .env.local"
  );
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(project)
  .setKey(apiKey);

const tables = new TablesDB(client);
const storage = new Storage(client);

const DATABASE_ID = "slate";
const USERS_TABLE_ID = "users";
const FILES_TABLE_ID = "files";
const BUCKET_ID = "slate-files";

/** Appwrite processes column creation asynchronously. */
const settle = () => new Promise((r) => setTimeout(r, 1500));

async function exists(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a top level resource (database, table, bucket) only when a
 * lookup says it is not already there.
 */
async function ensure(
  label: string,
  checkFn: () => Promise<unknown>,
  createFn: () => Promise<unknown>
): Promise<void> {
  if (await exists(checkFn)) return;
  await createFn();
  console.log(`  created ${label}`);
}

/**
 * Runs a single create call. A 409 means a previous, interrupted run
 * already created this exact resource, so it is treated as already done
 * rather than an error. Only prints when something new was actually made,
 * so a fully provisioned re-run prints nothing but the final env values.
 */
async function createIfMissing(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
    console.log(`  created ${label}`);
  } catch (error: unknown) {
    const code = (error as { code?: number } | undefined)?.code;
    if (code === 409) {
      return;
    }
    throw error;
  }
}

async function main() {
  console.log("Provisioning Appwrite for Slate");

  await ensure(
    "database",
    () => tables.get({ databaseId: DATABASE_ID }),
    () => tables.create({ databaseId: DATABASE_ID, name: "Slate" })
  );

  // Users table. Only the server key writes here, so no row permissions.
  await ensure(
    "users table",
    () => tables.getTable({ databaseId: DATABASE_ID, tableId: USERS_TABLE_ID }),
    () =>
      tables.createTable({
        databaseId: DATABASE_ID,
        tableId: USERS_TABLE_ID,
        name: "Users",
        permissions: [Permission.read(Role.users())],
      })
  );
  await createIfMissing("users.fullName column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "fullName", size: 255, required: true,
    })
  );
  await createIfMissing("users.email column", () =>
    tables.createEmailColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "email", required: true,
    })
  );
  await createIfMissing("users.avatar column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "avatar", size: 2048, required: false,
    })
  );
  await createIfMissing("users.accountId column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "accountId", size: 64, required: true,
    })
  );
  await settle();
  await createIfMissing("users.email_unique index", () =>
    tables.createIndex({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "email_unique", type: TablesDBIndexType.Unique, columns: ["email"],
    })
  );
  await createIfMissing("users.accountId_key index", () =>
    tables.createIndex({
      databaseId: DATABASE_ID, tableId: USERS_TABLE_ID,
      key: "accountId_key", type: TablesDBIndexType.Key, columns: ["accountId"],
    })
  );

  // Files table. Read is table-wide, same as the users table: privacy is
  // enforced by query filtering in the action code (accountId, users),
  // not by per-row permissions. Create is also table-wide for Role.users()
  // because uploadFile (Task 8) writes through the session client, not
  // the admin key, so the signed-in visitor's own role needs to be able
  // to create a row for the file they just uploaded.
  const FILES_TABLE_PERMISSIONS = [
    Permission.read(Role.users()),
    Permission.create(Role.users()),
  ];
  await ensure(
    "files table",
    () => tables.getTable({ databaseId: DATABASE_ID, tableId: FILES_TABLE_ID }),
    () =>
      tables.createTable({
        databaseId: DATABASE_ID,
        tableId: FILES_TABLE_ID,
        name: "Files",
        permissions: FILES_TABLE_PERMISSIONS,
      })
  );
  // ensure() above only runs createFn when the table is missing, so a
  // table provisioned by an earlier task (before uploads existed, with
  // only read granted) would otherwise keep that narrower permission set
  // forever. Updating unconditionally keeps this script safe to re-run
  // and self-healing for that case.
  //
  // rowSecurity: true (Task 10). Table-wide permissions stay exactly
  // read("users") + create("users"), deliberately not widened with
  // update("users") or delete("users"): Role.users() is any signed-in
  // user, and with rowSecurity off that would let anyone rename or
  // delete anyone else's file, or write their own email into another
  // user's `users` array and mint themselves a signed token for a file
  // they do not own. Row-level permissions are additive on top of these
  // table-level ones, never a replacement, so turning rowSecurity on
  // does not narrow the existing table-wide read("users") and cannot
  // regress getFiles's isolation query. uploadFile is the only place
  // that grants update/delete, scoped per row to Role.user(accountId)
  // for the uploader alone. Confirmed live against the real project
  // (a throwaway probe script, not committed): with this exact
  // combination the owning session client can update and delete its own
  // row, and a different signed-in user's session client is rejected
  // with 401 on both, while table-wide read still works for both.
  await tables.updateTable({
    databaseId: DATABASE_ID,
    tableId: FILES_TABLE_ID,
    permissions: FILES_TABLE_PERMISSIONS,
    rowSecurity: true,
  });
  await createIfMissing("files.name column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "name", size: 512, required: true,
    })
  );
  await createIfMissing("files.type column", () =>
    tables.createEnumColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "type", required: true,
      elements: ["document", "image", "video", "audio", "other"],
    })
  );
  await createIfMissing("files.extension column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "extension", size: 32, required: false,
    })
  );
  await createIfMissing("files.size column", () =>
    tables.createIntegerColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "size", required: true,
    })
  );
  await createIfMissing("files.bucketFileId column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "bucketFileId", size: 64, required: true,
    })
  );
  await createIfMissing("files.accountId column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "accountId", size: 64, required: true,
    })
  );
  await createIfMissing("files.users column", () =>
    tables.createStringColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "users", size: 255, required: false, array: true,
    })
  );
  await settle();
  await createIfMissing("files.owner relationship column", () =>
    tables.createRelationshipColumn({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      relatedTableId: USERS_TABLE_ID,
      type: RelationshipType.ManyToOne,
      twoWay: false,
      key: "owner",
      onDelete: RelationMutate.Cascade,
    })
  );
  await settle();
  await createIfMissing("files.accountId_key index", () =>
    tables.createIndex({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "accountId_key", type: TablesDBIndexType.Key, columns: ["accountId"],
    })
  );
  // Appwrite rejects indexes on array columns ("Creating indexes on array
  // attributes is not currently supported"), and "users" is a string
  // array, so no index is created for it. It can still be queried, just
  // without an index to accelerate the query.
  await createIfMissing("files.name_search index", () =>
    tables.createIndex({
      databaseId: DATABASE_ID, tableId: FILES_TABLE_ID,
      key: "name_search", type: TablesDBIndexType.Fulltext, columns: ["name"],
    })
  );

  // Bucket is deliberately not readable by Role.any(). Browser reads go
  // through short lived file tokens minted server side.
  await ensure(
    "bucket",
    () => storage.getBucket({ bucketId: BUCKET_ID }),
    () =>
      storage.createBucket({
        bucketId: BUCKET_ID,
        name: "Slate Files",
        permissions: [Permission.create(Role.users())],
        fileSecurity: true,
        maximumFileSize: MAX_FILE_SIZE_BYTES,
        encryption: true,
        antivirus: true,
      })
  );

  console.log("\nPaste into .env.local:\n");
  console.log(`NEXT_PUBLIC_APPWRITE_DATABASE=${DATABASE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_USERS_TABLE=${USERS_TABLE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_FILES_TABLE=${FILES_TABLE_ID}`);
  console.log(`NEXT_PUBLIC_APPWRITE_BUCKET=${BUCKET_ID}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
