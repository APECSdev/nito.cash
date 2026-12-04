<template>
    <main class="qr block relative w-[300px] h-[300px] mx-auto">
        <!-- placeholder for QRCode -->
        <!-- NOTE (Vue 3): `v-html` overrides element children, so this div must
             stay empty (the old inner comment tripped the Vue 3 compiler). -->
        <!-- SCANNABILITY FIX: the generator emits <path fill="#ffffff"> (the
             plate) + STROKED module paths (stroke="#000000"). The old
             `[&_svg_path]:fill-bg` override re-colored the PLATE to var(--bg)
             while the modules stayed black — invisible (black-on-black) in
             dark mode ("the QR is too dark"). The QR now renders its NATIVE
             black-on-white in BOTH themes (what scanners expect), presented
             as a rounded M3 card with a hairline ring so the white plate
             reads against the light surface too. -->
        <div v-html="qr" class="absolute top-[7px] left-[7px] [&_svg]:absolute [&_svg]:top-0 [&_svg]:left-0 [&_svg]:rounded-[16px] [&_svg]:bg-white [&_svg]:ring-1 [&_svg]:ring-outline-variant"></div>

        <!-- <svg width="204" height="204" xmlns="http://www.w3.org/2000/svg">
            <path
                d="M167 10V0h26.976c5.523 0 10 4.477 10 10v27h-10V10H167zM36.976 10H10v27H0V10C0 4.477 4.477 0 10 0h26.976v10zM167
                194h26.976v-27h10v27c0 5.523-4.477 10-10 10H167v-10zm-130.024 0v10H10c-5.523 0-10-4.477-10-10v-27h10v27h26.976z" />
        </svg> -->
    </main>
</template>

<script>
/* Import components. */
import QRCode from 'qrcode'

export default {
    props: {
        value: String,
    },
    data: () => {
        return {
            // qr: null,
        }
    },
    computed: {
        qr() {
            /* Initialize (string) value. */
            let strValue = ''

            /* Initialize scanner parameters. */
            const params = {
                type: 'svg',
                width: 300,
                height: 300,
                color: {
                    dark: '#000',
                    light: '#fff'
                }
            }

            QRCode.toString(this.value, params, (err, value) => {
                if (err) {
                    return console.error('QR Code ERROR:', err)
                }

                /* Set (string) value. */
                strValue = value
            })

            /* Return (string) value. */
            return strValue
        },
    },
    mounted: function () {
        // this.qr = await QRCode.toString(this.value, {
        //     type: 'svg',
        //     width: 300,
        //     height: 300,
        //     color: {
        //         dark: '#000',
        //         light: '#fff'
        //     }
        // })
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the layout (block/relative/300x300/mx-auto,
 * the child offsets, the module tint) is utilities on the template above via
 * arbitrary child variants; no scoped CSS remains.
 */
</style>
