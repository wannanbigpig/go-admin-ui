import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { revokeOnlineSessionById } from '@/modules/log/service'
import ElementPlus, { ElMessageBox } from 'element-plus'
import AdminLogin from './adminLogin/index.vue'
import Session from './session/index.vue'

const list = vi.hoisted(() => vi.fn().mockResolvedValue({ list: [], total: 12 }))
vi.mock('@/modules/log/service', () => ({ fetchLoginLogList: list, fetchOnlineSessionList: list, fetchLoginLogDetail: vi.fn(), revokeOnlineSessionById: vi.fn() }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: () => null }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyText: vi.fn() }) }))
vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('日志独立筛选表单', () => {
    it.each([
        { page: AdminLogin, field: 'login_status', usernameIndex: 0 },
        { page: Session, field: 'is_revoked', usernameIndex: 1 },
    ])('$field 保留零值和已查询日期，翻页不提交草稿，重置清除条件', async ({ page, field, usernameIndex }) => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        const wrapper = mount(page, {
            global: {
                plugins: [ElementPlus],
                stubs: { ElSelect: true, ElOption: true, ElDatePicker: true, ElDrawer: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true, IEpWarning: true },
                directives: { permission: () => undefined },
            },
        })
        try {
            await flushPromises()
            const form = wrapper.get('.xl-search-form')
            const username = form.findAll<HTMLInputElement>('input')[usernameIndex]
            const status = wrapper.getComponent({ name: 'ElSelect' })
            const picker = wrapper.getComponent({ name: 'ElDatePicker' })
            const range = ['2026-10-05 00:00:00', '2026-10-06 23:59:59']
            const applied = { username: 'applied', [field]: 0, start_time: new Date(range[0]).toISOString(), end_time: new Date(range[1]).toISOString() }
            await username.setValue('applied')
            status.vm.$emit('update:modelValue', 0)
            picker.vm.$emit('update:modelValue', range)
            await form.trigger('submit')
            await flushPromises()
            expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 1 }))
            expect(username.element.value).toBe('applied')
            expect(status.props('modelValue')).toBe(0)
            expect(picker.props('modelValue')).toEqual(range)
            await form.trigger('submit')
            await flushPromises()
            expect(list).toHaveBeenCalledTimes(3)
            expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 1 }))

            await username.setValue('draft')
            status.vm.$emit('update:modelValue', 1)
            picker.vm.$emit('update:modelValue', [])
            await wrapper.get('.el-pagination .btn-next').trigger('click')
            await flushPromises()
            expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 2 }))
            expect(username.element.value).toBe('draft')
            await form.findAll('.xl-search-btn button')[1].trigger('click')
            await flushPromises()
            expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, username: null, [field]: null, start_time: null, end_time: null }))
            expect(username.element.value).toBe('')
            expect(status.props('modelValue')).toBe('')
            expect(picker.props('modelValue')).toEqual([])
        } finally {
            wrapper.unmount()
        }
    })
})

it('撤销会话按行锁定，取消其他会话不会解除已有锁', async () => {
    const { promise, resolve } = Promise.withResolvers<void>()
    const prompt = vi.spyOn(ElMessageBox, 'prompt').mockResolvedValueOnce({ value: 'test' } as Awaited<ReturnType<typeof ElMessageBox.prompt>>).mockRejectedValueOnce('cancel')
    vi.mocked(revokeOnlineSessionById).mockImplementationOnce(async () => {
        await promise
        return {}
    })
    const wrapper = mount(Session, { global: { plugins: [ElementPlus], stubs: { XlProTable: true }, directives: { permission: () => undefined } } })
    const vm = wrapper.vm as unknown as { handleRevoke: (row: { id: number; is_revoked?: number }) => Promise<void> }
    try {
        const pending = vm.handleRevoke({ id: 1 })
        await vm.handleRevoke({ id: 2 })
        await vm.handleRevoke({ id: 1 })
        await vm.handleRevoke({ id: 3, is_revoked: 1 })
        expect(prompt).toHaveBeenCalledTimes(2)
        expect(revokeOnlineSessionById).toHaveBeenCalledExactlyOnceWith(1, 'test')
        resolve()
        await pending
    } finally {
        resolve()
        prompt.mockRestore()
        wrapper.unmount()
    }
})
