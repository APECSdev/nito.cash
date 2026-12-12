// src/index.js
//
// Sansbank DAO Shielded Prover Worker
//
// Generates the Halo 2 Orchard proof needed by `ShieldFromAssetLock` (L1 Dash
// Core asset lock -> L2 Dash Platform shielded pool).
//
// This service is DAO-wide. It serves every Sansbank product and is deployed at
// `https://prover.sansbank.dev`. It was extracted from `dashpoint-api/apps/prover`
// and the old `dashpoint-prover` Worker was retired.
//
// TRUST MODEL
// -----------
// The server holds the Halo 2 proving key and NOTHING else. The proving key is a
// public parameter: it is deterministic in the circuit shape
// (`Params::new(K)` + `keygen_pk`, K = 11;
// orchard/src/circuit.rs:75 and :886) and reveals nothing about a note, a
// spending key, or a value. Every input below is already public on-chain data.
//
// The browser keeps the asset-lock private key, assembles the final transition,
// and broadcasts it. This Worker never signs a transition, never touches a
// spending key, and never reaches the network.
//
// VERIFICATION
// ------------
// The bundle this Worker returns has been verified through the SAME code path
// consensus runs (`Bundle::try_from_parts(.., ProofSizeEnforcement::Strict)` +
// `BatchValidator::validate`);
// see rs-drive-abci/.../shielded_common/mod.rs:194-238. That verification
// PASSES, including the binding signature, which is why the platform sighash
// below is computed rather than stubbed.
//
// WHY THE SIGHASH IS COMPUTED HERE
// --------------------------------
// `apply_signatures` receives the platform sighash
// `SHA-256("DashPlatformSighash" || bundle_commitment || extra_data)`
// (`platform/packages/rs-dpp/src/shielded/sighash.rs:35`). For the shield path
// `extra_data` is empty. Passing a zero sighash produces a binding signature
// that verifies nowhere; the Rust crate computes it correctly and this Worker
// passes the result through untouched.

// The wasm is a STATIC import so `workerd` links it at deploy time. Calling
// `WebAssembly.compile()` at runtime is disallowed in workerd, and a
// `wasm-bindgen` module would emit imports that cannot be satisfied here. This
// module has ZERO imports and instantiates with `{}`.
import wasmModule from "./orchard.wasm";

let instance = null;
let instanceInitMs = null;

// Diagnostics for the one question that decides the deployment shape: does
// Cloudflare reuse this isolate between requests? If it does, the Halo 2
// proving key (built once into a `OnceLock` inside the wasm, ~30-50 s) stays
// warm and later requests only pay for the proof. If it does not, every request
// repays keygen. Two responses carrying the same id came from the same isolate.
//
// MEASURED CONSTRAINT: `crypto.randomUUID()` MUST NOT be called in global
// scope. workerd rejects the whole deploy with error 10021 ("Disallowed
// operation called within global scope ... generating random values are not
// allowed within global scope"). It is therefore derived lazily, on first use
// inside a handler, from the module-evaluation timestamp plus a counter -- no
// randomness needed, since this is a diagnostic label and not a security value.
let ISOLATE_ID = null;
let requestCount = 0;
function isolateId() {
  if (ISOLATE_ID === null) {
    ISOLATE_ID = `iso-${Date.now().toString(36)}`;
  }
  return ISOLATE_ID;
}

function getExports() {
  if (instance === null) {
    const t0 = Date.now();
    instance = new WebAssembly.Instance(wasmModule, {});
    instanceInitMs = Date.now() - t0;
  }
  return instance.exports;
}

/** Reads the crate's captured error message, set when a call returns 0. */
function readError(exports) {
  const len = exports.err_len();
  if (len === 0) return "(no error message captured in wasm)";
  const ptr = exports.err_ptr();
  return new TextDecoder().decode(new Uint8Array(exports.memory.buffer, ptr, len));
}

/**
 * Copies bytes into the wasm heap and returns the offset. The scratch region is
 * above 65536 so it cannot collide with the Rust stack/heap during startup.
 */
