<template>
    <!-- M3 SWITCH (m3.material.io/components/switch): track 52x32 with the
         2px outline border unchecked / primary filled checked; thumb 16px
         outline-coloured unchecked, 24px onPrimary-coloured checked; the
         emphasized motion curve. The `toggle` / `knob` / `active` / `disabled`
         marker classes are kept (unit tests assert them) and the
         `active && !disabled` position conditional preserves the original
         DISABLED-override behaviour exactly. -->
    <div class="toggle block relative w-[52px] h-[32px] rounded-full cursor-pointer transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
        @click="update"
        :class="[{ disabled },
            disabled ? 'pointer-events-none opacity-[0.38]' : '',
            active
                ? 'bg-primary border border-solid border-transparent'
                : 'bg-surface-variant border border-solid border-outline']">
        <div class="knob absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
            :class="[{ active },
                (active && !disabled)
                    ? 'left-[4px] w-[24px] h-[24px] bg-primary-fg opacity-100'
                    : 'left-[8px] w-[16px] h-[16px] bg-outline opacity-100']" />
    </div>
</template>

<script>
export default {
    props: {
        disabled: Boolean,
        on: Boolean,
    },
    data: () => {
        return {
            selectedPos: null,
        }
    },
    computed: {
        active: function () {
            return this.selectedPos !== null ? this.selectedPos : this.on
        }
    },
    methods: {
        update() {
            /* Initialize selected position (if necessary). */
            if (this.selectedPos === null) {
                this.selectedPos = this.on
            }

            /* Toggle position. */
            this.selectedPos = !this.selectedPos

            /* Notify any (listening) parent of the (new) position. */
            // NOTE: Backward-compatible — existing usages (eg. Dark mode,
            //       Notifications) attach no listener and are unaffected.
            this.$emit('toggle', this.selectedPos)
        }
    },

}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the switch geometry, track/thumb colors and
 * the state branches are utilities on the template above. The marker classes
 * (`toggle`, `knob`, `active`, `disabled`) are kept as state hooks; the
 * `active && !disabled` knob conditional preserves the original
 * `.toggle.disabled .knob.active` override (a disabled switch renders its
 * knob in the inactive position/colour even when `active`).
 */
</style>
