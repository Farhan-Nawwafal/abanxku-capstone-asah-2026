// Bound in-flight API work per process. PostgreSQL limits remain shared across replicas.
let active = 0;
const max = 128;
export function acquireRequest() {
  if (active >= max) return null;
  active++;
  let released = false;
  return () => {
    if (!released) {
      active--;
      released = true;
    }
  };
}
