// src/lib/pool/registry.js
//
// Shielded-pool registry (wallet side).
//
// Mirrors hushyourmoney `pool-registry.json` (version 1, updated 2026-11-20):
// every pool's covenant LOCKING BYTECODE (full P2SH32 script), its asset
// category, and its genesis-tree metadata. The wallet derives the covenant
// CashAddress from the locking bytecode itself (libauth
// `lockingBytecodeToCashAddress`), so the registry is the single source of
// "which pool(s) exist on which network".
//
// GENESIS-TREE HONESTY: some pools are deployed with a SEEDED tree (init()
// pre-inserts the operator's first notes BEFORE any public action). The seed
// LEAF VALUES are not public chain data — for gate3-demo-pool they live in the
// runner's `seed256.json` (contents verified in POOL-DEPLOYMENT.md: c0, c1,
// seededRootLE = 2c0f5336…4525). The registry therefore carries the genesis
// ROOT (verifiable on-chain via the state NFT commitment / the first action's
// proven n0) and the genesis LEAF COUNT (the number of pre-seeded leaves),
// NOT the leaf values. Consequences, by design (see scan.js):
//   - RECEIVED notes are always in the APPENDED (post-genesis) portion of the
//     tree; their commitments are ON-CHAIN in the delivering action's covenant
//     args (cm0/cm1), so detection validates against those — no seed leaves
//     needed.
//   - Building merklePath WITNESSES for appended leaves whose paths cross the
//     seed subtree requires the seed subtree hashes — a later registry
//     extension ("genesisSubtreeHashes"), needed for SPENDING on non-aligned
//     trees, not for detection.
//
// USER-FACING STAGE NAMING (the user's order, 2026-11-27 — binding): the
// MAINNET pool's official stage label is `Preview v0` (`Preview Version 0`),
// NEVER "Release Candidate"/"RC" — most users do not understand the term.
// The upcoming mainnet v3 entry carries `stageLabel: 'Preview v0'` and every
// UI site that names the pool's stage to a user (the Wallet pool panel, the
// Concierge Earn suite 01a card) renders THAT field verbatim. Testnet
// entries may say testnet; the functional `status` field (live /
// awaiting-proving-assets / deprecated) drives the gate and is NOT shown raw
// to users.

import { binToHex, lockingBytecodeToCashAddress, sha256 } from '@bitauth/libauth'

/* The two on-chain verifier programs (verifier-program.js): the deployed pools'
   (found-key) program and the WALLET-COMMITTED program (the new Path-A pool). */
import { DEPLOYED_PROGRAM, STEP_LOCKINGS, WALLET_PROGRAM, WALLET_STEP_LOCKINGS } from './verifier-program.js'
import { GENERALIZED_WALLET_PROGRAM, GENERALIZED_WALLET_STEP_LOCKINGS } from './verifier-program-generalized.js'
import { BENCH_PROGRAM, BENCH_STEP_LOCKINGS } from './verifier-program-bench.js'
import { ROLE2_GUARD, ROLE2_GUARD_3OUT, ROLE2_GUARD_V3, ROLE2_GUARD_V4H, ROLE2_GUARD_V4H_CHIPNET, ROLE2_PROGRAM, ROLE2_PROGRAM_3OUT, ROLE2_PROGRAM_V3, ROLE2_PROGRAM_V4H, ROLE2_PROGRAM_V4H_CHIPNET, ROLE2_VENDING } from './verifier-program-role2.js'
import { BLS12381_GUARD, BLS12381_PROGRAM } from './verifier-program-bls.js'

import { getNetwork } from '../bch/networks.js'

/*
 * The pools, keyed by network id ('mainnet' | 'chipnet').
 *
 * `lockingBytecode` — the FULL P2SH32 covenant locking script
 *   (OP_HASH256 OP_PUSHBYTES_32 <32-byte redeem hash> OP_EQUAL), hex.
 *   This is what the covenant-address history is queried against.
 * `covenantRedeem` — the deployed 347 B redeem script (the merged spend()/init()
 *   variant with the category as its embedded constructor arg), hex — extracted
 *   from the live chain (the final push of any action's covenant unlocking).
 *   Required by the tx builder (lib/pool/build.js); the hash256 of this must
 *   equal the 32 bytes inside `lockingBytecode`.
 * `assetCategory` — the pool's pinned CashToken category (display/BE hex),
 *   matching the `tokens` registry in lib/bch/networks.js.
 * `genesisRootLE` — the tree root at pool creation (the state NFT's merkle
 *   half at genesis), 32-byte LE VM-number hex — cross-checks the first
 *   action's proven n0.
 * `genesisLeafCount` — how many notes init() pre-seeded (the global leaf
 *   index OFFSET for every appended note).
 * `curve` — the proving curve ('bn254' | 'bls12-381'). The EF's 2026-12-06
 *   security notice (hushyourmoney docs/BN254-SECURITY-HANDOFF-2026-12-07-NITO.md)
 *   flags BN254-based SNARKs as insecure-curve; every live BN254 pool carries
 *   `securityNote` and the Wallet UI surfaces it on selection (the insecure-
 *   curve labeling pass, owed since the EF-warning session).
 * `securityNote` — the user-facing curve-security label (BN254 pools only).
 */
export const BN254_SECURITY_NOTE = 'BN254 proving (demo-grade): the EF 2026-12-06 security notice flags the BN254 curve — this pool is demo/testnet-grade pending the BLS12-381 migration.'

