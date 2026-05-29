export function assert(condition, message) {
  if (!condition) {
    throw new Error(message || "Assertion failed");
  }
}

export function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
