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
import { Client, TablesDB, Storage, Permission, Role, Query } from "node-appwrite";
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

/**
 * Ensures every users row grants read to its own user and nobody else.
 * Paged, because listRows returns at most 100 rows per call and a silent
 * first page would leave later accounts broken without saying so.
 */
async function backfillUsersRowPermissions(): Promise<void> {
  const PAGE = 100;
  let offset = 0;
  let fixed = 0;

  for (;;) {
    const page = await tables.listRows({
      databaseId: DATABASE_ID,
      tableId: USERS_TABLE_ID,
      queries: [Query.limit(PAGE), Query.offset(offset)],
    });
    if (page.rows.length === 0) break;

    for (const row of page.rows) {
      const accountId = row.accountId as string | undefined;
      if (!accountId) continue;
      const wanted = Permission.read(Role.user(accountId));
      if (row.$permissions.includes(wanted)) continue;
      await tables.updateRow({
        databaseId: DATABASE_ID,
        tableId: USERS_TABLE_ID,
        rowId: row.$id,
        permissions: [wanted],
      });
      fixed += 1;
    }

    offset += page.rows.length;
    if (page.rows.length < PAGE) break;
  }

  if (fixed > 0) console.log(`  fixed permissions on ${fixed} users row(s)`);
}

async function main() {
  console.log("Provisioning Appwrite for Slate");

  await ensure(
    "database",
    () => tables.get({ databaseId: DATABASE_ID }),
    () => tables.create({ databaseId: DATABASE_ID, name: "Slate" })
  );

  // Users table. NO table-level permissions at all, deliberately. Only
  // the server key reads or writes here. A table-level read grant would
  // have to name a role, and the only role a browser can hold on this
  // project is Role.users(), which means "any account on this project",
  // not "any Slate user": Appwrite Cloud allows open self-signup against
  // a project id, and the project id ships to every browser in
  // NEXT_PUBLIC_APPWRITE_PROJECT. A stranger could therefore create an
  // account with no API key and no Slate account and list every row.
  // Verified by live attack before this grant was removed: an outsider
  // account read every user's full name and email. See the matching
  // note on the files table below for the model that replaces it.
  const USERS_TABLE_PERMISSIONS: string[] = [];
  await ensure(
    "users table",
    () => tables.getTable({ databaseId: DATABASE_ID, tableId: USERS_TABLE_ID }),
    () =>
      tables.createTable({
        databaseId: DATABASE_ID,
        tableId: USERS_TABLE_ID,
        name: "Users",
        permissions: USERS_TABLE_PERMISSIONS,
      })
  );
  // Unconditional, same reasoning as the files table's updateTable
  // below: ensure() only runs createFn when the table is missing, so a
  // table provisioned by an earlier run (which did grant
  // read(Role.users())) would otherwise keep that grant forever. Re-running
  // npm run setup converges an already-provisioned project onto the
  // permission set above instead of leaving the old one in place.
  //
  // rowSecurity: true, which was false before the table-level read was
  // removed. It is what lets a users row grant read to its own user and
  // nobody else. That grant is not a convenience: the files table's
  // `owner` column is a relationship into this table, and Appwrite
  // rejects a session client's attempt to create a files row pointing at
  // a users row it cannot read (verified live: 401 user_unauthorized,
  // with the row still persisted, so uploads failed AND leaked a row).
  // Per-row read for the row's own user is the narrowest grant that
  // restores it. Confirmed live that it leaks nothing: a signed-in
  // account's unfiltered listRows against this table returns exactly one
  // row, its own, and getRow on anyone else's is a 404.
  await tables.updateTable({
    databaseId: DATABASE_ID,
    tableId: USERS_TABLE_ID,
    permissions: USERS_TABLE_PERMISSIONS,
    rowSecurity: true,
  });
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

  // Files table. There is deliberately NO table-level read grant.
  //
  // The only role a browser session can hold on this project is
  // Role.users(), and on Appwrite Cloud that means "any account on this
  // project", not "any Slate user": self-signup against a project id is
  // open, and the project id is public (NEXT_PUBLIC_APPWRITE_PROJECT).
  // A table-wide read("users") therefore made every row readable by
  // anyone on the internet who cared to create an account, entirely
  // out of band from the app. Confirmed by live attack: an outsider
  // account, created with no API key and no Slate account, ran an
  // unfiltered listRows and read a victim's file names, sizes,
  // bucketFileIds, owner accountIds and share lists.
  //
  // So reads no longer go through the session client at all. All three
  // read sites (getFiles, getStorageSummary, getCurrentUser) use the
  // admin client with their filters unchanged, and the Server Action
  // boundary is the authorization boundary. That is what a
  // Server-Actions-only architecture means in practice: the database
  // was never able to be the boundary here, because the role it would
  // have had to trust is "anyone".
  //
  // Create stays table-wide for Role.users(): uploadFile writes through
  // the session client, so the signed-in visitor's own role needs to be
  // able to insert the row for the file they just uploaded. That half
  // of the model (writes) IS enforced by Appwrite, and is unchanged.
  const FILES_TABLE_PERMISSIONS = [Permission.create(Role.users())];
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
  // table provisioned by an earlier run (with read("users") granted)
  // would otherwise keep that grant forever. Updating unconditionally
  // keeps this script safe to re-run and self-healing for that case,
  // which is the entire mechanism by which an already-deployed project
  // converges onto the read-free permission set above.
  //
  // rowSecurity: true (Task 10). Table-wide permissions are exactly
  // create("users") and nothing else, deliberately not widened with
  // read("users") (see above), nor with update("users") or
  // delete("users"): Role.users() is any account on this project, so
  // either would let a stranger rename or delete another user's file,
  // or write their own email into another user's `users` array and mint
  // themselves a signed token for a file they do not own. Row-level
  // permissions are additive on top of these table-level ones, never a
  // replacement, so removing the table-wide read does NOT remove the
  // owner's row-level update/delete, and the write side of the model
  // (verified by attack in Task 10) is untouched. uploadFile is the
  // only place that grants update/delete, scoped per row to
  // Role.user(accountId) for the uploader alone. Confirmed live against
  // the real project (throwaway probe scripts, not committed): the
  // owning session client can still update and delete its own row, a
  // different signed-in user's session client is rejected with 401 on
  // both, and an outsider's unfiltered listRows is now rejected too.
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

  // Backfill for rows created before the users table carried per-row
  // permissions. Without this a pre-existing account keeps a users row
  // nobody can read, and every upload that account attempts fails on the
  // owner relationship (see the rowSecurity note above). Written as a
  // convergence step rather than a one-off migration so re-running
  // npm run setup always leaves every row correct, matching how the two
  // updateTable calls treat table-level permissions.
  await backfillUsersRowPermissions();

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
