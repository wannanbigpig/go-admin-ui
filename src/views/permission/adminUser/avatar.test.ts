import { createRequire } from 'node:module'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { expect, it, vi } from 'vitest'
import AdminPage from './index.vue'

const mocks = vi.hoisted(() => ({
    upload: vi.fn<typeof import('@/api/auth').uploadAvatar>(),
    update: vi.fn(),
}))

vi.mock('@/api/auth', () => ({ uploadAvatar: mocks.upload }))
vi.mock('@/modules/adminUser/service', () => ({
    fetchAdminUserDetail: async (id: number) => ({ id, username: `user${id}`, nickname: `name${id}`, avatar: `avatar-${id}.png` }),
    updateAdminUserItem: mocks.update,
}))
vi.mock('@/modules/adminUser/useAdminUserList', () => ({
    useAdminUserList: () => ({ getList: vi.fn(), getDepartmentOptions: vi.fn(), departmentOptions: ref([]), toggleFullInfo: vi.fn() }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ userInfo: {} }) }))
vi.mock('@/utils/request', () => ({ isApiPayload: () => false }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: () => null }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

it('管理员头像上传阻止提前保存和重置，取消后同一行位置的新用户不接收旧结果', async () => {
    const { default: ElementPlus, ElForm }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const wrapper = mount(AdminPage, {
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: {
                PageHeading: true,
                xlProTable: { template: '<div><slot name="operation" /></div>' },
                xlActionColumn: { props: ['buttons'], template: '<button v-for="id in [10, 20]" :class="\'edit-\' + id" @click="buttons[0].click({ id }, 0)" />' },
                ElLabelWrap: true,
                IEpLoading: true,
                IEpCopyDocument: true,
                IAntDesignEyeInvisibleOutlined: true,
                IAntDesignEyeOutlined: true,
            },
        },
    })
    const upload = async (name: string) => {
        const pending = Promise.withResolvers<Awaited<ReturnType<typeof mocks.upload>>>()
        mocks.upload.mockReturnValueOnce(pending.promise)
        const input = wrapper.get('input[type="file"]')
        Object.defineProperty(input.element, 'files', { configurable: true, value: [new File(['image'], name, { type: 'image/png' })] })
        await input.trigger('change')
        await flushPromises()
        return async () => {
            pending.resolve({ url: name, path: name, origin_name: name })
            await flushPromises()
        }
    }
    const submit = () => wrapper.get('.drawer-footer button:last-child')
    const reset = () => wrapper.get('.drawer-footer button:first-child')
    const avatar = () => wrapper.getComponent(ElForm).props('model')?.avatar
    try {
        await wrapper.get('.edit-10').trigger('click')
        await flushPromises()
        const finishFirst = await upload('first.png')
        expect(submit().attributes('disabled')).toBeDefined()
        expect(reset().attributes('disabled')).toBeDefined()
        await submit().trigger('click')
        expect(mocks.update).not.toHaveBeenCalled()
        await wrapper.get('.drawer-footer button:nth-child(2)').trigger('click')
        await wrapper.get('.edit-20').trigger('click')
        await flushPromises()
        expect(avatar()).toBe('avatar-20.png')
        const finishSecond = await upload('second.png')
        await finishFirst()
        expect(avatar()).toBe('avatar-20.png')
        expect(submit().attributes('disabled')).toBeDefined()
        await finishSecond()
        expect(avatar()).toBe('second.png')
        await reset().trigger('click')
        await flushPromises()
        expect(avatar()).toBe('avatar-20.png')
        const finishFinal = await upload('final.png')
        await finishFinal()
        await submit().trigger('click')
        await flushPromises()
        expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ id: 20, avatar: 'final.png' })
    } finally {
        wrapper.unmount()
    }
})
