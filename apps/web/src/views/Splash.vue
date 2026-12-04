<template>
    <!-- Fixed branded navy canvas: the light text stack below stays >=10:1
       against it in BOTH themes (bg-primary flips too light in dark mode). -->
    <main class="relative flex flex-col items-center min-h-full bg-[#111418] text-primary-fg px-0 pb-[36px] overflow-x-hidden">
        <BlazeBanner />

        <!-- Decorative background: soft radial glows (pure CSS, GPU-cheap). -->
        <div class="absolute w-[340px] h-[340px] -left-[120px] top-[10%] rounded-full blur-[60px] opacity-20 bg-[radial-gradient(circle,#83d2ff_0%,transparent_70%)] animate-drift pointer-events-none" aria-hidden="true"></div>
        <div class="absolute w-[300px] h-[300px] -right-[110px] bottom-[6%] rounded-full blur-[60px] opacity-20 bg-[radial-gradient(circle,#dfe2ff_0%,transparent_70%)] animate-drift-reverse pointer-events-none" aria-hidden="true"></div>
        <div class="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] bg-[length:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" aria-hidden="true"></div>

        <!-- Hero block (real line-heights + explicit gaps: no collapsed boxes). -->
        <div class="relative z-10 flex flex-col items-center gap-[16px] md:gap-[20px] pt-[5vh] flex-1 w-full">
            <div class="animate-rise">
                <svgicon icon="carnival" width="60" height="60" :fill="false" :original="true"></svgicon>
            </div>

            <h1 class="text-center text-[30px] md:text-[44px] leading-[1.15] font-semibold uppercase tracking-[0.32em] animate-rise [animation-delay:120ms]">
                Nito.cash
            </h1>

            <h2 class="text-center text-[15px] md:text-[18px] leading-[1.3] font-semibold tracking-[0.32em] text-[#a8c7fa] animate-rise [animation-delay:240ms]">
                Hush Your Money™
            </h2>

            <h3 class="text-center text-[12px] md:text-[14px] leading-[1.4] font-medium tracking-[0.28em] text-[#d3e3fd] animate-rise [animation-delay:240ms]">
                (Developer Preview)
            </h3>
        </div>

        <!-- Mascot (wrapper sized to the 194:242 artwork aspect so the
             Animation container, which has no intrinsic width, doesn't collapse) -->
        <div class="relative z-10 h-[210px] w-[168px] md:h-[250px] md:w-[200px] my-[8px] animate-rise [animation-delay:120ms] shrink-0 [&_svg]:h-full">
            <Animation type="rocketman" />
        </div>

        <!-- Footer block -->
        <div class="relative z-10 flex flex-col items-center gap-[12px] pb-[10px] animate-rise [animation-delay:360ms]">
            <p class="text-[15px] leading-[1.4] text-[#d3e3fd]">
                Launching soon
                <span class="tracking-[0.1em]">{{ '...'.substr(0, index) }}</span>
            </p>

            <button
                @click="$router.push('connect')"
                class="text-[14px] leading-[20px] tracking-[0.1px] font-medium text-[#a8c7fa] underline underline-offset-4 bg-transparent hover:text-white transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)]"
            >
                Connect an external wallet →
            </button>
        </div>
    </main>
</template>

<script>
/* Import components. */
import BlazeBanner from '@/components/BlazeBanner.vue'
import { Animation } from '@/components'

/* Import icons. */
import '@/compiled-icons/carnival'

export default {
    components: {
        BlazeBanner,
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
 * M3 REDESIGN (Tailwind-only): the brand hero keeps its dark-surface canvas
 * with the M3 tertiary/secondary glows (retinted from the legacy cyan/amber)
 * as utilities; the entrance choreography is the shared --animate-rise token
 * with per-element delay utilities; the rocketman svg sizing is an arbitrary
 * child variant. No scoped CSS remains.
 */
</style>
