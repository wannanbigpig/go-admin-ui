import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/modules/system/service', () => ({
    fetchRequestLogMaskConfig: vi.fn().mockResolvedValue({
        common: [],
        request_header: [],
        request_body: [],
        response_header: [],
        response_body: [],
    }),
    updateRequestLogMaskConfig: vi.fn(),
}))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

import RequestLogMaskConfigPanel from './RequestLogMaskConfigPanel.vue'

const ActionButtonStub = defineComponent({
    name: 'XlActionButton',
    props: ['code'],
    template: '<button />',
})

describe('request log mask config permissions', () => {
    it('binds save button to the mask configuration permission', async () => {
        const wrapper = mount(RequestLogMaskConfigPanel, {
            global: {
                config: { warnHandler: vi.fn() },
                directives: { permission: () => undefined },
                stubs: { XlActionButton: ActionButtonStub },
            },
        })
        await flushPromises()

        const codes = wrapper.findAllComponents(ActionButtonStub).map((button) => button.props('code'))
        expect(codes).toEqual(['requestLog:maskConfig'])
    })
})

import { fetchRequestLogMaskConfig, updateRequestLogMaskConfig } from '@/modules/system/service'

it('blocks writes after a failed read and only saves the successfully retried config', async () => {
    vi.mocked(updateRequestLogMaskConfig).mockClear()
    vi.mocked(fetchRequestLogMaskConfig).mockRejectedValueOnce(new Error('offline'))
    const wrapper = mount(RequestLogMaskConfigPanel, {
        global: {
            config: { warnHandler: vi.fn() },
            directives: { permission: () => undefined },
            stubs: {
                XlActionButton: ActionButtonStub,
                ElForm: {
                    setup(_, { expose }) {
                        expose({ validate: () => Promise.resolve(true) })
                    },
                    template: '<form><slot /></form>',
                },
            },
        },
    })
    await flushPromises()
    const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; loadConfig: () => Promise<void> }
    expect(wrapper.findAllComponents(ActionButtonStub)).toHaveLength(0)
    await vm.handleSave()
    expect(updateRequestLogMaskConfig).not.toHaveBeenCalled()

    vi.mocked(fetchRequestLogMaskConfig).mockResolvedValueOnce({
        common: ['mobile'],
        request_header: ['x-session'],
        request_body: [],
        response_header: [],
        response_body: [],
    })
    await vm.loadConfig()
    await flushPromises()
    await vm.handleSave()
    expect(updateRequestLogMaskConfig).toHaveBeenCalledExactlyOnceWith({
        common: ['mobile'],
        request_header: ['x-session'],
        request_body: [],
        response_header: [],
        response_body: [],
    })
    wrapper.unmount()
})
