/**
 * Exhaustive switch guard: fails compilation if a discriminated union member is unhandled.
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated union case: ${JSON.stringify(value)}`);
}
