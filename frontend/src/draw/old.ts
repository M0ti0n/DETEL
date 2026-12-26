// What the PDF reader needs and older browsers do not have. A tablet can come with a web view from 2023 (Chrome 113) and never get a newer one.
const P = Promise as unknown as { withResolvers?: unknown }, A = AbortSignal as unknown as { any?: unknown };
P.withResolvers ??= () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
A.any ??= (all: Iterable<AbortSignal>) => { const c = new AbortController(); for (const s of all) { if (s.aborted) { c.abort(s.reason); break; } s.addEventListener("abort", () => c.abort(s.reason), { once: true, signal: c.signal }); } return c.signal; };
export {};