const POOLS = {
    mainnet: [
        {
            id: 'mainnet-role2-pool4-v4h',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'ParyonUSD shielded pool — Preview v0 (the holdings architecture)',
            network: 'mainnet',
            variant: 'v4h',
            /* The user's BINDING stage name (never 'Release Candidate'/'RC' in
               user-facing copy) — the Wallet panel renders it VERBATIM. */
            stageLabel: 'Preview v0',
            /* G5 — the MAINNET v4h vending machine (VENDING-NITO-RESPONSE-
               2026-11-28.md §2; LIVE 2026-11-28: the guard batch c9cca1e4
               minted 16 fresh blanks, the load 5bd64412… confirmed h 979,287
               — 16 blanks = 8 visitor SHIELDs, scripthash-verified). Same
               covenant + price as the chipnet machine; the operator P2PKH
               differs. */
            vending: {
                lockingBytecode: 'aa2073ad0a1e681fa123d80754164fd34bdcb0f6ea3c26784b36f6d8778a8b0a945087',
                priceSats: 1000,
                operatorAddress: 'bitcoincash:qrqj0azraqskmsyh8fkaj70p0a8lrw20fcnrhvnvh8',
                operatorLockingHex: '76a914c127f443e8216dc0973a6dd979e17f4ff1b94f4e88ac',
                loadTxid: '5bd644121ad69fbe48bd852c094d2fafad8d34506200404a06fe47af0c3c3c00',
            },
            shape: 'role2-tagged-v4h',
            lockingBytecode: 'aa2006d764d4a149900fe8cbe2a0b01753643b21bda74b0fc76018172bfc098dc3c987',
            /* The C architecture's category SPLIT: the pool's OWN fresh
               valueless category (the state NFT + the blanks — our key, no
               third party) + the HELD asset (real ParyonUSD — a category we
               do NOT own and can never mint; it rides the H-covenant
               holdings pair, never minted by us). */
            assetCategory: '324b1dbfb05c605937f7e68f62210102beacc8b0ece0537e5bde04e90a875814',
            /* The byte-reverse of assetCategory — THE FIRST MAINNET RUN WAS
               BUILT ON A HAND-MANGLED copy of this field (the program embeds
               the category bytes; a wrong LE form produces a DIFFERENT
               program and every program-locked input fails P2SH). The
               registry-integrity spec now derives + pins this. */
            categoryOnChain: '1458870ae904de5b7e53e0ecb0c8acbe020121628fe6f73759605cb0bf1d4b32',
            heldCategory: '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544',
            assetCategoryOnChain: '4425a0e2ca5109d0261ec0a95d1cd6ffa3c389fb4ac0b5b50cb1a4afc5ac6924',
            genesisRootLE: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421',
            genesisLeafCount: 0,
            /* the 96-B genesis commitment: LE32(rootLE) ‖ EMPTY_NULL_SET_ROOT ‖ LE32(0) */
            genesisStateCommitment: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b430000000000000000000000000000000000000000000000000000000000000000',
            /* M2 COMPLETE (2026-11-28): the POST-MPC trio is MIRRORED at
               prover.nito.cash/assets/ (pool4mpc_final.zkey de7875e3… +
               verification_key_v3.json f6b49cc0… — hash-verified live; the
               wasm a9b4b03d… is the unchanged circuit) + the store wiring
               proves under the MPC zkey (PROVING_ZKEY_V3_MPC_URL, B4-pinned).
               The flip is ON — the mainnet browser acceptance is next. */
            walletProverCompatible: true,
            status: 'live',
            curve: 'bn254',
            securityNote: BN254_SECURITY_NOTE,
            deployTxid: '61022b8b46087f2a5c5b49ae9782d05a316807726cc078995b2291e500efc944',
            categoryAnchorTxid: '324b1dbfb05c605937f7e68f62210102beacc8b0ece0537e5bde04e90a875814',
            mintTxid: 'f72aec0114299647454664a5d40ac0e3f853aafa649563f72698218e650be7cc',
            fundingAddress: 'bitcoincash:qrqj0azraqskmsyh8fkaj70p0a8lrw20fcnrhvnvh8',
            /* THE EMPTY GENESIS TREE — no bootstrap seeds; the first action
               MUST be a DEPOSIT (the phantom in-note path). */
            genesisLeaves: [],
            bootstrapNotes: [],
            stepLockings: [],
            program: ROLE2_PROGRAM_V4H,
            guard: ROLE2_GUARD_V4H,
            txInputCount: 7,
            outputs: 3,
            carrierBytes: 201,
            fuelSats: 23000,
            walkSats: 2000,
            holdingsSats: 1000,
            blanksPerLock: 2,
            notes: 'THE MAINNET PREVIEW v0 POOL — deployed 2026-11-27T16:56Z (anchor 324b1dbf… = the pool\'s own fresh valueless category; mint f72aec01…; deploy 61022b8b… h 979,219; program 8,078 B sha256 4f096247… pieces 4151/3927; born guarded — the guard batch 48994625… K=16 confirmed h 979,219). THE C ARCHITECTURE (the no-issuer fix): the pool keeps its own category (state NFT + blanks — no third party) and the REAL ParyonUSD (2469acc5…) rides the H-covenant holdings pair (in5 = the prior action\'s out2 / the genesis lock-funded tokenless slot; in6 = the deposit slot, lock-funded every action). The 96-B state commitment [noteRoot ‖ nullSetRoot ‖ balance32] carries the AUTHENTICATED balance chain (hook checks 5/9/9h — the holdings line is unforgeable); check 6 binds the ASSET category (the Hush fix after the Nito review caught the live bug). BOTH DRAINS CLOSED AT CONSENSUS + the MPC: the VK is the THREE-CONTRIBUTION chain (Nito ba66883d… → Hush 2cb3aa50… → user e982459d…; pool4_0003_user.zkey de7875e3…; VK f6b49cc0…; the chain VERIFIES ZKey Ok! — both sides ran zkey verify). Gates: acceptance 42/42 under the 3-VK, red team 164/0, the sweep re-mint in flight (the last M2 gate). The client reproduction gates: the program/walks/H covenant reproduce byte-exactly (pool-verifier-role2-v4h.spec.js). AWAITING: the M2 release (the post-MPC trio under role2-proving-assets-v3-v1 + the Worker /assets re-pin — a B4 data edit) + the store wiring + the mainnet browser acceptance (the video, per Option C: born-guarded, demo-scale, the user\'s test PUSD at the funding address).',
        },
        {
            id: 'mainnet-pusd-pool',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Mainnet PUSD pool (demo)',
            lockingBytecode: 'aa20a8d375c44dfa07ab5b3a7773e69e608fc307d188be00f5308813ef80989a47b987',
            assetCategory: '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544',
            genesisRootLE: '49bda9bde7ea07d144ff99d81a0959a112579e98ab4c84dcefb98786ab90830f',
            genesisLeafCount: 2,
            /* NOT wallet-prover-compatible (yet): the vkey lineage vs the
               wallet-committed build256 vkey is UNVERIFIED (see notes) — the
               flag gates the end-to-end action flows (lib/pool/actions.js). */
            walletProverCompatible: false,
            stepLockings: STEP_LOCKINGS,
            program: DEPLOYED_PROGRAM,
            setupGrade: 'demo-solo-1of1',
            notes: 'First mainnet shielded pool op (2026-11-20; PREP dd1e3506…, GENESIS 0a8cb008…, DEPLOY 63ddfdd4…, TRANSFER 4fda8a8b…). NOT production: Gate-7 public ceremony still required; vkey lineage vs the wallet-committed build256 vkey is UNVERIFIED — do not treat as production until verified. RECOVERY (2026-11-22): the mainnet pool verifies under the same RECOVERED keypair as gate3 (fixture tests/fixtures/pool/deployed-vkey.json — its IC points are embedded in the deployed program and its vk_x appears byte-exact in the live 4fda8a8b witness). Same remaining gate as gate3 — the runner\'s witness-encoding revision — so walletProverCompatible stays false until scripts/pool-accept.mjs passes byte-exact.',
        },
        {
            id: 'mainnet-multi6',
            name: 'Mainnet multi-asset pool — BLS12-381 multi6 (generation 4, LIVE; READ-ONLY in this client)',
            network: 'mainnet',
            variant: 'bls12381-multi6',
            stageLabel: 'Mainnet multi6',
            lockingBytecode: 'aa20154008aab5c4865d28ce5b89c13ce731716db055e440c50d7fa94ee51fb7e70a87',
            assetCategory: '4849888b607807b60b9d508de1867cbc4cbb92f0e88b8dba19e2faaac028eb3a',
            /* the REAL PUSD (mainnet) — the DE/U payout asset (DISPLAY hex). */
            depCategory: '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544',
            categoryOnChain: '3aeb28c0aafae219ba8d8be8f092bb4cbc7c86e18d509d0bb60778608b884948',
            genesisRootLE: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809',
            genesisStateCommitment: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43',
            genesisLeafCount: 0,
            genesisLeaves: [],
            bootstrapNotes: [],
            deployTxid: '9fced795f1b32c9286e6d9f9c5f75d44666414dda9f3c5e25541564da8201077',
            mintTxid: 'afcaae781c8562942b0905a218c6767ee401c27c67135cf7d20168f03a5004b9',
            categoryAnchorTxid: '4849888b607807b60b9d508de1867cbc4cbb92f0e88b8dba19e2faaac028eb3a',
            shape: 'multi6-7in-bls12381',
            txInputCount: 7,
            outputs: 3,
            carrierBytes: 210,
            curve: 'bls12-381',
            feeSats: 60000,
            holdingsSats: 1000,
            walkSats: 1000,
            stepSats: 1000,
            walletProverCompatible: false,
            status: 'read-only',
            notes: 'THE MAINNET GENERATION-4 POOL — deployed 2026-12-12 (deploy 9fced795… @ block 981,075) with the FULL FIVE-CLASS MATRIX confirmed using the owner\'s REAL PUSD (2469acc5…): DS 8147867c… (h981,076) → T 99265788… (h981,077) → T2 6d6069d4… (the sentinel-note sizing correction, h981,081) → E 4f157147… (the 60,000-sat in-proof carve, 7-in SIGNATURE-FREE, h981,083) → U 3844a2a3… (5 PUSD paid publicly, h981,087) → DE 7d4ae7e2… (the 9-in shape, h981,090). Conservation exact: 100 = 70 wallet + 30 pool; the current state at the DE outpoints (state :1 commitment 49d3cd27…, float :7 164,000 sats, holdings :8 30 FT of 2469acc5…). REVIEWED LIVE 2026-12-12 (docs/MULTI6-MAINNET-ACCEPTANCE-HANDOFF-REVIEW-2026-12-12.md + scripts/m6-mainnet-probe.mjs): 68/68 checks — the lockings, the genesis commitment, every action shape + carrier limbs + fees (ONE finding: the DE paid 61,000, the handoff table says 60,000), the float ledger, AND the deep scan validation (our crypto core reconstructs the whole history from the carriers: 6 append folds == the newRoots, 6 SMT folds == the nullset roots, 18 leaves / 12 keys). READ-ONLY in this client: the MAINNET program build (blob 9cecfa3b… — walk lockings aa20eca9…/aa2068d78…, H aa2086d02…) is NOT dumped into multi6/program.js (which pins the chipnet build e855d7ec…) — mainnet BUILDING needs the per-pool constants first; the read-only decode (multi6-scan/multi6-decode) needs NO program constants (proven live). walletProverCompatible stays false until the per-pool program constants land AND an owner-gated funded acceptance runs.',
        },
    ],

    chipnet: [
        {
            id: 'chipnet-role2-pool4-v4h',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Chipnet PUSD pool — v4h (the C-architecture TESTBED that matches the mainnet product)',
            network: 'chipnet',
            variant: 'v4h',
            stageLabel: 'Chipnet Preview v0',
            /* THE USER'S BINDING ORDER (b): the testbed MUST match the product
               architecture — this is the chipnet twin of the mainnet Preview
               v0 pool, deployed 2026-11-29T03:57Z (anchor fe906dd9… = the
               pool's own fresh valueless category; mint f6ea2959…; deploy
               a97b754a…; program 8,078 B sha256 fe21acde… — its OWN hash: check
               6 pins the HELD category, the chipnet embeds the tPUSD stand-in
               e56c0a85…; born guarded — the guard batch 9606080f… K=16
               confirmed; SAME three-contribution MPC VK as mainnet). The
               fast-block rehearsal path for every mainnet-first flow: instant
               confirms, A funded (tPUSD + sats + blanks), zero re-fund waits.
               The chipnet vending machine aa206ae5… loaded 16 blanks
               (load 5f82d7c0…, 1000 sats, operator A's chipnet address). */
            vending: {
                lockingBytecode: 'aa206ae5d2b8ed569cbf1ff91f13d58834b1d0c3faf94ffd815de8c553827a49fe6f87',
                priceSats: 1000,
                operatorAddress: 'bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t',
                operatorLockingHex: '76a91485c3d0d3f94bca46ad28aaf273d8a96b7b4c213588ac',
                loadTxid: '5f82d7c0cb5410565391aa30678c3125e956e9e14d9fe0f56d8c461303617a19',
            },
            shape: 'role2-tagged-v4h',
            lockingBytecode: 'aa203d18395c1640e34a0163598658354280e8171b564075a41cb7cd71ec80ecba4287',
            /* The pool's OWN fresh valueless category (state NFT + blanks). */
            assetCategory: 'fe906dd9ee934ff35709fc81b2a43987d3b81a3acd2fd6a1bda9dfd582523642',
            categoryOnChain: '42365282d5dfa9bda1d62fcd3a1ab8d38739a4b281fc0957f34f93eed96d90fe',
            /* The HELD asset: the chipnet tPUSD stand-in. */
            heldCategory: 'e56c0a8583e36092f20e54c9247f6b8e5a6afd391027aa70ae109c3c42377930',
            assetCategoryOnChain: '307937423c9c10ae70aa271039fd6a5a8e6b7f24c9540ef29260e383850a6ce5',
            genesisRootLE: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421',
            genesisLeafCount: 0,
            genesisStateCommitment: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b430000000000000000000000000000000000000000000000000000000000000000',
            walletProverCompatible: true,
            status: 'live',
            curve: 'bn254',
            securityNote: BN254_SECURITY_NOTE,
            deployTxid: 'a97b754a078818215553c7f5dfb4f9f9a2810bece7a6e5053c049db83547a8fc',
            categoryAnchorTxid: 'fe906dd9ee934ff35709fc81b2a43987d3b81a3acd2fd6a1bda9dfd582523642',
            mintTxid: 'f6ea2959ee65f9ac128220910253f93140395448b1e99583c706d216176cea12',
            fundingAddress: 'bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t',
            /* THE EMPTY GENESIS TREE — no bootstrap seeds; the first action
               MUST be a DEPOSIT (the phantom in-note path). */
            genesisLeaves: [],
            bootstrapNotes: [],
            stepLockings: [],
            program: ROLE2_PROGRAM_V4H_CHIPNET,
            guard: ROLE2_GUARD_V4H_CHIPNET,
            txInputCount: 7,
            outputs: 3,
            carrierBytes: 201,
            fuelSats: 23000,
            walkSats: 2000,
            holdingsSats: 1000,
            blanksPerLock: 2,
            notes: 'THE CHIPNET v4h TESTBED (the mainnet Preview v0 twin — order (b)): same C architecture, same MPC VK (the three-contribution chain de7875e3…/f6b49cc0…), same walk/H scripts; every hash that feeds on the category is its own (program fe21acde…, guard aa203a76…, vending aa206ae5…). THE REHEARSAL PATH for all mainnet-first flows: instant blocks, A funded, the same UX as mainnet.',
        },
        {
            id: 'chipnet-role2-pool4-v3',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Chipnet PUSD pool — role-2 v3 (pool4: the nullifier SMT + the deposit path)',
            network: 'chipnet',
            variant: 'v3',
            stageLabel: 'Chipnet pilot',
            /* G5 — the CHIPNET v3 vending machine (the Hush handover
               VENDING-NITO-RESPONSE-2026-11-28.md §1; LOADED + live, the
               wallet's rehearsal path): permissionless, first-come-first-
               served — the buyer's tokenless funding input pays the exact
               1,000-sat price + the blank lands at the funding input's own
               locking. The redeem is reproduced BYTE-EXACTLY from the
               vendored covenant (lib/pool/blank-vending.js) — the spec
               asserts p2sh32(redeem) == this locking. */
            vending: {
                lockingBytecode: 'aa207bd03b1c57afff2715d61031e82a25dff54a6819b1bc16e545ddcfcd026a8bc987',
                priceSats: 1000,
                operatorAddress: 'bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t',
                operatorLockingHex: '76a91485c3d0d3f94bca46ad28aaf273d8a96b7b4c213588ac',
                loadTxid: 'ead5d00051ec2aa25a1d93444e185b7f85226d59f60ae89dafb407b2fa36ff46',
            },
            lockingBytecode: 'aa206dc915cef6f1343b7d170caaf79346072222d66fd3285fcb4d506f184069e8cb87',
            assetCategory: 'e56c0a8583e36092f20e54c9247f6b8e5a6afd391027aa70ae109c3c42377930',
            categoryOnChain: '307937423c9c10ae70aa271039fd6a5a8e6b7f24c9540ef29260e383850a6ce5',
            genesisRootLE: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421',
            genesisLeafCount: 0,
            genesisStateCommitment: '3e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae73421e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43',
            /* The v3 client swap is COMPLETE (the vendored build chain, the
               witness builder, the lock/action/orchestrator, the scan's SMT
               steps, the store branch, the DEPOSIT UI) and the chipnet proving
               trio is live on the prover mirror — the flag opens the flows
               for the web-platform acceptance run (the 3-out pattern: the
               registry note records the run's txids when it lands). */
            walletProverCompatible: true,
            status: 'live',
            curve: 'bn254',
            securityNote: BN254_SECURITY_NOTE,
            deployTxid: '23909dc28ff10c8753d1c60b8775ad163481baac3b652db00094985e7200703a',
            categoryAnchorTxid: 'e56c0a8583e36092f20e54c9247f6b8e5a6afd391027aa70ae109c3c42377930',
            mintTxid: '85cd4780ea00d28a020e596b31b0832e0d274a893d1f756091f2980569afd473',
            /* THE EMPTY GENESIS TREE — no bootstrap seeds, no pre-seeded notes;
               the first action MUST be a DEPOSIT (the phantom in-note path) */
            genesisLeaves: [],
            bootstrapNotes: [],
            stepLockings: [],
            program: ROLE2_PROGRAM_V3,
            guard: ROLE2_GUARD_V3,
            shape: 'role2-tagged-v3',
            txInputCount: 5,
            outputs: 3,
            carrierBytes: 201,
            fuelSats: 23000,
            walkSats: 2000,
            blanksPerLock: 2,
            notes: 'THE V3 (pool4) POOL — deployed 2026-11-27 05:38Z (anchor e56c0a85… = the category; mint 85cd4780…; deploy 23909dc2… chipnet h 349,143; program 7,998 B sha256 27b904a2… pieces 4111/3887; born guarded; the guard batch a98ee616… 64 blanks h 349,183). BOTH DRAINS CLOSED AT CONSENSUS: the append proof (R3: newMerkleRoot circuit-constrained) + the SHA256 nullifier SMT (R2: walkA 9f0a1a98…/walkB 338f4d86… pin the WRAPS — v3.1: the raw scripts are relay-nonstandard, the walk UTXOs lock to the P2SH32 wraps aa20f823…/aa206ae3… and the scripts ride the unlockings as the redeem push; the fold check 7 is GONE) + the DEPOSIT path (the empty genesis tree — no bootstrap seeds; onboarding with phantom in-notes). The HUSH lifecycle COMPLETE (every input VM-accepted): DEPOSIT 1,000 137a7907… (fee 50,000) → TRANSFER 8ccc9cd2… (47,500) → UNSHIELD 250 405166f5… (45,500, 1.002 sat/B) — the three txids are the pool-accept oracle. THE NITO WEB-PLATFORM ACCEPTANCE PASSED 2026-11-27 (the real Wallet UI, the portable Chrome on the apecsdev VM, the full browser pipeline): DEPOSIT 1,000 0eea7c7a… (h 349,929) → TRANSFER 100 ff6f3790… (h 349,931) → UNSHIELD 300 ace3a5f8… (h 349,935) — every input consensus-accepted, and the scan re-validates the FULL 6-action history (the SMT walks, the nullifier continuity, the root chain, the balance law; final state 1,450 FT, 12 spent keys). M1 ALL PASSED under v3.1 (acceptance 29/29, red team 164/0, hook cost 39,033 std, sweep 69/0). The 5-input shape: fuel 23,000×2 + state + walk-data 2,000×2; fees ride the locked sats; the 64-B state commitment = LE32(noteRoot) ‖ nullSetRoot. Assets: the CHIPNET-ONLY 1-of-1 trio (VK 07638f10…, zkey 942f8fc5…, wasm a9b4b03d… — published entropy, the testnet norm; mirrored at prover.nito.cash/assets/ under the release role2-proving-assets-pool4-chipnet-v1) — superseded by the POST-MPC trio at the M2 release (the mini-MPC: the Nito contribution DONE first 2026-11-27 01:29 UTC, pool4_0001_nito.zkey; the Hush second; the user-side third — pool4_0003_user.zkey, the FULL THREE-CONTRIBUTION CHAIN VERIFIES ZKey Ok!). The MAINNET pool (Preview v0) runs the asset category 2469acc5… — the v3.1 mainnet candidate program 40a95991… (the client reproduces it byte-exactly); NOTE the v4h (holdings/C-architecture) pivot 2026-11-27 supersedes the v3.1 shape for MAINNET (the no-issuer fix — the pool keeps its own valueless category, the real asset rides the H-covenant holdings pair; the circuit is UNCHANGED, the MPC survives).',
        },
        {
            id: "chipnet-pusd-v4",
            name: "Chipnet PUSD pool v4 (bench program, wallet-generated witness)",
            network: "chipnet",
            lockingBytecode: "aa209dd6f6ef70c453134afd0f13f3a1aff6b9507576c97fe1649ba5aaa06abaa15587",
            covenantRedeem: "2064d6421ad330fe0178c9fafb8b003941405215c13a68ea30b855683c75da310d78009c637b82012088537a82012088547a82012088557a82012088567a82012088c2529dc076ce5779517e8876cf01207f7554ca0221077f7701207f758876cf01207f7778d07c57797e56797ea853797c7e7c5a7993525c79955b7995947600a26900cd537ac78800d15879517e8800d27b8800d39d5879519c6356d156798856d358799d68547abc547abc7e537abc7e7bbc7e547a012080bc7e547a012080bc7e7bbc7e7cbc7ea876517f75011f847c517f777ebc54ca0200077f7701207f758777677c519d7c82012088c2529dc076ce5379517e88203e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae734212000000000000000000000000000000000000000000000000000000000000000005279cf7b52797e8800cd5279c78800d1547a517e8800d37bd09d00d27b7b7e8768",
            assetCategory: "0d31da753c6855b830ea683ac11552404139008bfbfac97801fe30d31a42d664",
            genesisRootLE: "551108f63731bcc628dda2697d70219d103a8c1bf203f2d4aaec6bbea5b4510f",
            genesisLeafCount: 2,
            walletProverCompatible: false,
            deprecated: true,
            deployTxid: "efd3314edb42bddd7f7438be5dfba5ffd3da378ab13082610edd68426f38357c",
            categoryAnchorTxid: "0d31da753c6855b830ea683ac11552404139008bfbfac97801fe30d31a42d664",
            mintTxid: "a5d251e4146dbb887afc185c712007ba578d9766f81b7fd95df406cc1e36a906",
            genesisLeaves: [
                "12351826192886546690885792605915790291283848718645116437899738538537062803555",
                "7398522746693646650328110604928791171707350116246498951314945102068585381447",
            ],
            bootstrapNotes: [
                {
                    note: { value: "0", ownerPub: "5299619240641551281634865583518297030282874472190772894086521144482721001553", rho: "130842949111883530073146641958534655280", r: "153387697958148631644100398335583547244" },
                    nk: "1",
                    index: 0,
                },
                {
                    note: { value: "0", ownerPub: "5299619240641551281634865583518297030282874472190772894086521144482721001553", rho: "130842949111883530073146641958534655281", r: "153387697958149840569920012964758253420" },
                    nk: "1",
                    index: 1,
                },
            ],
            stepLockings: BENCH_STEP_LOCKINGS,
            program: BENCH_PROGRAM,
            notes: "Deployed 2026-11-23 (5th v4 deploy) - THE REQUESTED SHAPE, COMPLETE GENERALIZATION. in0 covenant, in1-3 execs, in4 genesis, in5 terminal, in6 funding (exactly 7); out0 continuity, out1-5 steps IN PROGRAM ORDER. Program = PUBLIC BENCH built with the WALLET-COMMITTED key (vk-specific) and generalized by shifting THREE reference forms +1: (A) literals before input opcodes, (B) literals passed to helper FUNCTIONS that do the INPUTBYTECODE inside their body (exec @27 OP_1->OP_2, @33 OP_2->OP_3) - form B is why a naive literal scan fails, (C) the terminal self-index @3304 OP_4->OP_5.",
        },
        {
            id: 'chipnet-pusd-role2',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Chipnet PUSD pool — role-2 tagged (permissionless blanks)',
            network: 'chipnet',
            lockingBytecode: 'aa203e40b64cff154d4b3305e8c8cc4e3174bc595ad74342a8445a9a7798b7be3a2987',
            assetCategory: '480e30ff1d3f5f0b6fe9dd2dbe363b1776f61566f29a395628d0b50abd01b9d0',
            genesisRootLE: '551108f63731bcc628dda2697d70219d103a8c1bf203f2d4aaec6bbea5b4510f',
            genesisLeafCount: 2,
            /* THE PROVING ASSETS: the Hush solo-ceremony VK 05250429…, zkey
               4a4e2543… (97,716,000 B), wasm 8595b434… (3,376,395 B) — the
               `role2-proving-assets-v1` release, mirrored at
               prover.nito.cash/assets/. The flag flipped after the web-platform
               chipnet acceptance (SHIELD 1ca58773… → TRANSFER 50644d00… →
               UNSHIELD f52008f4…, 2026-11-26). */
            walletProverCompatible: true,
            status: 'live',
            curve: 'bn254',
            securityNote: BN254_SECURITY_NOTE,
            deployTxid: '2eaeb97f…',
            categoryAnchorTxid: '480e30ff1d3f5f0b6fe9dd2dbe363b1776f61566f29a395628d0b50abd01b9d0',
            mintTxid: '5ea499ff…',
            genesisLeaves: [
                '12351826192886546690885792605915790291283848718645116437899738538537062803555',
                '7398522746693646650328110604928791171707350116246498951314945102068585381447',
            ],
            bootstrapNotes: [
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655280', r: '153387697958148631644100398335583547244' },
                    nk: '1',
                    index: 0,
                },
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655281', r: '153387697958149840569920012964758253420' },
                    nk: '1',
                    index: 1,
                },
            ],
            stepLockings: [],
            program: ROLE2_PROGRAM,
            guard: ROLE2_GUARD,
            vending: ROLE2_VENDING,
            shape: 'role2-tagged',
            txInputCount: 3,
            carrierBytes: 169,
            fuelSats: 15000,
            blanksPerLock: 2,
            notes: 'THE ROLE-2 TAGGED POOL — deployed 2026-11-24 (anchor 480e30ff… = the category; mint 5ea499ff…; deploy 2eaeb97f… block 345,467; the minting NFT passed forward into the guard aa2066a2…). 3 inputs (fuel 0, fuel 1, state 2), NO signatures; 169-B OP_RETURN carrier; deposit tags SHA256(nf0_LE ‖ nf1_LE) on both fuel UTXOs; 2 blanks per lock; 15,000 sats per fuel UTXO (1 sat/B). Lifecycle confirmed: SHIELD 9d9aa97a… → TRANSFER 5262417b… → UNSHIELD e54d19fb…. THE WEB-PLATFORM ACCEPTANCE PASSED 2026-11-26 through the browser Wallet view: SHIELD 1ca58773… (348,247) → TRANSFER 50644d00… (348,249) → UNSHIELD f52008f4… (348,253); walletProverCompatible is true and status live. The old v4/v3 are RETIRED and their notes came from a WITHDRAWN verifier — the old notes are ABANDONED (no unshield/re-shield migration).',
        },
        {
            id: 'chipnet-pusd-role2-3out',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Chipnet PUSD pool — role-2 3-out v3 (notes management demo)',
            network: 'chipnet',
            lockingBytecode: 'aa204a6ce339fb62b7b2ebb502c9bf642d3221620e6f5ded619ce8a39110e35182ea87',
            assetCategory: 'bc607a96c8a21a1400263d437005d3f434c3c60674018119995dc6200072e635',
            categoryOnChain: '35e6720020c65d991981017406c6c334f4d30570433d2600141aa2c8967a60bc',
            genesisRootLE: '551108f63731bcc628dda2697d70219d103a8c1bf203f2d4aaec6bbea5b4510f',
            genesisLeafCount: 2,
            /* The 3-out demo is a 1-of-1 setup under VK d4ed12ee…; the witness
               generator reproduces the live UNSHIELD byte-exactly and the
               store 3-out branch (poolId + outputs===3) is wired, but the
             web-platform SHIELD → TRANSFER → UNSHIELD acceptance has not
               run yet, so the flag stays false until it passes. */
            walletProverCompatible: true,
            status: 'live',
            curve: 'bn254',
            securityNote: BN254_SECURITY_NOTE,
            deployTxid: '2f650791…',
            categoryAnchorTxid: 'bc607a96c8a21a1400263d437005d3f434c3c60674018119995dc6200072e635',
            mintTxid: '62d91e4c…',
            genesisLeaves: [
                '12351826192886546690885792605915790291283848718645116437899738538537062803555',
                '7398522746693646650328110604928791171707350116246498951314945102068585381447',
            ],
            bootstrapNotes: [
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655280', r: '153387697958148631644100398335583547244' },
                    nk: '1',
                    index: 0,
                },
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655281', r: '153387697958149840569920012964758253420' },
                    nk: '1',
                    index: 1,
                },
            ],
            stepLockings: [],
            program: ROLE2_PROGRAM_3OUT,
            guard: ROLE2_GUARD_3OUT,
            /* The 3-out category's OWN vending machine — loaded 2026-11-26
               (load 784ef9c4…, 6 blanks; first permissionless stranger buy
               569a6e6d… block 348,775). Same 157-B covenant as the 2-out
               machine; only the category/price/operator bytes differ. */
            vending: {
                lockingBytecode: 'aa2020bd0ad169a6343ebe86673df2f84fbb6e65a41e14f8891c96a24d10fefbf2d287',
                redeemBytes: 157,
                priceSats: 1000,
            },
            shape: 'role2-tagged-3out',
            txInputCount: 3,
            outputs: 3,
            carrierBytes: 201,
            fuelSats: 15000,
            blanksPerLock: 2,
            notes: 'THE 3-OUT V3 DEMO POOL — deployed 2026-11-26 (anchor bc607a96… = the category; mint 62d91e4c…; deploy 2f650791… block 348,569; program 7,848 B sha256 73cb0ccb…; born guarded). 3 inputs (fuel 0, fuel 1, state 2), NO signatures; 201-B OP_RETURN carrier with cm2; 9-field actionHash; 3 out-notes. FIVE confirmed actions: SHIELD 1,000 e847ef56… (out 400+300+300) → TRANSFER ef64f3dd… (out 280+210+210) → UNSHIELD 300 ec31a41c… (out 112+84+84, 300 FT payout) → zero-value-dummy TRANSFER 30f0f9d4… (out 400+20+0 — a 2-out flow) → the zero note SPENT cbfb0503… (in-notes 400+0, out 200+100+100); final state 700 FT, 17 leaves, state outpoint cbfb0503…:1. The wallet 3-out witness generator reproduces the live UNSHIELD byte-exactly (scripts/pool-accept.mjs --pool role2-3out --txid ec31a41c); the store 3-out branch (poolId + outputs===3) and the Wallet pool selector are wired; WEB-PLATFORM ACCEPTANCE PASSED 2026-11-26 (browser, real Wallet UI, chipnet): SHIELD 9b3aac2c044e728919e65658c31949dc5acda26f0ab2b85fc373581b08efe27d (block 348,956) → TRANSFER abbb3dc7ea1de8c4c0c4ffd11fdc3127971a9ecfa887b47645687a571b597ddf (348,960) → UNSHIELD 5a4d6b859665736cf6a9823b25157ec9d1fa70ab244812fd109b60db8612d273 (348,966); final state 788 FT, 10,000 sats. 3-out blanks are PERMISSIONLESS (vending machine above). Demo only: 1-of-1 setup, public bootstrap in-notes on the first action, no encrypted note delivery — and NO real nullifier set: finding R2-NULLIFIER-DOUBLING (a demonstrated full-balance drain, hushyourmoney handoff §12) means NO valued asset may enter ANY role-2 pool until the v3 nullifier set ships; Gate 7 AND the nullifier set are the mainnet gates.',
        },







        {
            id: 'chipnet-pusd-v3',
            name: 'Chipnet PUSD pool v3 (generalized wallet program)',
            network: 'chipnet',
            lockingBytecode: 'aa20f8b6eb6aee9495d7a8a48f7042e668cb6c307f730408be57b7a3ea15931b2c3387',
            covenantRedeem: '202dce58d9513f4c990752e827fe100174168cd3156dfe76aac0fdcd8cbd60d02278009c637b82012088537a82012088547a82012088557a82012088567a82012088c2529dc076ce5779517e8876cf01207f7554ca0221077f7701207f758876cf01207f7778d07c57797e56797ea853797c7e7c5a7993525c79955b7995947600a26900cd537ac78800d15879517e8800d27b8800d39d5879519c6356d156798856d358799d68547abc547abc7e537abc7e7bbc7e547a012080bc7e547a012080bc7e7bbc7e7cbc7ea876517f75011f847c517f777ebc54ca0200077f7701207f758777677c519d7c82012088c2529dc076ce5379517e88203e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae734212000000000000000000000000000000000000000000000000000000000000000005279cf7b52797e8800cd5279c78800d1547a517e8800d37bd09d00d27b7b7e8768',
            assetCategory: '22d060bd8ccdfdc0aa76fe6d15d38c16740110fe27e85207994c3f51d958ce2d',
            genesisRootLE: '551108f63731bcc628dda2697d70219d103a8c1bf203f2d4aaec6bbea5b4510f',
            genesisLeafCount: 2,
            /* SPENDABLE. The step program is GENERALIZED_WALLET_PROGRAM: the
               DEPLOYED on-chain LAYOUT (`OP_TXINPUTCOUNT >= 5`, verifier
               genesis at input 4, terminal at input 5) carrying the WALLET's
               bodies — the constants lib/pool/verifier.js reproduces
               byte-exactly per pool-verifier.spec's pinned ground-truth test.
               This is the fix for the v2 five-input fixture layout described
               in the entry below. */
            walletProverCompatible: false,
            deprecated: true,
            deployTxid: '37b26a779c5b26c75197336e2e85633d315480e95e4eae68c7957b724af7f97b',
            categoryAnchorTxid: '22d060bd8ccdfdc0aa76fe6d15d38c16740110fe27e85207994c3f51d958ce2d',
            mintTxid: 'cd4585c142f9a14acdbe38e45b56a6dc013c804666f62183233dace5c6c1c159',
            genesisLeaves: [
                '12351826192886546690885792605915790291283848718645116437899738538537062803555',
                '7398522746693646650328110604928791171707350116246498951314945102068585381447',
            ],
            bootstrapNotes: [
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655280', r: '153387697958148631644100398335583547244' },
                    nk: '1',
                    index: 0,
                },
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655281', r: '153387697958149840569920012964758253420' },
                    nk: '1',
                    index: 1,
                },
            ],
            stepLockings: STEP_LOCKINGS,
            program: DEPLOYED_PROGRAM,
            notes: 'Deployed 2026-11-23 from apps/web/scripts/deploy-pool.mjs (anchor 09268d21… = the category, mint 32f84b41…, deploy 56ebf641…). The wallet-committed keypair (GitHub Release proving-assets-v1) + a fresh category, deployed under GENERALIZED_WALLET_PROGRAM (verifier-program-generalized.js). Replaces v2, which is unspendable as deployed — see the v2 notes for the five-input-layout evidence.',
        },
        {
            id: 'chipnet-pusd-v2',
            name: 'Chipnet PUSD pool v2 (wallet-committed key)',
            lockingBytecode: 'aa20e6b3af9822cdaf8d2c0744bdf51e7d61b8edd280820f661b8641d3c9844d585587',
            covenantRedeem: '20a904c558ac7d1c8cbffc39736b59f5143b23fbd87123843e71a7a9be34590b0578009c637b82012088537a82012088547a82012088557a82012088567a82012088c2529dc076ce5779517e8876cf01207f7554ca0221077f7701207f758876cf01207f7778d07c57797e56797ea853797c7e7c5a7993525c79955b7995947600a26900cd537ac78800d15879517e8800d27b8800d39d5879519c6356d156798856d358799d68547abc547abc7e537abc7e7bbc7e547a012080bc7e547a012080bc7e7bbc7e7cbc7ea876517f75011f847c517f777ebc54ca0200077f7701207f758777677c519d7c82012088c2529dc076ce5379517e88203e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae734212000000000000000000000000000000000000000000000000000000000000000005279cf7b52797e8800cd5279c78800d1547a517e8800d37bd09d00d27b7b7e8768',
            assetCategory: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9',
            genesisRootLE: '551108f63731bcc628dda2697d70219d103a8c1bf203f2d4aaec6bbea5b4510f',
            genesisLeafCount: 2,
            /* The runner-independent pool (deployed 2026-11-22): the
               wallet-COMMITTED verifying key (proving-assets-v1 lineage) + a
               FRESH category (anchor 050b5934…, mint a3e90020…, deploy
               53014fd4…; networks.js chipnet PUSD tracks it). genesisLeaves/
               bootstrapNotes are the two PUBLIC dummy seed notes (value 0,
               nk = 1) — any wallet can bootstrap its first action by
               spending them (lib/pool/actions.js selectInNotes).

               NOT SPENDABLE AS DEPLOYED (2026-11-23, VM-verified). The
               step program below is the BENCH's FIVE-INPUT variant: its
               terminal redeem pins `OP_TXINPUTCOUNT == 5` and
               `OP_INPUTINDEX == 4` (WALLET redeems[4] instructions
               1548-1558), and the exec/genesis redeems read INPUT 3 as the
               genesis witness (redeems[0] instruction 33-34:
               `OP_3 OP_INPUTBYTECODE`). The wallet's builder emits EIGHT
               inputs (covenant 0, exec0..2 1..3, genesis 4, terminal 5,
               funding 6+) — every hardcoded index is therefore wrong and no
               action can ever satisfy the scripts, whatever the proof.
               Evidence, on a REAL action (36,997 B, 8-in/8-out) evaluated
               with the BCH-2026 VM on the apecsdev VM: input 0 (covenant)
               PASSES; inputs 1-3 fail `OP_SPLIT invalid index (item 219,
               split 867)`, inputs 4-5 fail `OP_VERIFY`; the network's
               broadcast error was `mandatory-script-verify-flag-failed
               (Invalid OP_SPLIT range)`. The working DEPLOYED program is
               the GENERALIZED variant (DEPLOYED_PROGRAM redeem 4
               @1549-1557: `OP_TXINPUTCOUNT >= 5`, terminal at index 5).
               FIX = redeploy under the wallet key with a GENERALIZED
               program; the flag flips only for such a pool. */
            walletProverCompatible: false,
            genesisLeaves: [
                '12351826192886546690885792605915790291283848718645116437899738538537062803555',
                '7398522746693646650328110604928791171707350116246498951314945102068585381447',
            ],
            bootstrapNotes: [
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655280', r: '153387697958148631644100398335583547244' },
                    nk: '1',
                    index: 0,
                },
                {
                    note: { value: '0', ownerPub: '5299619240641551281634865583518297030282874472190772894086521144482721001553', rho: '130842949111883530073146641958534655281', r: '153387697958149840569920012964758253420' },
                    nk: '1',
                    index: 1,
                },
            ],
            stepLockings: WALLET_STEP_LOCKINGS,
            program: WALLET_PROGRAM,
            notes: 'Path-A pool deployed 2026-11-22 from apps/web/scripts/deploy-pool.mjs (anchor 050b5934…504a9 = the category, mint a3e90020…decc02, deploy 53014fd4…766da). The wallet-committed keypair (GitHub Release proving-assets-v1) + the wallet-tracked chipnet PUSD category. The deployed pools (gate3 + mainnet) stay runner-gated — their witness-encoding generator revision is still missing (scripts/pool-accept.mjs is the gate).',
        },
        {
            id: 'gate3-demo-pool',
            name: 'Gate 3 demo pool',
            lockingBytecode: 'aa207c0c15fbdc14dda43fb0540846e065a1bbd4076e7ab64720e64c3ecd3515208087',
            covenantRedeem: '2053b1852a0311e37849cedf9b7353faff12be4ceba23b6199801a8309ba0d699878009c637b82012088537a82012088547a82012088557a82012088567a82012088c2529dc076ce5779517e8876cf01207f7554ca0221077f7701207f758876cf01207f7778d07c57797e56797ea853797c7e7c5a7993525c79955b7995947600a26900cd537ac78800d15879517e8800d27b8800d39d5879519c6356d156798856d358799d68547abc547abc7e537abc7e7bbc7e547a012080bc7e547a012080bc7e7bbc7e7cbc7ea876517f75011f847c517f777ebc54ca0200077f7701207f758777677c519d7c82012088c2529dc076ce5379517e88203e1f1922dfb671d3f912f7ea461e0a88ee848fdde12b6c18ab1ad2c56ae734212000000000000000000000000000000000000000000000000000000000000000005279cf7b52797e8800cd5279c78800d1547a517e8800d37bd09d00d27b7b7e8768',
            assetCategory: '98690dba09831a8099613ba2eb4cbe12fffa53739bdfce4978e311032a85b153',
            genesisRootLE: '2c0f533600a77df705b7a23481a16bbc2baa9e9abb6a2943857931faa3f44525',
            genesisLeafCount: 2,
            /* NOT wallet-prover-compatible: the deployed program's vkey
               differs from the wallet-committed one (the correction in notes
               below) — but that vkey is now RECOVERED (see notes). Note
               DETECTION is unaffected; the remaining gate is the runner's
               witness-ENCODING revision (lib/pool/actions.js). */
            walletProverCompatible: false,
            stepLockings: STEP_LOCKINGS,
            program: DEPLOYED_PROGRAM,
            notes: 'Path-A lifecycle proof pool (deployed 2026-11-01, block 330438; first op SHIELD f5927a0b…). VKEY LINEAGE CORRECTION (2026-11-22, from on-chain witness data): the deployed verifier program does NOT verify against the wallet-committed verification_key.json — the live actions’ genesis witness carries a vk_x that matches NEITHER the committed NOR the earlier vkey for their on-chain (n0, n1), and the deployed step redeems/fragments differ from the current bench main (exec2 fragment 561 B vs 559 B, terminal redeem 4158 B vs 4157 B). The pool was built by a runner worktree whose exact revision is not in the public repo (the documented “layout drift”, handoff §4.4). Until the runner’s build256 vkey + worktree are re-verified, treat this pool as NOT wallet-prover-compatible; the note-detection scan is unaffected (it validates against the on-chain n0/n1, not the vkey). RECOVERY (2026-11-22): the pool\'s TRUE keypair is RECOVERED — the apecsdev VM ~/zkb/pusd-shielded-pool/build/ pair (pool_final.zkey, 97,716,000 B, sha256 4a4e2543…, pairing-VERIFIED on the VM; its vkey is the committed fixture tests/fixtures/pool/deployed-vkey.json, sha256 05250429…; the Phase-2 entropy is STORED at build/demo-entropy.txt = c490ce06a2f3… — a reproducible demo-solo-1of1). Two independent proofs it is the pools\' key: its IC points are EMBEDDED in the deployed program (LE), and its vk_x for each live (n0, n1) appears byte-exact in the live genesis witness (fields 4/5, LE). STILL GATED: the runner\'s witness-ENCODING generator (a different MSM build than the public bench main — the live push-0 is the same 14 fields in NATURAL order LITTLE-ENDIAN vs the port\'s reordered big-endian layout, and the port\'s pairing check rejects the live proof under the recovered key across all sign/limb variants; the ~/zkb worktrees are public main + a 1-byte OP_7 tweak — the runner\'s revision is NOT among them). The acceptance gate: scripts/pool-accept.mjs must report all five verifier inputs BYTE-EXACT before walletProverCompatible flips.',
        },
        {
            id: 'chipnet-pusd-role2-bls12381',
            /* ARCHIVED (the owner's ruling, 2026-12-14): the role-2 generation is
               100% superseded by multi6 — never a work item, never a UI surface. */
            deprecated: true,
            name: 'Chipnet PUSD pool — BLS12-381 role-2 six-input (the BN254 migration target)',
            network: 'chipnet',
            variant: 'bls12381',
            stageLabel: 'Chipnet BLS12-381',
            lockingBytecode: 'aa20172e0095513d5f078d0f702e3b370bf3a4f9fa10b5ab67070d2b44d9822de3ef87',
            assetCategory: '56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f',
            categoryOnChain: '4fb9efa944c2910828e0ff99231032a48d7adcb80f2353bfa71cfbe6e1a4f356',
            /* the genesis state: the EMPTY note tree (zh[20]) ‖ the EMPTY nullifier
               SMT root — the 64-B commitment on the deploy tx's state NFT, chain-
               verified during the 2026-12-08 review (LE32(zh[20]) first half). */
            genesisRootLE: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809',
            genesisStateCommitment: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43',
            genesisLeafCount: 0,
            /* NO bootstrap notes: a DEPOSIT anchors at the empty tree with
               phantom (zero) in-notes — membership is gated off for deposits. */
            genesisLeaves: [],
            bootstrapNotes: [],
            deployTxid: '22258f58930476c9c957b9a165ad8f40412452ba41996c04267aadcaf215f2a0',
            mintTxid: '659b8c3513fe994baeb63af3b0dd0a606b0d5b42c48ab9f2300594d4b38f8c5c',
            categoryAnchorTxid: '56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f',
            program: BLS12381_PROGRAM,
            guard: BLS12381_GUARD,
            shape: 'role2-6in-bls12381',
            txInputCount: 6,
            outputs: 3,
            carrierBytes: 201,
            curve: 'bls12-381',
            fuelSats: 30000,
            blanksPerLock: 2,
            /* walletProverCompatible stays FALSE until the §8 acceptance
               (browser SHIELD → TRANSFER → UNSHIELD against THIS pool) passes.
               The client port is CODE-COMPLETE (2026-12-09): the scan decode
               (the 64-B commitments + the on-chain walk validation, all
               three live actions reproducing the state file), the prove-first
               orchestrator (bls-actions.js — the witness oracle-pinned vs the
               regenerated live ops), the store branch, the ceremony-asset pins
               (prover.js PROVING_*_BLS — the Worker mirror of the
               role2-proving-assets-bls12381-v1 release), and the Shield→
               deposit verb mapping. The flip needs the funding (12 blanks +
               500k sats + 5,000 FT — asked hushyourmoney dccdc11) + the
               release ship + the browser run. */
            walletProverCompatible: false,
            status: 'awaiting-acceptance',
            notes: 'THE BLS12-381 MIGRATION POOL — deployed 2026-12-07T22:37Z (anchor 56f3a4e1… = the category; mint 659b8c35… = minting NFT + 100,000,000 FT; deploy 22258f58…; program 7,089 B sha256 2c5b2538… in the 168-B-trampoline hidden layer, chunks 4229/2200/660 on inputs 1/2/3; born guarded — the guard batch 7ee14133… minted 64 blanks, K=64). SIX inputs (fuel pair 0/1 with the deposit FT on fuel0, tokenless STEP 2, the 64-B-commitment STATE NFT 3, walkA 4, walkB 5), NO signatures, fees ~65k sats/action value-independent. The nullifier set is ON-CHAIN-ENFORCED (the sha256 depth-254 SMT through the two walk inputs — replay dies at the old walk). LIVE CONFIRMED LIFECYCLE under the BLS ceremony VK: DEPOSIT 2771bfc3… (1,000 FT → notes 400+300+300 at leaves 0..2) → TRANSFER 213d5011… (spent 0,1 → 280+210+210) → UNSHIELD 42d2d655… (400 FT paid publicly at out2, 1,000 sats; final state 600 shielded, 5 notes, 6 nullifier keys). The FULL handoff review (2026-12-08, hushyourmoney 9f49db1): 97 chain/artifact checks + snarkjs verify — every claim reproduced byte-exact (the genesis commitment from first principles, the program assembly, the actionHash recompute from the raw carrier, the 4-walk SMT replay). 58 guard blanks remain at the Hush wallet — funding asked (hushyourmoney dccdc11): 12 blanks + 500k sats + 5,000 FT to the acceptance wallet A. NO vending covenant on this pool — blanks transfer on ask only. The client port lands piecewise: the BLS Poseidon + notes + nullset SMT (lib/pool/poseidon-bls.js, notes-bls.js, nullset-smt.js — oracle-pinned by tests/unit/pool-bls-crypto.spec.js) are IN; the six-input builder + lock + the witness encoders are NEXT.',
        },
        {
            id: 'chipnet-multi6-env',
            name: 'Chipnet multi-asset pool — BLS12-381 multi6 ENVELOPE (design v2, the float-scriptSig carrier: automated note delivery + seed-only recovery)',
            network: 'chipnet',
            variant: 'bls12381-multi6',
            stageLabel: 'Chipnet multi6 (envelope)',
            lockingBytecode: 'aa205cdda864d104d0512d0598aeced1a631be9dbc05e3ec392d05b8c9302e9de89087',
            assetCategory: 'a7c68a3ced4e78bb62a847b1a26099e4b596f64f7b25574a8be6338b7c24c26b',
            /* the ENVELOPE-REVISION program bundle selector + the packet-carrier
               flag (programs.js → programBundleForMulti6 → MULTI6_ENV_PROGRAM,
               generated by scripts/gen-multi6-env-program.mjs from the deploy's
               build record; multi6-actions/store read `envelope` to build the
               three REAL packets + the scan's trial-decrypt recovery). */
            program: 'multi6-env',
            envelope: true,
            depCategory: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9', /* OUR tPUSD (self-minted; ~59.99M at the mint key) — the SAME proven deposit asset as the chipnet-multi6 matrix (2026-12-11) */
            categoryOnChain: '6bc2247c8b33e68b4a57257b4ff696b5e49960a2b147a862bb784eed3c8ac6a7',
            genesisRootLE: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809',
            genesisStateCommitment: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43',
            genesisLeafCount: 0,
            genesisLeaves: [],
            bootstrapNotes: [],
            deployTxid: 'a606d2be06bc371aeb7e0faec308d0550ebd0e73eafbc09162ce68b631a7ca34',
            categoryAnchorTxid: 'a7c68a3ced4e78bb62a847b1a26099e4b596f64f7b25574a8be6338b7c24c26b',
            mintTxid: '2878b8678384b348c42ff048b2aaf363f7f4bdaabcb1c1f70b98e72adec4bddd',
            shape: 'multi6-7in-bls12381',
            txInputCount: 7,
            outputs: 3,
            carrierBytes: 210,
            curve: 'bls12-381',
            feeSats: 60000,
            holdingsSats: 1000,
            walkSats: 1000,
            stepSats: 1000,
            /* the wallet flows light up at the registry flip — the chipnet
               five-class matrix + the destructive-restore acceptance gate it
               (the standing pattern; the acceptance runs against a VM-local
               build flip, and the REAL flip lands with the receipts). */
            walletProverCompatible: true,
            status: 'live',
            notes: 'THE ENVELOPE REVISION of the multi-asset generation-4 (the owner\'s 2026-12-14 ruling: THE in-action envelope IS the only path — every out-note\'s opening rides the action tx\'s BCH-float input-6 scriptSig in an ECDH-encrypted packet addressed to the owner\'s delivery point; delivery is ATOMIC, recovery is SEED-ONLY; MULTI6-ENVELOPE-CARRIER-DESIGN.md v2). Deployed 2026-12-15: anchor/category a7c68a3c…, mint 2878b867…, deploy a606d2be… (733 B) — the state NFT at deploy:0 (commitment 9748c184…5627b43, byte-identical genesis), program dust :1-3, walkA/walkB :4-5, the H-locked float 300,000 sats :6. The env program: 7,671 B sha256 f8601793… (the +108-B M-env block over the deployed generation\'s 7,563 B), locking aa205cdda864…; the walks byte-identical (walkA aa20e0144cf3…, walkB aa20e7d68f83…); the env H aa20ef09ddba… (the 6-B OP_INPUTINDEX<6> self-selector prefix over the deployed H — the float drops the 608-B packet push, tokH input 7 skips it, both share the redeem). The circuit + the three-slot ceremony assets are UNCHANGED (zkey f58b336d…, wasm 8efdc1e0…, VK 2dead7ee…; the witness is envelope-blind — verified field-by-field). The bench proof: envelope presence/magic/tail/version tampering REJECTED by the covenant, content opaque (tamper dies client-side at trial-decrypt); the full class matrix + the 64/64 liveness sweep + the 73/73 red team all green under the revision (pusd-shielded-pool e90db78/68a4477/f44ddef/80bfce6). The client port: multi6/program-env.js (GENERATED — the real category-pinned constants) + the store\'s packet builder + the scan\'s trial-decrypt recovery (nito.cash 5d848a8). THE FULL EIGHT-LEG ACCEPTANCE PASSED LIVE 2026-12-15 (every leg its own Chrome session, the cross-session discipline): DS b7ac09c4… @372,651 · DE 5e37bb89… @372,654 · T 6c678998… @372,657 · E 1233c076… @372,661 (the m6Outbox stayed EMPTY — delivery ATOMIC) · U b01f96ef… @372,665 (300 FT paid publicly) · breceive: B recovered the E\'s 300-FT note BY SCAN from the on-chain envelope in a fresh seed-only session · wipe: THE DESTRUCTIVE-RESTORE — the whole store wiped (14,111 B → 0), seed-only restore, the scan returned EVERY note (14 notes, values + spend-state exact vs the pre-wipe oracle, in-pool BCH 9,000, sealed re-formed) · bcheck: B\'s received note resumed across the session break.',
        },
        {
            id: 'chipnet-multi6',
            name: 'Chipnet multi-asset pool — BLS12-381 multi6 (the fee-from-pool generation-4; the acceptance target)',
            network: 'chipnet',
            variant: 'bls12381-multi6',
            stageLabel: 'Chipnet multi6',
            lockingBytecode: 'aa20509f4d66b33a17334d70f6dab0c082d18ae39762c68c1be06ef04636f0704e8187',
            assetCategory: '7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021b',
            /* the DEPOSIT/UNSHIELD asset for the acceptance (DISPLAY hex —
               the old single-asset BLS pool's fungible, now the chipnet
               deposit test asset; holdings 7,000 FT at the DE outpoints). */
            depCategory: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9', /* OUR tPUSD (self-minted) — the FULL six-class matrix ran against it 2026-12-11 (ds/ds2/t/e/u/de, every action its own session, all green: blocks 369797-369811). The pool is asset-agnostic by design (the owner's multi-asset order) — Hush's 56f3a4e1… was the handoff-era placeholder */
            categoryOnChain: '1b029c6de5790a59d481e89eb56a98001ad4e169411d71b8a5afd0bbfdbe9375',
            genesisRootLE: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809',
            genesisStateCommitment: '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43',
            genesisLeafCount: 0,
            genesisLeaves: [],
            bootstrapNotes: [],
            deployTxid: 'd5e33ce23871e2fd10e4587e45c2a2d240f881454797a5bda2f094cf651fb779',
            categoryAnchorTxid: '7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021b',
            shape: 'multi6-7in-bls12381',
            txInputCount: 7,
            outputs: 3,
            carrierBytes: 210,
            curve: 'bls12-381',
            feeSats: 60000,
            holdingsSats: 1000,
            walkSats: 1000,
            stepSats: 1000,
            /* walletProverCompatible flipped TRUE 2026-12-11: the FULL
               cross-session acceptance passed (ds/ds2/t/e/u/de + the B
               receive/resume legs — every action its own Chrome session,
               resuming from the persisted sealed notes, all green, blocks
               369797-369811); the LAST chipnet entry so the defaults never
               move to it. */
            walletProverCompatible: true,
            status: 'live',
            notes: 'THE MULTI-ASSET GENERATION-4 (the owner-ruling fee-from-pool architecture: NO blanks, NO guard, NO vending, NO fee input, NO lock tx — fees carved from the actor\'s own in-pool BCH INSIDE the proof; TRANSFER = zero user inputs/outputs). Category/anchor 7593befd…, deploy d5e33ce2… @ block 367,758 (the genesis commitment 9748c184…5627b43 — category-independent, byte-identical to the mainnet pool\'s). The FIVE-CLASS MATRIX IS LIVE ON CHIPNET (Hush 2026-12-11 response, all confirmed): DS 3c9d8560… → T fe7420ff… → E 7a38fae1… (the in-proof carve) → U 7e4ee58a… (1,000 FT paid publicly) → DE 7e7d82ca… (the 9-in shape). Final state: 15 leaves, 9 live notes, 10 nullifier keys, float 424,000 sats, holdings 7,000 FT of the deposit test asset 56f3a4e1… at the DE outpoints 7e7d82ca:1-8. The proving assets: release role2-proving-assets-multi6-bls12381-v1 (zkey f58b336d…, wasm 8efdc1e0…, VK 2dead7ee… — the Worker mirror prover.nito.cash/assets/ verified). The client port: Phases A–D shipped (notes-multi6.js, multi6/wire.js, multi6/program.js — this pool\'s build e855d7ec…, multi6-action.js, multi6-witness.js — the 5-fixture byte-exact oracle, multi6-actions.js, multi6-decode.js, multi6-scan.js over the committed live fixtures tests/fixtures/pool/multi6-chipnet/). The chipnet deposit asset for the acceptance: 56f3a4e1… FT (the Hush funding offer pre-forms the DS/DE user-UTXOs byte-exactly on ask — the prep-tx pattern).',
        },
    ],
}

