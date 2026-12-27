declare module 'node:test' {
  const test: (name: string, fn: () => Promise<void> | void) => void;
  export default test;
}

declare module 'node:assert/strict' {
  interface AssertStatic {
    ok(value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    rejects(
      fn: () => Promise<unknown>,
      validator?: ((err: never) => boolean) | RegExp | Record<string, unknown>
    ): Promise<void>;
  }
  const assert: AssertStatic;
  export default assert;
}
