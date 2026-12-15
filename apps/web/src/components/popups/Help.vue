<template>
    <Popup :active="active" solid>
        <section class="help-card absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-48px)] max-w-[calc(var(--max-width)-48px)] max-h-[calc(100%-48px)] overflow-y-auto bg-list-bg rounded-[28px] shadow-[0_12px_40px_rgba(0,0,0,0.25)] [-webkit-overflow-scrolling:touch]">
            <header class="pt-[24px] px-[24px] text-center text-[24px] leading-[32px] font-normal text-fg">Help</header>

            <article class="px-[24px] pt-[20px] pb-[8px]">
                <h4 class="text-[16px] leading-[24px] font-medium text-fg mb-[4px]">Receiving</h4>
                <p class="text-[14px] leading-[20px] text-fg-muted mb-[14px]">
                    This ONE address receives BOTH Bitcoin Cash (BCH) and ParyonUSD (PUSD) —
                    send either to it. Share the QR code or the shareable link; the sender
                    scans or opens it and pays from any wallet.
                </p>

                <h4 class="text-[16px] leading-[24px] font-medium text-fg mb-[4px]">Privacy (the shielded pool)</h4>
                <p class="text-[14px] leading-[20px] text-fg-muted mb-[14px]">
                    On the Nito Cash wallet you can SHIELD PUSD into the shielded pool, then
                    TRANSFER it to another delivery point and UNSHIELD it back out. Shielded
                    actions mask the sender, the receiver and the amount — only the pool's
                    covenant transaction is public.
                </p>

                <h4 class="text-[16px] leading-[24px] font-medium text-fg mb-[4px]">Backups</h4>
                <p class="text-[14px] leading-[20px] text-fg-muted mb-[14px]">
                    Back up your wallet early — Settings → Wallet → Create SeedVault shows the
                    recovery phrase (12 or 24 words). It is the ONLY way to restore this wallet, and
                    anyone holding it can spend your funds: never share it. The seed phrase is a
                    complete backup: shielded PUSD notes are delivered on-chain, so a restored wallet
                    recovers them by scanning — no separate note files are ever needed.
                </p>

                <h4 class="text-[16px] leading-[24px] font-medium text-fg mb-[4px]">Network</h4>
                <p class="text-[14px] leading-[20px] text-fg-muted mb-[6px]">
                    You are on <strong>{{ networkLabel }}</strong>. Switch networks in
                    Settings — the app reloads and re-derives every address against the
                    active network.
                </p>
            </article>

            <footer class="flex justify-center pt-[4px] pb-[24px]">
                <Button
                    @click.native="$emit('close-help')"
                    label="Got it"
                    blank />
            </footer>
        </section>
    </Popup>
</template>

<script>
/* Import popup manager. */
import Popup from './Popup'

/* Import components. */
import { Button } from '@/components'

export default {
    components: {
        Popup,
        Button,
    },
    props: {
        /* Visibility is owned by the HEADER (its info button); one-way
           data flow — closing emits `close-help` back to the parent. */
        active: [Boolean, String],
    },
    computed: {
        /* Which network the user is currently on (part of the help copy). */
        networkLabel() {
            return this.$store?.state?.profile?.net === 'chipnet'
                ? 'Chipnet (testnet)'
                : 'Mainnet'
        },
    },
}
</script>