/* All pools for a network id (empty array if none). */
export function getPools(networkId) {
    return POOLS[networkId] || []
}

/*
 * B3 — the off-chain note delivery (the Nostr note mailbox; see
 * docs/B3-NOTE-DELIVERY-DESIGN-2026-11-27.md §3.1 + lib/pool/note-mailbox.js).
 * Per network: the relay set + the two event kinds. The relay set is a
 * DEPLOYMENT DECISION (swappable here, never a code constant). Measured
 * reachability 2026-11-27 (the apecsdev VM, the b3 acceptance probe):
 * nos.lol + nostr.mom + relay.primal.net OPEN; relay.damus.io 503s,
 * relay.offchain.pub + relay.nostr.band dead. (nos.lol is the Hush G1
 * verified pair's survivor; mom + primal are the CashShuffle research's
 * live dry-run trio.)
 * A network with NO entry runs wallet-to-wallet transfers WITHOUT the
 * off-chain delivery (the on-chain backstop remains a separate decision
 * pending the program-tolerance answer).
 */
export const NOTE_MAILBOX = {
    mainnet: {
        relays: ['wss://nos.lol', 'wss://nostr.mom', 'wss://relay.primal.net'],
        noteKind: 4321,
        receiptKind: 4322,
    },
    chipnet: {
        relays: ['wss://nos.lol', 'wss://nostr.mom', 'wss://relay.primal.net'],
        noteKind: 4321,
        receiptKind: 4322,
    },
}

