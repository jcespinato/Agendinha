import { after } from "next/server";

/** Roda depois de responder (next/server `after`); fora de uma requisição (testes, worker), roda na hora. */
export function runAfter(fn: () => Promise<unknown>) {
  try {
    after(fn);
  } catch {
    void fn();
  }
}
