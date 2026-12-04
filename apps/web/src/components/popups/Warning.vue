<template>
    <Popup :active="active">
        <section class="animate-slide-in absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-[calc(var(--max-width)-48px)] bg-list-bg rounded-[28px] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
            <header class="pt-[28px] flex justify-center">
                <span class="flex items-center justify-center w-[64px] h-[64px] rounded-full bg-error-container [&_svg]:fill-on-error-container">
                    <svgicon icon="alarm" width="34" height="34" :fill="false" :original="true"></svgicon>
                </span>
            </header>

            <section />

            <article class="px-[24px] py-[36px]">
                <slot />
            </article>

            <footer class="flex flex-col h-[158px] justify-between p-0 px-[24px] pt-[24px] pb-[12px]">
                <Button
                    @click.native="$emit('confirm')"
                    label="Yes, destroy wallet"
                    warning />

                <Button
                    @click.native="$emit('cancel')"
                    label="Cancel"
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
        Button,
        Popup,
    },
    props: {
        active: Boolean,
    },
    data: () => {
        return {
            // active: null,
        }
    },
    methods: {
        //
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the warning dialog is the canonical M3
 * "dialog with icon" — the alarm icon sits in an error-container tonal
 * circle (on-error-container tint); the card, spacing and the column
 * action footer are template utilities; no scoped CSS remains.
 */
</style>
