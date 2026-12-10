/* the multi6 acceptance wallets (SCRATCH, gitignored dir): CSPRNG entropy →
   BIP39 mnemonic → the chipnet P2PKH address (the app's exact chain:
   mnemonicToSeedSync → HDKey m/44'/145'/0'/0/0 → publicKeyToP2pkhCashAddress). */
import { randomBytes } from 'node:crypto'
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync, entropyToMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import { publicKeyToP2pkhCashAddress } from '@bitauth/libauth'
import { writeFileSync } from 'node:fs'

const make = (label) => {
    const entropy = randomBytes(32)
    const mnemonic = entropyToMnemonic(entropy, wordlist)
    const seed = mnemonicToSeedSync(mnemonic)
    const node = HDKey.fromMasterSeed(seed).derive("m/44'/145'/0'/0/0")
    const { address } = publicKeyToP2pkhCashAddress({ publicKey: node.publicKey, prefix: 'bchtest' })
    return { label, entropyHex: entropy.toString('hex'), mnemonic, address }
}

const wallets = { walletA: make('the multi6 acceptance ACTOR (DS x2 -> T -> E -> U -> DE)'), walletB: make('the E-recipient (the cross-wallet transfer target)') }
writeFileSync('/Workspace/apecsdev/.secrets/multi6-acceptance-wallets.json', JSON.stringify(wallets, null, 2))
console.log('A', wallets.walletA.address)
console.log('B', wallets.walletB.address)