/* The note-mailbox config for a network (null when the network has none). */
export function getNoteMailbox(networkId) {
    return NOTE_MAILBOX[networkId] || null
}

/* The DEFAULT pool for a network (first entry; the wallet's scan target). */
export function getDefaultPool(networkId) {
    return (POOLS[networkId] || []).find((pool) => !pool.deprecated) || null
}

/*
 * The first pool on a network the WALLET can PROVE for end-to-end
 * (SHIELD/TRANSFER/UNSHIELD via lib/pool/actions.js): its verifying-key
 * lineage must match the wallet's proving assets (lib/pool/prover.js)
 * AND its verifier program must accept the builder's input layout.
 * Today chipnet-pusd-role2 (2-out) is TRUE (its web acceptance passed
 * 2026-11-26); the 3-out flips after ITS web acceptance. The mainnet demo
 * pool and gate3 stay false (vkey lineage / step-layout, their entry notes).
 * Returns null when no pool qualifies: the UI must gate the action flows on
 * THIS, never on getPools() — a pool flips its entry's flag and the flows
 * light up with no further code change.
 */
/* The deprecated filter is enforced at EVERY enumeration entry point (the
   owner's archive ruling, 2026-12-14): archived pools are invisible to the
   UI selectors, the scan defaults, and the prover gate. */
