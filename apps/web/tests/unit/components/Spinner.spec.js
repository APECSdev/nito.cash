/* Import test utilities. */
import { shallowMount } from '@vue/test-utils'

/* Import component. */
import Spinner from '@/components/Spinner.vue'

/* Describe test. */
describe('Spinner.vue', () => {
    /* Initialize wrapper. */
    const wrapper = shallowMount(Spinner)

    it('is a registered component', () => {
        expect(wrapper.exists()).toBeTruthy()
    })

    it('renders a figure container', () => {
        expect(wrapper.find('figure').exists()).toBeTruthy()
    })

    /* M3 circular progress: a single rotating arc (the legacy 8-dot
       choreography is retired with the M3 makeover). */
    it('renders the M3 rotating arc', () => {
        expect(wrapper.findAll('figure > div').length).toBe(1)
        expect(wrapper.find('figure > div').classes()).toEqual(expect.arrayContaining(['animate-spin', 'rounded-full']))
    })
})
