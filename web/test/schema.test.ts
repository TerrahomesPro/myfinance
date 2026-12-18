// Το σχήμα v001 φορτώνεται στην ίδια SQLite (WASM) που τρέχει και στο iPhone.
import { describe, expect, it } from 'vitest';
import { countObjects, openFreshDatabase } from '../src/data/database';

describe('Σχήμα v001 σε SQLite WASM', () => {
  it('δημιουργούνται 26 πίνακες, 25 indexes, 15 triggers, 4 views', async () => {
    const db = await openFreshDatabase();
    expect(countObjects(db)).toEqual({ table: 26, index: 25, trigger: 15, view: 4 });
    expect(db.selectValue('PRAGMA user_version')).toBe(1);
    db.close();
  });
});
