/* Unit tests for the Help popup (popups/Help.vue) — the REAL help content
 * (receiving / the shielded pool / backups / the active network) + the
 * HEADER wiring: the top-right info button opens it, `close-help` closes.
 * NOTE (VTU v2): Popup is left UN-stubbed under shallowMount so its default
 * slot (which carries the content) actually renders.
 */
import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import Help from '@/components/popups/Help.vue'

/* The Button stub renders its label PROP (the real Button renders `label`,
   not slot content). */
const buttonStub = { props: ['label'], template: '<button @click="$emit(\'click.native\')">{{ label }}</button>' }

describe('popups/Help.vue', () => {
    let wrapper

    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        wrapper = shallowMount(Help, {
            props: { active: true },
            global: {
                mocks: { $store: getStoreFacade() },
                stubs: { Popup: false, Button: buttonStub },
            },
        })
    })

    it('is a registered component', () => {
        expect(wrapper.exists()).toBeTruthy()
    })

    it('renders inside a solid Popup', () => {
        const popup = wrapper.find('.popup')

        expect(popup.exists()).toBeTruthy()
        expect(popup.classes()).toContain('solid')
    })

    it('renders the REAL help sections (no more placeholder)', () => {
        expect(wrapper.text()).not.toContain('help me!')

        expect(wrapper.text()).toContain('Receiving')
        expect(wrapper.text()).toContain('ONE address receives BOTH Bitcoin Cash (BCH) and ParyonUSD (PUSD)')

        expect(wrapper.text()).toContain('Privacy (the shielded pool)')
        expect(wrapper.text()).toContain('SHIELD')
        expect(wrapper.text()).toContain('UNSHIELD')

        expect(wrapper.text()).toContain('Backups')
        expect(wrapper.text()).toContain('recovery phrase')

        expect(wrapper.text()).toContain('Network')
    })

    it('labels the active network from the profile state', async () => {
        expect(wrapper.text()).toContain('Mainnet')

        getStoreFacade().commit('profile/setNetwork', 'chipnet')
        await new Promise((r) => setTimeout(r, 20))

        expect(wrapper.text()).toContain('Chipnet (testnet)')
    })

    it('emits close-help from the Got it button', async () => {
        const gotIt = wrapper.findAll('button').find((b) => b.text() === 'Got it')
        expect(gotIt).toBeTruthy()

        await gotIt.trigger('click')

        expect(wrapper.emitted('close-help')).toBeTruthy()
    })
})
