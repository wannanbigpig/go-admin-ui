import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ElementPlus, { ElForm } from 'element-plus'
import Drawer from '@/components/drawer/index.vue'

vi.mock('vue-i18n', async (original) => ({
    ...(await original<typeof import('vue-i18n')>()),
    useI18n: () => ({ locale: { value: 'zh-CN' }, t: (key: string) => key }),
}))
vi.mock('vue-router', async (original) => ({
    ...(await original<typeof import('vue-router')>()),
    useRoute: () => ({ path: '/system/config', query: {} }),
    useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: () => true, getButtonInfoFull: () => null }) }))
vi.mock('@/composables/useDictOptions', () => ({ useDictOptions: () => ({ options: ref([]), tagMap: ref({}), load: vi.fn() }) }))
vi.mock('@/composables/useListPage', () => ({
    useListPage: () => ({
        loading: ref(false),
        items: ref([]),
        pagination: {},
        getList: vi.fn(),
        handleSearch: vi.fn(),
        handleReset: vi.fn(),
        handleSortChange: vi.fn(),
    }),
}))
vi.mock('@/modules/system/service', () => ({
    fetchSystemConfigList: vi.fn(),
    fetchSystemConfigDetail: vi.fn().mockImplementation((id: number) =>
        Promise.resolve({
            id,
            config_key: `test.key${id}`,
            config_name_i18n: { 'zh-CN': 'Name' },
            config_value: `Saved ${id}`,
        })
    ),
    addSystemConfig: vi.fn(),
    modifySystemConfig: vi.fn(),
    removeSystemConfig: vi.fn(),
    refreshSystemConfig: vi.fn(),
}))
import ConfigPage from './index.vue'

it('resets a lazily opened config drawer to its loaded details', async () => {
    const wrapper = mount(ConfigPage, {
        attachTo: document.body,
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: {
                XlProTable: true,
                XlActionButton: true,
                XlActionButtons: true,
                XlI18nInput: true,
                ElSelect: true,
                ElOption: true,
                ElTabs: { template: '<div><slot /></div>' },
                ElTabPane: { template: '<div><slot /></div>' },
                SystemStorageConfigPanel: true,
                SmsConfigPanel: true,
                RequestLogMaskConfigPanel: true,
                teleport: true,
            },
        },
    })
    await flushPromises()
    const vm = wrapper.vm as unknown as {
        openEditDrawer: (row: { id: number }) => Promise<void>
        openCreateDrawer: () => Promise<void>
        showDrawer: boolean
        formData: { config_value: string }
    }
    try {
        for (const id of [81, 82, 82]) {
            await vm.openEditDrawer({ id })
            await flushPromises()
            expect(typeof wrapper.findComponent(Drawer).props('formRef')?.resetFields).toBe('function')
            expect(wrapper.findComponent(ElForm).vm.fields.length).toBeGreaterThan(0)
            const value = wrapper.find('textarea')
            expect(value.element.value).toBe(`Saved ${id}`)
            await value.setValue('edited')
            await wrapper
                .findAll('button')
                .find((button) => button.text() === 'common.actions.reset')!
                .trigger('click')
            await flushPromises()
            expect(vm.formData.config_value).toBe(`Saved ${id}`)
            vm.showDrawer = false
            await flushPromises()
        }
        await vm.openCreateDrawer()
        await flushPromises()
        await wrapper.find('textarea').setValue('new draft')
        await wrapper
            .findAll('button')
            .find((button) => button.text() === 'common.actions.reset')!
            .trigger('click')
        await flushPromises()
        expect(vm.formData.config_value).toBe('')
    } finally {
        wrapper.unmount()
    }
})