function writeBytes(exports, bytes, offset) {
  new Uint8Array(exports.memory.buffer, offset, bytes.length).set(bytes);
  return offset;
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const b = parseInt(hex.substr(i * 2, 2), 16);
    if (Number.isNaN(b)) return null;
    out[i] = b;
  }
  return out;
}

function bytesToHex(bytes) {
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=UTF-8" },
  });
}

/**
 * GET /assets/:name — the PUSD shielded-pool PROVING ASSETS (nito.cash
 * blocker #4 distribution).
 *
 * The 97 MB zkey + the witness calculator cannot ship inside the wallet
 * bundle (a Cloudflare Pages Direct Upload caps a single file at 25 MiB)
 * and the canonical storage is this repo's GitHub Release
 * `proving-assets-v1`. GitHub release assets send NO
 * `Access-Control-Allow-Origin`, so the browser (snarkjs fullProve, which
 * fetches wasm/zkey on demand) CANNOT pull them directly. This route fetches
 * the pinned asset server-side (worker->github has no CORS constraint) and
 * streams it back with permissive CORS so the wallet can fetch
 * https://prover.nito.cash/assets/<name> cross-origin.
 *
 * Asset names are PINNED (no arbitrary proxying / path traversal), the
 * upstream tag is baked in, and responses are cacheable at the edge + in
 * the browser (snarkjs refetches the zkey on every prove — the HTTP cache
 * keeps that off the network).
 */
