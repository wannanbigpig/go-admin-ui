/// <reference types="node" />
import { createRequire } from 'node:module'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { editPermission } from '@/api/permission'
import ApiPermissions from './index.vue'

vi.mock('@/api/permission', () => ({ editPermission: vi.fn() }))
vi.mock('@/modules/apiPermission/useApiPermissionList', () => ({ useApiPermissionList: () => ({ getList: vi.fn() }) }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: () => null }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

it('接口权重保留无效的完整输入并提示，修正为整数后才提交', async () => {
    // Node 的 ESM 入口将 async-validator 的默认导出包成对象，使用 CJS 入口执行真实表单校验。
    const { default: ElementPlus }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const wrapper = mount(ApiPermissions, {
        global: {
            plugins: [ElementPlus],
            stubs: {
                PageHeading: true,
                ElLabelWrap: true,
                XlProTable: { template: '<div><slot name="operation" /></div>' },
                XlActionColumn: {
                    props: ['buttons'],
                    template: `<button class="edit" @click="buttons[0].click({ id: 7, name_zh_cn: '接口', description_zh_cn: '', sort: 10 })" />`,
                },
                XlDrawer: { props: ['onConfirm'], template: '<div><slot /><button class="save" @click="onConfirm" /></div>' },
                IAntDesignQuestionCircleOutlined: true,
            },
        },
    })
    try {
        await wrapper.get('.edit').trigger('click')
        await flushPromises()
        const input = wrapper.get<HTMLInputElement>('#api-edit-sort')
        const save = wrapper.get('.save')
        await input.setValue('12ab')
        await save.trigger('click')
        await flushPromises()
        expect(editPermission).not.toHaveBeenCalled()
        expect(input.element.value).toBe('12ab')
        await vi.waitFor(() => expect(wrapper.text()).toContain('permission.api.form.sortInvalid'))
        await input.setValue('-12')
        await save.trigger('click')
        await flushPromises()
        expect(editPermission).not.toHaveBeenCalled()
        await input.setValue('')
        await save.trigger('click')
        await flushPromises()
        expect(editPermission).toHaveBeenCalledExactlyOnceWith({ id: 7, name: '接口', description: '', sort: 0 })
    } finally {
        wrapper.unmount()
    }
})
