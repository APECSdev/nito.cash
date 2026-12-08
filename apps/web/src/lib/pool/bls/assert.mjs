// bls/assert.mjs — the vendored bench's assert shim (browser-compatible).
//
// The bench (math.mjs/protocol.mjs) was vendored from a Node toolchain whose
// structural self-checks use node:assert/strict — NOT loadable in the browser
// bundle (the store's BLS branch pulls the bench into the vite graph; CI's
// build caught it: UNLOADABLE_DEPENDENCY node:assert/strict). The four
// methods the bench actually uses (equal 56×, ok 55×, notEqual 3×,
// deepEqual 1× on a number array) are reimplemented with identical throw
// semantics; everything else in the bench is untouched.

export function blsAssert(cond, msg) {
    if (!cond) throw new Error(msg ?? 'assertion failed')
}

blsAssert.equal = (a, b, msg) => {
    if (a !== b) throw new Error(msg ?? `${String(a)} != ${String(b)}`)
}

blsAssert.ok = (cond, msg) => {
    if (!cond) throw new Error(msg ?? 'assertion failed')
}

blsAssert.notEqual = (a, b, msg) => {
    if (a === b) throw new Error(msg ?? `${String(a)} == ${String(b)}`)
}

blsAssert.deepEqual = (a, b, msg) => {
    const ok = Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])

    if (!ok) throw new Error(msg ?? 'deepEqual failed')
}
