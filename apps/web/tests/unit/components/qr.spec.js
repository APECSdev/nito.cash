/* Unit tests for the QR component's SCANNABILITY fix: the generator's
 * NATIVE black-on-white must render in BOTH themes. The old
 * `[&_svg_path]:fill-bg` override re-colored the white PLATE path to
 * var(--bg) while the module paths (which are STROKED, #000000) stayed
 * black — invisible in dark mode. The component must NOT re-color paths;
 * the plate stays #ffffff and the modules stay stroked black, presented
 * as a rounded white card (rounded + ring utilities on the svg).
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import QR from '@/components/QR.vue'

describe('components/QR.vue', () => {
    it('renders the native white plate + black stroked modules (no path re-coloring)', () => {
        const wrapper = mount(QR, {
            props: { value: 'bitcoincash:qztest' },
        })

        const svg = wrapper.find('svg')
        expect(svg.exists()).toBe(true)

        /* The generator's PLATE path keeps its explicit white fill. */
        expect(svg.html()).toContain('fill="#ffffff"')

        /* The MODULE paths keep their explicit black stroke. */
        expect(svg.html()).toContain('stroke="#000000"')

        /* The scannability bug: NO path re-coloring utility on the host
           div (the old [&_svg_path]:fill-bg darkened the PLATE to var(--bg)
           while the modules stayed black — invisible in dark mode). */
        const hostDiv = wrapper.find('div')
        const hostClasses = hostDiv.attributes('class') || ''
        expect(hostClasses).not.toContain('fill-bg')
        expect(svg.html()).not.toContain('fill="var(--bg)"')
    })

    it('presents the QR as a rounded white card (the M3 utilities on the host div)', () => {
        const wrapper = mount(QR, {
            props: { value: 'bitcoincash:qztest' },
        })

        /* The [&_svg]:* arbitrary variants style the injected svg via a
           DESCENDANT selector — the classes live on the host div, and the
           svg itself carries no class list. */
        const hostDiv = wrapper.find('div')
        const hostClasses = hostDiv.attributes('class') || ''

        expect(hostClasses).toContain('[&_svg]:rounded-[16px]')
        expect(hostClasses).toContain('[&_svg]:bg-white')
        expect(hostClasses).toContain('[&_svg]:ring-1')
        expect(hostClasses).toContain('[&_svg]:ring-outline-variant')
    })
})