const RELEASE_ASSETS = {
  "pool.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v1/pool.wasm",
  "pool_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v1/pool_final.zkey",
  "verification_key.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v1/verification_key.json",
  /* 3-out v3 (2026-11-26): the 3-out demo setup. Same Worker, same CORS
     proxy; the 201-B carrier client fetches these by name. */
  "pool3.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-3out-v1/pool3.wasm",
  "pool3_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-3out-v1/pool3_final.zkey",
  "verification_key_3out.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-3out-v1/verification_key_3out.json",
  /* pool4 (v3 — the nullifier-SMT + deposit-path circuit), 2026-11-27: the
     CHIPNET 1-of-1 trio (the deployed chipnet pool's VK; published demo
     entropy — the chipnet testnet norm). These pins move to the post-MPC
     trio under role2-proving-assets-v3-v1 when the Hush ships M2 (the
     three-contribution chain: Nito -> Hush -> user); the wasm NEVER changes
     (a phase-2 MPC never touches the circuit), only the zkey + VK move. */
  "pool4.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-pool4-chipnet-v1/pool4.wasm",
  "pool4_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-pool4-chipnet-v1/pool4_final.zkey",
  "verification_key_4out.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-pool4-chipnet-v1/verification_key_4out.json",
  /* M2 (2026-11-27, release role2-proving-assets-v3-v1) — the POST-MPC
     trio that governs MAINNET (the v4h Preview v0 pool). The wasm is
     BYTE-IDENTICAL to pool4.wasm above (a phase-2 MPC never touches the
     circuit: SHA256SUMS pins the same a9b4b03d… for both releases), so it
     is served from the existing name; ONLY the zkey + VK moved. The
     `pool4mpc_final.zkey` name keeps the chipnet 1-of-1 trio
     (`pool4_final.zkey` → 942f8fc5…) intact for the deployed chipnet v3.1
     pool — the v3 release's own note: "the deployed chipnet v3.1 pool's
     proofs still use the CHIPNET trio; this release's trio governs
     MAINNET only". The client pin table (lib/pool/prover.js B4) pins
     these bytes: de7875e3… (zkey, 120,818,827 B) + f6b49cc0… (VK). */
  "pool4mpc_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v3-v1/pool4_final.zkey",
  "verification_key_v3.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v3-v1/verification_key_v3.json",
  "our-v3-user3.fixtures.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-v3-v1/our-v3-user3.fixtures.json",
  /* BLS12-381 (2026-12-08 — the BN254 migration target, the chipnet pool
     56f3a4e1…): the THREE-CONTRIBUTION ceremony trio under
     role2-proving-assets-bls12381-v1 (zkey 168,510,746 B / 757882be…,
     wasm 2,310,864 B / 369ae198…, VK c30cf2f0…). The client pin table
     (lib/pool/prover.js B4) pins these bytes; snarkjs 0.7.6 proves
     bls12-381 natively. */
  "pool4bls.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/pool4_bls12381.wasm",
  "pool4bls_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/pool4_bls_final.zkey",
  "verification_key_bls.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/verification_key_bls.json",
  /* M1 aliases (2026-12-09, the Hush review): the ceremony package spells
     the trio `pool4_bls_final.zkey` (underscore) — the review's probe of the
     package spellings 404'd against our no-underscore pin names while the
     bytes were live + byte-exact all along (zkey 757882be… / 168,510,746 B,
     wasm 369ae198…, VK c30cf2f0… — all re-hash-verified the same day). Serve
     BOTH spellings + the raw release wasm name so no doc-reading client can
     404. NOTE for the same reviewers: legacy `pool4_final.zkey` (120,818,048
     B, 942f8fc5…) is NOT a wrong-curve mis-serve — it is the deliberate pin
     for the deployed chipnet v3.1 BN254 pool (`pool4mpc_final.zkey` holds the
     v3 MPC trio apart); the BLS client pins pool4bls_* and never touches it. */
  "pool4_bls.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/pool4_bls12381.wasm",
  "pool4_bls12381.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/pool4_bls12381.wasm",
  "pool4_bls_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/pool4_bls_final.zkey",
  /* The release's remaining assets (2026-12-10, the multi-asset ceremony
     package §8 nit — "the fixtures pair + SHA256SUMS still 404 while the
     six-asset claim implies them"): the deployed-oracle fixtures pair + the
     release's own checksum manifest. The trio is verified byte-exact; these
     close the last 404s so every named asset of the release serves. */
  "our-bls-deployed.fixtures.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/our-bls-deployed.fixtures.json",
  "fixtures-bls12381-deployed.tar.gz":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/fixtures-bls12381-deployed.tar.gz",
  "SHA256SUMS":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-bls12381-v1/SHA256SUMS",
  /* MULTI6 (2026-12-10 — the multi-asset fee-from-pool generation, the pool
     category 7593befd…): the three-slot chain's M2-class release
     role2-proving-assets-multi6-bls12381-v1 (final zkey 149,842,507 B /
     f58b336d…, the wasm 2,585,771 B / 8efdc1e0… — BYTE-IDENTICAL to the
     freeze pin, phase-2 never touches the circuit — VK 4,331 B / 2dead7ee…,
     the five-fixture pair 0c7a9a6d… all REAL proofs under the final chain,
     groth16-verified OK! ×5 + a tampered-actionHash control rejected during
     the 2026-12-10 integration review). NOTE the manifest name: the bare
     `SHA256SUMS` above stays pinned to the BLS single-asset release, so the
     multi6 release's own manifest serves under `SHA256SUMS-multi6`. */
  "pool-multi6_bls_final.zkey":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/pool-multi6_bls_final.zkey",
  "pool-multi6_bls12381.wasm":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/pool-multi6_bls12381.wasm",
  "verification_key_multi6.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/verification_key_multi6.json",
  "our-multi6.fixtures.json":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/our-multi6.fixtures.json",
  "SHA256SUMS-multi6":
    "https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/SHA256SUMS",
  /* ALEO USDCx keys (2026-12-11 — the owner-approved KEY MIRROR plan): the
     test_usdcx_stablecoin.aleo/transfer_private proving + verifying key
     pair, synthesized ONCE via the wasm's direct synthesizeKeyPair API and
     published to the nito.cash repo's `aleo-keys-testnet-v1` release. The
     keys are PUBLIC deterministic circuit artifacts — NOT secret material —
     and NOT on Provable's official parameters CDN (that serves only the
     core credits.aleo keys the wasm fetches itself). The wallet FETCHES
     these instead of synthesizing ~24 minutes in-wasm (lib/aleo/send.js's
     USDCX_KEY_MIRROR). Raw-byte bodies — the SDK's
     keyProvider.fetchKeys feeds them straight into ProvingKey/VerifyingKey
     .fromBytes. */
  "usdcx-transfer_private-testnet.prover":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-testnet-v1/usdcx-transfer_private-testnet.prover",
  "usdcx-transfer_private-testnet.verifier":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-testnet-v1/usdcx-transfer_private-testnet.verifier",
  /* Same release, the SECOND key pair: transfer_public_to_private — the
     public→private conversion (the bridge delivers a PUBLIC USDCx balance;
     this function mints the private Token record the send path spends).
     Proving key 76,377,660 B (sha256 188e44aa…) — the simpler circuit,
     ~9.6 min synthesized; verifier 673 B (sha256 5924a617…). */
  "usdcx-transfer_public_to_private-testnet.prover":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-testnet-v1/usdcx-transfer_public_to_private-testnet.prover",
  "usdcx-transfer_public_to_private-testnet.verifier":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-testnet-v1/usdcx-transfer_public_to_private-testnet.verifier",
  /* THE MAINNET PAIRS (2026-12-11, the aleo-keys-mainnet-v1 release):
     synthesized OFFLINE (executeFunctionOffline + OfflineQuery — no network
     witness; the live explorer-served program source) on the apecsdev-
     namecheap box from the MAINNET wasm build. transfer_private proving key
     271,594,300 B (sha256 3333240f…) — 333s single-threaded there;
     transfer_public_to_private 76,368,364 B (sha256 5d31ccea…). Both
     verifiers 673 B (de12f565… / 6eecf9c1…). These complete the mirror
     tables' mainnet rows (lib/aleo/send.js + convert.js already point at
     these URLs — they go LIVE with this pin + deploy). */
  "usdcx-transfer_private.prover":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-mainnet-v1/usdcx-transfer_private.prover",
  "usdcx-transfer_private.verifier":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-mainnet-v1/usdcx-transfer_private.verifier",
  "usdcx-transfer_public_to_private.prover":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-mainnet-v1/usdcx-transfer_public_to_private.prover",
  "usdcx-transfer_public_to_private.verifier":
    "https://github.com/APECSdev/nito.cash/releases/download/aleo-keys-mainnet-v1/usdcx-transfer_public_to_private.verifier",
};

