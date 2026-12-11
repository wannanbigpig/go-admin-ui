import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ElementPlus from 'element-plus'

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }))
vi.mock('@/api/dashboard', () => ({ getDashboardMonitor: mocks.fetch }))
vi.mock('@/stores/notification', () => ({ subscribeChannel: mocks.subscribe, unsubscribeChannel: mocks.unsubscribe }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
import Monitor from './index.vue'

describe('monitor polling', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.clearAllMocks()
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    it('serializes requests and discards a response after hiding the page', async () => {
        let resolve!: (value: unknown) => void
        mocks.fetch.mockImplementationOnce(
            () =>
                new Promise((done) => {
                    resolve = done
                })
        )
        mocks.fetch.mockResolvedValue({ host: { hostname: 'fresh' } })
        const wrapper = shallowMount(Monitor, { global: { plugins: [ElementPlus] } })
        const vm = wrapper.vm as unknown as { data: unknown; loading: boolean }
        expect(vm.loading).toBe(true)
        expect(mocks.fetch).toHaveBeenCalledOnce()
        await vi.advanceTimersByTimeAsync(60000)
        expect(mocks.fetch).toHaveBeenCalledOnce()

        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
        document.dispatchEvent(new Event('visibilitychange'))
        expect((mocks.fetch.mock.calls[0][0] as AbortSignal).aborted).toBe(true)
        resolve({ host: { hostname: 'stale' } })
        await flushPromises()
        expect(vm.data).toBeNull()
        await vi.advanceTimersByTimeAsync(60000)
        expect(mocks.fetch).toHaveBeenCalledOnce()

        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        document.dispatchEvent(new Event('visibilitychange'))
        await flushPromises()
        expect(mocks.fetch).toHaveBeenCalledTimes(2)
        expect(vm.data).toEqual({ host: { hostname: 'fresh' } })
        expect(vm.loading).toBe(false)
        wrapper.unmount()
        expect(mocks.unsubscribe).toHaveBeenCalledWith('monitor', expect.any(Function))
        await vi.advanceTimersByTimeAsync(60000)
        expect(mocks.fetch).toHaveBeenCalledTimes(2)
    })
})