export function getProverPool(networkId) {
    return (POOLS[networkId] || []).find((pool) => pool.walletProverCompatible === true && !pool.deprecated) || null
}

/* A pool's full covenant locking bytecode as bytes. */
export function poolLockingBytecode(pool) {
    return hexToBytes(pool.lockingBytecode)
}

/*
 * A pool's covenant CashAddress (the P2SH32 address form of the locking
 * bytecode) — the address whose Fulcrum history IS the pool's action chain
 * (every pool action pays output[0] back to the covenant).
 *
 * `lockingBytecodeToCashAddress` returns an error STRING on non-standard
 * patterns; a registry entry is malformed if that happens — throw loudly.
 */
export function poolAddress(pool, networkId) {
    const prefix = getNetwork(networkId).addressPrefix

    const result = lockingBytecodeToCashAddress({
        bytecode: poolLockingBytecode(pool),
        prefix,
    })

    if (typeof result === 'string') {
        throw new Error(`pool registry: cannot encode ${pool.id} covenant address (${result})`)
    }

    return result.address
}

/*
 * The pool covenant's ELECTRUM SCRIPTHASH (sha256 of the full locking
 * bytecode, byte-reversed, hex) — the form Fulcrum actually accepts for
 * the P2SH32 covenant addresses. The CashAddress form from poolAddress()
 * carries the hashType bits (`bitcoincash::p…`) which Fulcrum REJECTS with
 * "Invalid address" (verified live on mainnet + chipnet, 2026-11-22) —
 * every chain query for pool history MUST go through this scripthash
 * (provider.js getScripthashHistory).
 */
export function poolScripthash(pool) {
    return binToHex(new Uint8Array(sha256.hash(poolLockingBytecode(pool))).reverse())
}

/* ---- local byte helpers (no imports beyond libauth) ---- */

/* Hex string -> bytes (libauth has hexToBin; kept local for symmetry). */
function hexToBytes(hex) {
    const clean = hex.replace(/\s+/g, '')

    const out = new Uint8Array(clean.length / 2)

    for (let i = 0; i < out.length; i += 1) {
        out[i] = parseInt(clean.substr(i * 2, 2), 16)
    }

    return out
}