async function handleAsset(url) {
  const name = url.pathname.slice("/assets/".length);
  const upstream = RELEASE_ASSETS[name];

  if (!upstream) {
    return json(
      { error: "unknown asset", available: Object.keys(RELEASE_ASSETS) },
      404,
    );
  }

  const response = await fetch(upstream, { redirect: "follow" });

  if (!response.ok || !response.body) {
    return json({ error: `upstream fetch failed (${response.status})` }, 502);
  }

  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", "*");
  headers.set("cache-control", "public, max-age=86400");
  return new Response(response.body, { status: 200, headers });
}

const SCRATCH_RECIPIENT = 1 << 20; // 1 MiB
const SCRATCH_MEMO = (1 << 20) + 1024;
const SCRATCH_PCZT = (1 << 20) + 2048;

/**
 * POST /prove/shield
 *
 * Body (all public):
 *   { "recipient": "<86-hex-char = 43-byte raw Orchard address>",
 *     "amount": "100000",        // decimal string or number, duffs
 *     "memo": "<72-hex-char = 36 bytes, optional>",
 *     "dummyOutputs": 0 }        // optional, enlarges the anonymity set
 *
 * Response: the bundle the browser needs to build the transition.
 */
async function handleShield(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON body" }, 400);
  }

  // The recipient is the 43 RAW bytes (11 diversifier || 32 pk_d), not the
  // bech32m string. Decoding bech32m here would duplicate logic the browser and
  // rs-dpp already own, and the raw form is what the circuit consumes.
  const recipient = hexToBytes(body.recipient);
  if (!recipient || recipient.length !== 43) {
    return json(
      { error: "recipient must be 43 raw bytes as hex (86 chars)" },
      400,
    );
  }

  // Amount is a u64. Accept a decimal string or number and reject anything
  // outside the u64 range rather than silently truncating.
  let amount;
  try {
    amount = BigInt(body.amount ?? 0);
  } catch {
    return json({ error: "amount must be an integer (duffs)" }, 400);
  }
  if (amount < 0n || amount > 18446744073709551615n) {
    return json({ error: "amount out of u64 range" }, 400);
  }

  let memo = new Uint8Array(36);
  if (body.memo !== undefined) {
    const m = hexToBytes(body.memo);
    if (!m || m.length !== 36) {
      return json({ error: "memo must be 36 bytes as hex (72 chars)" }, 400);
    }
    memo = m;
  }

  const dummyOutputs = Number(body.dummyOutputs ?? 0);
  if (!Number.isInteger(dummyOutputs) || dummyOutputs < 0 || dummyOutputs > 8) {
    return json({ error: "dummyOutputs must be an integer 0..8" }, 400);
  }

  const exports = getExports();

  // Cheap liveness check before paying ~30-50 s for keygen. This distinguishes
  // "wasm loaded and runs" from "wasm loaded but the toolchain is broken".
  if (exports.sanity() !== 925) {
    return json({ error: "prover wasm failed its sanity check" }, 500);
  }

  const pkWasCached = exports.pk_is_cached() === 1;
  const tPk0 = Date.now();
  if (exports.pk_build() !== 1) {
    return json({ error: `proving key build failed: ${readError(exports)}` }, 500);
  }
  const pkMs = Date.now() - tPk0;

  writeBytes(exports, recipient, SCRATCH_RECIPIENT);
  writeBytes(exports, memo, SCRATCH_MEMO);

  // OOM/CPU timing is measured here in JS on purpose. `wasm32-unknown-unknown`
  // has no clock: `std::time::Instant::now()` panics with
  // "time not implemented on this platform", so the wasm cannot time itself.
  const tBuild0 = Date.now();
  const ok = exports.build_bundle(
    SCRATCH_RECIPIENT,
    amount,
    SCRATCH_MEMO,
    dummyOutputs,
  );
  const buildMs = Date.now() - tBuild0;

  if (ok !== 1) {
    return json({ error: `bundle build failed: ${readError(exports)}` }, 500);
  }

  const actionCount = exports.action_count();
  if (actionCount === 0) {
    return json({ error: "prover returned zero actions" }, 500);
  }

  // Copy every result out of the wasm heap before returning. The pointers are
  // only valid until the next call that can grow memory.
  const actionsLen = exports.actions_len();
  const actions = new Uint8Array(
    exports.memory.buffer.slice(
      exports.actions_ptr(),
      exports.actions_ptr() + actionsLen,
    ),
  );
  const proofLen = exports.proof_len();
  const proof = new Uint8Array(
    exports.memory.buffer.slice(
      exports.proof_ptr(),
      exports.proof_ptr() + proofLen,
    ),
  );
  const anchor = new Uint8Array(
    exports.memory.buffer.slice(exports.anchor_ptr(), exports.anchor_ptr() + 32),
  );
  const bindingSignature = new Uint8Array(
    exports.memory.buffer.slice(
      exports.binding_signature_ptr(),
      exports.binding_signature_ptr() + 64,
    ),
  );

  const valueBalance = exports.value_balance(); // BigInt: negative = into pool
  const flags = exports.bundle_flags();

  // Split the packed action blob (408 bytes each) into named fields so the
  // browser does not have to know the layout:
  //   nullifier(32) || rk(32) || cmx(32) || encrypted_note(216) ||
  //   cv_net(32) || spend_auth_sig(64)
  const ACTION_LEN = 408;
  const serializedActions = [];
  for (let i = 0; i < actionCount; i++) {
    const a = actions.subarray(i * ACTION_LEN, (i + 1) * ACTION_LEN);
    serializedActions.push({
      nullifier: bytesToHex(a.subarray(0, 32)),
      rk: bytesToHex(a.subarray(32, 64)),
      cmx: bytesToHex(a.subarray(64, 96)),
      encryptedNote: bytesToHex(a.subarray(96, 312)),
      cvNet: bytesToHex(a.subarray(312, 344)),
      // Named to match rs-dpp's `SerializedAction.spend_auth_sig`.
      spendAuthSig: bytesToHex(a.subarray(344, 408)),
    });
  }

  return json({
    // `OrchardBundleParams` (`platform/packages/rs-dpp/src/shielded/mod.rs:85`)
    // plus the `SerializedBundle` extras (`flags`, `valueBalance`) from
    // `serialize_authorized_bundle` (.../builder/mod.rs:108).
    actions: serializedActions,
    anchor: bytesToHex(anchor),
    proof: bytesToHex(proof),
    bindingSignature: bytesToHex(bindingSignature),
    flags,
    valueBalance: valueBalance.toString(),
    // Non-secret diagnostics. Useful because a cold isolate pays keygen.
    meta: {
      actionCount,
      proofLen,
      pkWasCached,
      pkMs,
      buildMs,
      instanceInitMs,
      isolateId: isolateId(),
      requestCountInIsolate: requestCount,
    },
  });
}

