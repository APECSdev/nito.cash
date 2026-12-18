<template>
    <!-- Fixed branded navy canvas: the `.brand-canvas` token block (tailwind.css)
         keeps this stage + its full palette IDENTICAL in BOTH themes — the old
         `text-primary-fg` stack was #062e6f-on-navy (invisible) in dark mode.
         NO hardcoded colors remain (makeover ruling 5). -->
    <main class="brand-canvas relative flex flex-col items-center min-h-full bg-canvas-bg text-canvas-fg px-0 pb-[36px] overflow-x-hidden">
        <!-- Decorative background: soft radial glows in the carnival trio
             (pure CSS, GPU-cheap, token-driven). -->
        <div class="absolute w-[340px] h-[340px] -left-[120px] top-[10%] rounded-full blur-[60px] opacity-20 bg-[radial-gradient(circle,var(--brand-teal)_0%,transparent_70%)] animate-drift pointer-events-none" aria-hidden="true"></div>
        <div class="absolute w-[300px] h-[300px] -right-[110px] bottom-[6%] rounded-full blur-[60px] opacity-20 bg-[radial-gradient(circle,var(--canvas-accent)_0%,transparent_70%)] animate-drift-reverse pointer-events-none" aria-hidden="true"></div>
        <div class="absolute inset-0 pointer-events-none bg-[linear-gradient(var(--canvas-grid)_1px,transparent_1px),linear-gradient(90deg,var(--canvas-grid)_1px,transparent_1px)] bg-[length:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" aria-hidden="true"></div>

        <!-- Hero block (real line-heights + explicit gaps: no collapsed boxes). -->
        <div class="relative z-10 flex flex-col items-center gap-[16px] md:gap-[20px] pt-[5vh] flex-1 w-full">
            <div class="animate-rise">
                <svgicon icon="carnival" width="60" height="60" :fill="false" :original="true"></svgicon>
            </div>

            <h1 class="text-center text-[30px] md:text-[44px] leading-[1.15] font-semibold uppercase tracking-[0.32em] animate-rise [animation-delay:120ms]">
                Nito Cash
            </h1>

            <h2 class="text-center text-[15px] md:text-[18px] leading-[1.3] font-semibold tracking-[0.32em] text-canvas-accent animate-rise [animation-delay:240ms]">
                Hush Your Money™
            </h2>

            <h3 class="text-center text-[12px] md:text-[14px] leading-[1.4] font-medium tracking-[0.28em] text-canvas-fg/90 animate-rise [animation-delay:240ms]">
                (Developer Preview)
            </h3>
        </div>

        <!-- THE BRAND MASK (makeover 2026-12-15): an ORIGINAL inline-SVG
             masquerade hero in the carnival mark's own palette — the
             brand-canvas token trio (teal/gold/coral, promoted from the
             logo's colors). It REPLACES the inherited fork's `rocketman`
             Lottie (ruling 1): no JS, no Lottie, no asset fetch; the soft
             float is the shared --animate-drift token, the entrance is the
             shared --animate-rise choreography. -->
        <div class="relative z-10 w-[260px] h-[210px] md:w-[310px] md:h-[250px] my-[10px] animate-rise [animation-delay:120ms] shrink-0">
            <div class="absolute inset-0 animate-drift">
                <svg class="h-full w-full" viewBox="0 0 260 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="The Nito masquerade mark">
                    <!-- The soft halo behind the mask. -->
                    <circle cx="130" cy="102" r="92" class="fill-canvas-accent/10 blur-[16px]" />

                    <!-- The mask: luminous line-art on the navy stage. -->
                    <path d="M130 54 C110 42 74 44 54 62 C38 78 32 104 38 128 C44 150 72 164 100 156 C114 152 124 144 130 138 C136 144 146 152 160 156 C188 164 216 150 222 128 C228 104 222 78 206 62 C186 44 150 42 130 54 Z"
                        class="fill-canvas-accent/10 stroke-canvas-accent" stroke-width="2.5" stroke-linejoin="round" />

                    <!-- The eye cutouts: the navy stage shows through ("hush"). -->
                    <path d="M68 98 C76 86 98 84 110 96 C112 110 100 122 82 120 C70 116 64 108 68 98 Z"
                        class="fill-canvas-bg stroke-canvas-accent/80" stroke-width="1.5" stroke-linejoin="round" />
                    <path d="M192 98 C184 86 162 84 150 96 C148 110 160 122 178 120 C190 116 196 108 192 98 Z"
                        class="fill-canvas-bg stroke-canvas-accent/80" stroke-width="1.5" stroke-linejoin="round" />

                    <!-- The ribbons: the carnival trio streaming from the wings. -->
                    <path d="M40 118 C24 140 18 166 24 194" class="stroke-brand-teal" stroke-width="3" stroke-linecap="round" />
                    <path d="M52 134 C40 156 36 176 38 198" class="stroke-brand-gold" stroke-width="3" stroke-linecap="round" />
                    <path d="M220 118 C236 140 242 166 236 194" class="stroke-brand-coral" stroke-width="3" stroke-linecap="round" />
                    <path d="M208 134 C220 156 224 176 222 198" class="stroke-brand-teal" stroke-width="3" stroke-linecap="round" />

                    <!-- The confetti: four-point twinkles + dots in the trio. -->
                    <path d="M46 45 Q46 52 53 52 Q46 52 46 59 Q46 52 39 52 Q46 52 46 45 Z" class="fill-brand-gold" />
                    <path d="M216 40 Q216 46 222 46 Q216 46 216 52 Q216 46 210 46 Q216 46 216 40 Z" class="fill-brand-coral" />
                    <path d="M196 72 Q196 76 200 76 Q196 76 196 80 Q196 76 192 76 Q196 76 196 72 Z" class="fill-brand-teal" />
                    <path d="M66 74 Q66 78 70 78 Q66 78 66 82 Q66 78 62 78 Q66 78 66 74 Z" class="fill-canvas-accent" />
                    <circle cx="30" cy="92" r="2.5" class="fill-brand-teal/80" />
                    <circle cx="234" cy="88" r="2.5" class="fill-brand-gold/80" />
                    <circle cx="88" cy="40" r="2" class="fill-brand-coral/80" />
                    <circle cx="172" cy="38" r="2" class="fill-canvas-accent/80" />
                </svg>
            </div>
        </div>

        <!-- Footer block -->
        <div class="relative z-10 flex flex-col items-center gap-[12px] pb-[10px] animate-rise [animation-delay:360ms]">
            <p class="text-[15px] leading-[1.4] text-canvas-fg">
                Launching soon
                <span class="tracking-[0.1em]">{{ '...'.substr(0, index) }}</span>
            </p>

            <button
                @click="$router.push('connect')"
                class="text-[14px] leading-[20px] tracking-[0.1px] font-medium text-canvas-accent underline underline-offset-4 bg-transparent hover:text-canvas-fg transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)]"
            >
                Connect an external wallet →
            </button>
        </div>
    </main>
</template>

<script>
/* Import components. */
import { Animation } from '@/components'

/* Import icons. */
import '@/compiled-icons/carnival'

export default {
    components: {
        Animation,
    },
    data: () => {
        return {
            index: 0,
            frame: 0,
            redirectTimer: null,
        }
    },
    methods: {
        loop() {
            if (this.frame % 10 === 0) {
                this.index = this.index === 3 ? 0 : this.index + 1
            }
            this.frame = requestAnimationFrame(this.loop)
        },
    },
    mounted: function () {
        /* Start animation loop. */
        this.loop()

        /* Load setup. */
        this.redirectTimer = setTimeout(() => {
            this.$router.replace('setup')
        }, 3000)
    },
    beforeUnmount() {
        /* Cleanup animation frame + redirect timer (the timer previously
           leaked past destroy and hijacked routes navigated away from Splash). */
        cancelAnimationFrame(this.frame)
        clearTimeout(this.redirectTimer)
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the brand hero is a theme-FIXED navy stage via
 * the `.brand-canvas` token block (tailwind.css) — every color on this view
 * (canvas, text trio, glows, grid, the masquerade artwork) resolves through
 * brand-canvas tokens, so the splash renders IDENTICALLY in light + dark and
 * NO hardcoded color remains. The entrance choreography is the shared
 * --animate-rise token with per-element delay utilities; the masquerade hero
 * (the rocketman replacement, makeover ruling 1) floats on --animate-drift.
 * No scoped CSS remains.
 */
</style>
