import { neon } from "@neondatabase/serverless";
import { readFile } from "node:fs/promises";
import { splitSqlStatements } from "./sql-statements.mjs";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL before migrating.");
const sql = neon(process.env.DATABASE_URL);
const schema = await readFile(new URL("../db/nfc.sql", import.meta.url), "utf8");
// One transaction: any failing statement rolls back the whole migration.
await sql.transaction(splitSqlStatements(schema).map((statement) => sql.query(statement)));
console.log("NFC schema applied. No fan records created.");
