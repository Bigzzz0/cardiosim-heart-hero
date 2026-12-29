import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { splitSqlStatements } from './sql-statements.mjs';

test('schema loader preserves trigger bodies and research deletion protection', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const sql = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');
    const statements = splitSqlStatements(sql);
    assert.equal(statements.filter(s => /CREATE TRIGGER/.test(s)).length, 1);
    for (const s of statements) db.exec(s);
    db.exec("INSERT INTO players VALUES('synthetic','student@example.test','gmail')");
    assert.throws(() => db.exec("DELETE FROM players WHERE id='synthetic'"), /research_player_delete_blocked/);
    const tricky = `-- ; ignored\nCREATE TABLE quoted(x TEXT); /* ; */
      CREATE TRIGGER quoted_trigger AFTER INSERT ON quoted BEGIN
        UPDATE quoted SET x=CASE WHEN x='semi;--' THEN 'END;' ELSE x END;
        UPDATE quoted SET x='BEGIN;''END;';
      END; INSERT INTO quoted VALUES('semi;--');`;
    assert.equal(splitSqlStatements(tricky).length, 3);
    for (const s of splitSqlStatements(tricky)) db.exec(s);
    assert.equal(db.prepare('SELECT x FROM quoted').get().x, "BEGIN;'END;");
  } finally { db.close(); }
});
