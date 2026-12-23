import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { NotificationAudienceType } from '@/types/notification'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'

const mocks = vi.hoisted(() => ({ send: vi.fn(), push: vi.fn(), validate: vi.fn(), hasPermission: vi.fn() }))
vi.mock('@/modules/system/service', () => ({ dispatchSystemNotification: mocks.send }))
vi.mock('@/utils/auth', () => ({ hasPermission: mocks.hasPermission }))
vi.mock('@/router', () => ({ default: { push: mocks.push } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('@/composables/useSubmitLock', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/composables/useSubmitLock')>()
    return { useSubmitLock: () => actual.useSubmitLock(0) }
})
import NotificationManage from './index.vue'

const FormStub = defineComponent({
    setup(_, { expose }) {
        expose({ validate: mocks.validate, clearValidate: vi.fn() })
    },
    template: '<form><slot /></form>',
})
const mountPage = () => shallowMount(NotificationManage, { global: { plugins: [ElementPlus], stubs: { ElForm: FormStub }, directives: { permission: () => undefined } } })
interface PageVM {
    handleSubmit: () => Promise<void>
    submitting: boolean
    form: { title: string; user_ids_text: string; audience_type: NotificationAudienceType }
}

describe('notification send confirmation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.hasPermission.mockReturnValue(true)
        mocks.validate.mockResolvedValue(true)
        mocks.send.mockResolvedValue({})
    })
    it('keeps one confirmation and one send while repeatedly submitted', async () => {
        let confirm!: (value: Awaited<ReturnType<typeof ElMessageBox.confirm>>) => void
        const confirmation = new Promise<Awaited<ReturnType<typeof ElMessageBox.confirm>>>((resolve) => {
            confirm = resolve
        })
        const spy = vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(confirmation)
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        vm.form.title = 'Maintenance'
        vm.form.audience_type = 2
        vm.form.user_ids_text = '12,12,13'
        const first = vm.handleSubmit()
        await flushPromises()
        await vm.handleSubmit()
        expect(spy).toHaveBeenCalledOnce()
        expect(mocks.send).not.toHaveBeenCalled()
        confirm('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        await first
        expect(mocks.send).toHaveBeenCalledOnce()
        expect(mocks.send.mock.calls[0][0]).toMatchObject({ title: 'Maintenance', audience_type: 2, user_ids: [12, 13] })
        expect(vm.submitting).toBe(false)
        wrapper.unmount()
        spy.mockRestore()
    })
    it.each([0, 1, 2])('reflects the actual recipient count %i', async (sent) => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const warning = vi.spyOn(ElMessage, 'warning')
        const success = vi.spyOn(ElMessage, 'success')
        const wrapper = mountPage()
        try {
            const vm = wrapper.vm as unknown as PageVM
            vm.form.title = 'Keep this draft'
            vm.form.audience_type = 2
            vm.form.user_ids_text = '12,13'
            mocks.send.mockResolvedValue({ success: sent, total: sent })
            await vm.handleSubmit()
            if (sent > 0) expect(vm.form.title).toBe('')
            else expect(vm.form.title).toBe('Keep this draft')
            if (sent === 2) expect(success).toHaveBeenCalledWith('system.notification.sentCount')
            else expect(warning).toHaveBeenCalledWith(sent ? 'system.notification.sendPartial' : 'system.notification.noRecipients')
        } finally {
            wrapper.unmount()
            confirm.mockRestore()
            warning.mockRestore()
            success.mockRestore()
        }
    })

    it('locks the form through confirmation and dispatch, then restores the draft on failure', async () => {
        const confirmation = Promise.withResolvers<Awaited<ReturnType<typeof ElMessageBox.confirm>>>()
        const send = Promise.withResolvers<never>()
        const spy = vi.spyOn(ElMessageBox, 'confirm').mockReturnValueOnce(confirmation.promise)
        mocks.send.mockReturnValueOnce(send.promise)
        const wrapper = mount(NotificationManage, { global: { plugins: [ElementPlus], directives: { permission: () => undefined } } })
        try {
            const title = wrapper.get<HTMLInputElement>('input[maxlength="120"]')
            const body = wrapper.get<HTMLTextAreaElement>('textarea')
            await title.setValue('Important')
            await body.setValue('Body')
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            expect(spy).toHaveBeenCalledOnce()
            expect(title.element.disabled).toBe(true)
            confirmation.resolve('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
            await flushPromises()
            expect(mocks.send).toHaveBeenCalledOnce()
            expect(body.element.disabled).toBe(true)
            expect(wrapper.get<HTMLInputElement>('input[type="radio"]').element.disabled).toBe(true)
            send.reject(new Error('send failed'))
            await flushPromises()
            expect(title.element.disabled).toBe(false)
            expect(title.element.value).toBe('Important')
            expect(body.element.value).toBe('Body')
        } finally {
            wrapper.unmount()
            spy.mockRestore()
        }
    })

    it('blocks implicit form submission when send is hidden and rechecks after confirmation', async () => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const wrapper = mountPage()
        try {
            const hidden = (_code: string, checkShow = false) => !checkShow
            mocks.hasPermission.mockImplementation(hidden)
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            expect(confirm).not.toHaveBeenCalled()
            expect(mocks.send).not.toHaveBeenCalled()

            mocks.hasPermission.mockReturnValue(true)
            confirm.mockImplementationOnce(async () => {
                mocks.hasPermission.mockImplementation(hidden)
                return 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>
            })
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            expect(confirm).toHaveBeenCalledOnce()
            expect(mocks.send).not.toHaveBeenCalled()
        } finally {
            wrapper.unmount()
            confirm.mockRestore()
        }
    })

    it('does not send after canceling confirmation', async () => {
        const spy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        vm.form.title = 'Keep this draft'
        await vm.handleSubmit()
        expect(mocks.send).not.toHaveBeenCalled()
        expect(vm.form.title).toBe('Keep this draft')
        expect(vm.submitting).toBe(false)
        wrapper.unmount()
        spy.mockRestore()
    })
})