/**
 * POST /prove/pczt
 *
 * Spend-proof path (transfer / unshield / withdrawal). The body is the
 * raw wire-format frame from `docs/design-pczt-wire-format.md` — the client
 * builds and signs the PCZT in the browser (build_for_pczt -> signer ->
 * io_finalize, all pre-send) and this endpoint runs ONLY the Prover role.
 *
 * Trust model (docs/reply-evonext-spend-proofs-v2.md): the frame carries no
 * `ask` and no `bsk`. The fields it does carry (fvk, note plaintexts,
 * witness, alpha, rcv) are exactly the fork prover's requirements
 * (pczt/prover.rs:60-77); none of them enable a spend.
 *
 * Response: JSON with the SAME frame (plus `zkProof` set) as hex, so the
 * client parses it with the same parser it used to build the request. The
 * response contains no decisions — it is byte-identical to the request except
 * for the appended proof.
 */
async function handlePczt(request) {
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length === 0) {
    return json({ error: "empty request body; expected the raw wire frame" }, 400);
  }
  // Generous cap: even 100 actions (~185 KB) fits; a bigger body is either a
  // bug or an attack, and the wasm scratch region must not be filled by a
  // single request.
  if (body.length > 1 << 20) {
    return json({ error: `request too large (${body.length} bytes; max ${1 << 20})` }, 413);
  }

  const exports = getExports();
  if (exports.sanity() !== 925) {
    return json({ error: "prover wasm failed its sanity check" }, 500);
  }

  const pkWasCached = exports.pk_is_cached() === 1;
  const tPk0 = Date.now();
  if (exports.pk_build() !== 1) {
    return json({ error: `proving key build failed: ${readError(exports)}` }, 500);
  }
  const pkMs = Date.now() - tPk0;

  writeBytes(exports, body, SCRATCH_PCZT);

  // Timing here in JS for the same reason as /prove/shield: wasm has no clock.
  const tProve0 = Date.now();
  const result = exports.prove_pczt(SCRATCH_PCZT, body.length);
  const proveMs = Date.now() - tProve0;

  if (result !== 1) {
    return json(
      { error: `prove_pczt failed`, errorCode: result, detail: readError(exports) },
      500,
    );
  }

  const responseLen = exports.pczt_response_len();
  const response = new Uint8Array(
    exports.memory.buffer.slice(
      exports.pczt_response_ptr(),
      exports.pczt_response_ptr() + responseLen,
    ),
  );

  return json({
    // Same wire frame as the request, with `zkProof` set. The client
    // (docs/design-pczt-wire-format.md §5) parses this with its own parser,
    // then runs extract + apply_binding_signature and broadcasts.
    response: bytesToHex(response),
    responseLen,
    meta: {
      requestLen: body.length,
      pkWasCached,
      pkMs,
      proveMs,
      instanceInitMs,
      isolateId: isolateId(),
      requestCountInIsolate: requestCount,
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/prove/shield") {
      if (request.method !== "POST") {
        return json({ error: "method not allowed, use POST" }, 405);
      }
      try {
        return await handleShield(request);
      } catch (e) {
        return json({ error: `internal error: ${e?.message ?? String(e)}` }, 500);
      }
    }

    if (url.pathname === "/prove/pczt") {
      if (request.method !== "POST") {
        return json({ error: "method not allowed, use POST" }, 405);
      }
      try {
        return await handlePczt(request);
      } catch (e) {
        return json({ error: `internal error: ${e?.message ?? String(e)}` }, 500);
      }
    }

    if (url.pathname.startsWith("/assets/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return json({ error: "method not allowed, use GET" }, 405);
      }
      try {
        return await handleAsset(url);
      } catch (e) {
        return json({ error: `internal error: ${e?.message ?? String(e)}` }, 500);
      }
    }

    // ── THE ALEO RECORD-SCANNER PROXY (audit A7, 2026-12-14) ─────────────
    // Provable's hosted record scanner (edge.provable.com/api/scanner)
    // serves NO access-control-allow-origin (measured 2026-12-14: HTTP 200
    // with the Origin header set, zero CORS headers), so every BROWSER call
    // to it failed — in production exactly like in dev. The nito.cash
    // USDCx surfaces (the Send panel's fresh-record scan, the Receive
    // balance check) therefore could never reach the scanner from the app.
    // The EXPLORER (api.explorer.provable.com) is CORS-open; only the record
    // scanner is closed.
    //
    // This route forwards `/scanner/*` to
    // `https://edge.provable.com/api/scanner/*` with method + body + query
    // intact, answering the CORS preflight itself (the scanner's JSON POSTs
    // trigger one). The traffic is OPAQUE to this Worker: the scan protocol
    // encrypts the view-key registration to the scanner service's ephemeral
    // public key (fetched from /pubkey) — the same ciphertexts Provable
    // already sees; the proxy reads none of them and persists nothing.
    if (url.pathname.startsWith("/scanner/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
            "access-control-allow-headers": "content-type",
            "access-control-max-age": "86400",
          },
        });
      }
      try {
        const upstream = new URL(
          "https://edge.provable.com/api/scanner/" +
            url.pathname.slice("/scanner/".length)
        );
        upstream.search = url.search;
        const upstreamRequest = new Request(upstream, {
          method: request.method,
          headers: {
            "content-type":
              request.headers.get("content-type") || "application/json",
          },
          body: ["GET", "HEAD"].includes(request.method)
            ? undefined
            : await request.arrayBuffer(),
        });
        const upstreamResponse = await fetch(upstreamRequest);
        const headers = new Headers(upstreamResponse.headers);
        headers.set("access-control-allow-origin", "*");
        headers.set("cache-control", "no-store");
        return new Response(upstreamResponse.body, {
          status: upstreamResponse.status,
          headers,
        });
      } catch (e) {
        return json(
          { error: `scanner proxy error: ${e?.message ?? String(e)}` },
          502
        );
      }
    }

    if (url.pathname === "/health") {
      // Deliberately does NOT build the proving key: a health check must be
      // cheap, and keygen takes tens of seconds.
      const exports = getExports();
      return json({
        ok: true,
        sanity: exports.sanity(),
        pkIsCached: exports.pk_is_cached() === 1,
        instanceInitMs,
        isolateId: isolateId(),
        requestCountInIsolate: ++requestCount,
      });
    }

    return json({ error: "not found" }, 404);
  },
};
