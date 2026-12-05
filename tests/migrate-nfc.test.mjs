import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { splitSqlStatements } from "../scripts/sql-statements.mjs";

const schema = await readFile(new URL("../db/nfc.sql", import.meta.url), "utf8");

test("splitter ignores semicolons in comments, strings, identifiers and dollar quotes", () => {
  assert.deepEqual(splitSqlStatements(`
-- comment; with a semicolon
SELECT 1; /* block; comment /* nested; */ */ SELECT 'a;b' AS "x;y";
SELECT $$body; text$$; SELECT $tag$ more; $tag$;
SELECT 'it''s; fine'; -- trailing; comment`), [
    "SELECT 1", `SELECT 'a;b' AS "x;y"`, "SELECT $$body; text$$", "SELECT $tag$ more; $tag$", "SELECT 'it''s; fine'",
  ]);
  assert.deepEqual(splitSqlStatements("-- only a comment;\n;;\n"), []);
  assert.throws(() => splitSqlStatements("SELECT 'unterminated;"));
});

test("db/nfc.sql splits into real statements only (regression: comment fragment sent as SQL)", () => {
  const statements = splitSqlStatements(schema);
  for (const statement of statements) {
    assert.match(statement, /^(CREATE|ALTER|REVOKE)\s/i, `unexpected statement start: ${statement.slice(0, 40)}`);
    assert.ok(!statement.includes("--"), `comment leaked into: ${statement.slice(0, 40)}`);
  }
  assert.ok(statements.some(s => s.startsWith("ALTER TABLE nfc_fans ADD COLUMN IF NOT EXISTS id uuid")));
  assert.ok(statements.some(s => s.startsWith("CREATE INDEX IF NOT EXISTS nfc_fans_identity_idx")));
});

test("migration statements apply in one transaction, twice, and roll back on failure", async () => {
  const db = new PGlite();
  try {
    const statements = splitSqlStatements(schema);
    for (let run = 0; run < 2; run++) await db.transaction(async tx => { for (const s of statements) await tx.query(s); });
    const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'nfc_fans' AND column_name LIKE 'identity%' ORDER BY 1")).rows.map(r => r.column_name);
    assert.deepEqual(cols, ["identity_provider", "identity_subject"]);
    const cons = (await db.query("SELECT conname FROM pg_constraint WHERE conrelid = 'nfc_fans'::regclass ORDER BY 1")).rows.map(r => r.conname);
    assert.ok(cons.includes("nfc_fans_identity_check") && cons.includes("nfc_fans_verified_identity_check"));
    assert.ok(!cons.includes("nfc_fans_email_verified_check"));
    // A failing statement must leave nothing applied (same contract as sql.transaction in the script).
    await assert.rejects(db.transaction(async tx => { await tx.query("ALTER TABLE nfc_fans ADD COLUMN rollback_probe text"); await tx.query("a tag is optional"); }));
    assert.equal((await db.query("SELECT 1 FROM information_schema.columns WHERE column_name = 'rollback_probe'")).rows.length, 0);
  } finally { await db.close(); }
});
