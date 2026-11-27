/**
 * Test-only switches shared by `tests/setup.ts` and the tests. Off by default, so no other test pays for it.
 * `tests/volume.test.ts` turns them on.
 */
export const recorder = {
  /** When true, every SQL query the app sends is kept in `queries` with its parameters. */
  on: false,
  queries: [] as { sql: string; params: unknown[] }[],
  /** When true, `tests/setup.ts` does not re-seed before each test, so a test file can load its data once. */
  keepData: false,
};
