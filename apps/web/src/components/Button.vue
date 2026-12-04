<template>
    <button :class="[buttonClasses, classObject]">
        {{ loading ? loadingLabel : label }}
    </button>
</template>

<script>
export default {
    /*
     * NOTE (Vue 3): the compiler strips the `.native` modifier, so every
     *       parent handler (`@click.native="..."` / `@click="..."`) arrives as
     *       a plain `onClick` prop. `click` must therefore NOT be declared in
     *       `emits`: a declared emit is filtered OUT of attrs fallthrough, and
     *       this component never `$emit`s one — every call site's handler
     *       would silently never fire (verified empirically on vue 3.5.43).
     *       With no `emits` entry, the listener falls through onto the inner
     *       `<button>` and fires as a native click, keeping all call sites
     *       unchanged.
     */

    props: {
        label: String,
        loadingLabel: String,

        blank: Boolean,
        disabled: Boolean,
        double: Boolean,
        list: Boolean,
        loading: Boolean,
        secondary: Boolean,
        small: Boolean,
        warning: Boolean,
    },
    computed: {
        classObject: function () {
            return {
                blank: this.blank,
                disabled: this.disabled,
                double: this.double,
                list: this.list,
                loading: this.loading,
                secondary: this.secondary,
                small: this.small,
                warning: this.warning,
            }
        },

        /*
         * Phase D: the base button + variant styles (formerly scoped CSS) are
         * emitted as Tailwind utilities here, built fully conditionally so no
         * two same-property utilities ever compete in the cascade (one bg/color
         * branch, one height/font-size branch, one radius branch). The marker
         * classes in `classObject` are kept (unit tests assert them) but now
         * carry no scoped CSS — EXCEPT `double`, whose `button.double +
         * button.double` sibling override remains as scoped CSS (a sibling
         * relationship that cannot be expressed per-instance in utilities).
         */
        buttonClasses: function () {
            /* M3 BUTTONS (m3.material.io/components/buttons): the four
               canonical variants mapped onto the existing props —
                 filled  (default)   : primary / onPrimary
                 tonal   (`secondary`): secondaryContainer / onSecondaryContainer
                 outlined(`blank`)    : primary text + outline border
                 error   (`warning`)  : error / onError
               Full-pill shape, label-large type (medium weight), the M3
               state-layer hovers (via the precomputed `*-hover` tokens /
               8%-on-color overlays), M3 elevation-1 ON HOVER ONLY (filled
               buttons rest FLAT), the M3 disabled treatment (container
               onSurface@12%, content onSurface@38%), and the emphasized
               motion curve. Marker classes for the variants still live in
               `classObject`. */
            const c = [
                'block',
                'w-full',
                'rounded-full',
                'font-medium',
                'tracking-[0.01em]',
                'transition-[background-color,box-shadow,transform,opacity]',
                'duration-200',
                'ease-[cubic-bezier(0.2,0,0,1)]',
                'active:scale-[0.985]',
                'focus-visible:ring-2',
                'focus-visible:ring-ring',
            ]

            /* Background + foreground (mutually exclusive; disabled wins —
               the M3 disabled treatment replaces the variant colors). */
            if (this.disabled) {
                if (this.blank) {
                    c.push('bg-transparent', 'border', 'border-solid', 'border-fg/12', 'text-fg/40')
                } else {
                    c.push('bg-fg/12', 'text-fg/40')
                }
            } else if (this.blank) {
                c.push('bg-transparent', 'border', 'border-solid', 'border-outline', 'text-primary',
                    'hover:bg-primary/8', 'active:bg-primary/12')
            } else if (this.secondary) {
                c.push('bg-secondary', 'text-secondary-fg', 'hover:bg-secondary-hover')
            } else if (this.warning) {
                c.push('bg-warning', 'text-warning-fg', 'hover:bg-warning-hover')
            } else {
                c.push('bg-primary', 'text-primary-fg', 'hover:bg-primary-hover')
            }

            /* Font-size + height (`small` always 45px/13px, else 58px/14px with
               the max-height:600px -> 52px override via the `short` variant).
               (Enlarged from 54px/14px — the full-bleed phone/tablet shell
               made the CTAs read small on modern devices.) */
            if (this.small) {
                c.push('text-[13px]', 'h-[45px]')
            } else {
                c.push('text-[14px]', 'h-[58px]', 'short:h-[52px]')
            }

            /* Elevation: M3 filled/tonal/error buttons rest FLAT and gain
               elevation level 1 on hover only. Outlined never elevates. */
            if (!this.disabled && !this.loading && !this.blank) {
                c.push('hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)]')
            }

            /* State. */
            if (this.loading) c.push('pointer-events-none')
            if (this.disabled) c.push('pointer-events-none')

            return c
        }
    }
}
</script>

<style scoped>
/*
 * Phase D: the base button and every variant (`secondary`, `warning`, `small`,
 * `loading`, `disabled`, `blank`, the `max-height:600px` height override and
 * the `:hover` states) are converted to Tailwind utilities in the
 * `buttonClasses` computed above.
 *
 * REDESIGN: the old `button.double + button.double` adjacent-sibling join
 * (flush halves with a 0-radius inner corner + 1px divider — the “buttons
 * touching” effect) is GONE. Both pair members are now fully-rounded pills;
 * their spacing comes from the Footer's flex gap, and the pair still splits
 * the row evenly because each member keeps `w-full` (flex-shrink halves
 * them around the gap).
 */
</style>
