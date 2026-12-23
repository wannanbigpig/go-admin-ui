import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { ElMessageBox, type MessageBoxData } from 'element-plus'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { formValidator } from '@/test/formValidation'
import { useProfilePage } from './useProfilePage'
import type { UserInfo } from '@/types/auth'

const mocks = vi.hoisted(() => ({ auth: { sessionVersion: 1, userInfo: { id: 1, nickname: 'tester', username: 'tester' }, resetAuthStore: vi.fn() }, fetch: vi.fn(), modify: vi.fn(), security: vi.fn(), code: vi.fn(), changePhone: vi.fn(), replace: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/router', () => ({ default: { replace: mocks.replace } }))
vi.mock('@/modules/profile/service', () => ({ fetchProfile: mocks.fetch, modifyProfile: mocks.modify, fetchProfileSecurityOptions: mocks.security, requestProfileCode: mocks.code, submitPhoneChange: mocks.changePhone }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))

describe('profile session and password boundaries', () => {
    let wrapper: VueWrapper
    let page: ReturnType<typeof useProfilePage>
    const setup = () => {
        wrapper = mount(
            defineComponent({
                setup() {
                    page = useProfilePage()
                    page.formDataRef.value = formValidator(page.formRules, page.formData)
                    return () => null
                },
            })
        )
    }
    beforeEach(() => {
        mocks.auth.sessionVersion = 1
        mocks.auth.userInfo = { id: 1, nickname: 'tester', username: 'tester' }
        mocks.fetch.mockReset().mockResolvedValue({ ...mocks.auth.userInfo })
        mocks.modify.mockReset().mockResolvedValue(undefined)
        mocks.security.mockReset().mockResolvedValue({ sms_verification_required: false })
        mocks.code.mockReset().mockResolvedValue({ challenge_id: 'test-challenge', retry_after: 60, expires_in: 300 })
        mocks.changePhone.mockReset().mockResolvedValue(undefined)
        mocks.replace.mockReset().mockResolvedValue(undefined)
        mocks.auth.resetAuthStore.mockReset()
    })
    afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks() })

    it('prevents editing stale profile data during initial and post-save loads', async () => {
        const initial = Promise.withResolvers<UserInfo>()
        const refresh = Promise.withResolvers<UserInfo>()
        mocks.fetch.mockReturnValueOnce(initial.promise).mockReturnValueOnce(refresh.promise)
        setup()
        page.openEditDrawer()
        expect(page.showDrawer.value).toBe(false)
        initial.resolve({ ...mocks.auth.userInfo })
        await flushPromises()
        page.openEditDrawer()
        page.formData.nickname = 'updated'
        const submit = page.editConfirmSubmit()
        await flushPromises()
        expect(page.loading.value).toBe(true)
        page.openEditDrawer()
        expect(page.showDrawer.value).toBe(false)
        refresh.resolve({ ...mocks.auth.userInfo, nickname: 'updated' })
        await submit
        page.openEditDrawer()
        expect(page.formData.nickname).toBe('updated')
        expect(mocks.auth.userInfo.nickname).toBe('updated')
    })

    it('keeps saved fields when the refresh fails and the user edits again', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.nickname = 'updated'
        mocks.fetch.mockRejectedValueOnce(new Error('offline'))
        await page.editConfirmSubmit()
        expect(mocks.auth.userInfo.nickname).toBe('updated')
        page.openEditDrawer()
        page.formData.email = 'updated@example.test'
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenLastCalledWith({ nickname: 'updated', email: 'updated@example.test' })
    })

    it('头像上传期间不提交，完成后保存最新头像且旧提交不关闭新编辑', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.avatarUploadRef.value = { loading: true }
        await page.editConfirmSubmit()
        expect(mocks.modify).not.toHaveBeenCalled()
        page.formData.avatar = 'new-avatar.png'
        page.avatarUploadRef.value.loading = false
        const saving = Promise.withResolvers<void>()
        mocks.modify.mockReturnValueOnce(saving.promise)
        const pending = page.editConfirmSubmit()
        await flushPromises()
        expect(mocks.modify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ avatar: 'new-avatar.png' }))
        page.openEditDrawer()
        page.formData.nickname = 'new editor'
        saving.resolve()
        await pending
        expect(page.showDrawer.value).toBe(true)
        expect(page.formData.nickname).toBe('new editor')
    })

    it('旧编辑的异步校验不能提交重开后的资料', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        const pending = page.editConfirmSubmit()
        page.showDrawer.value = false
        page.openEditDrawer()
        page.formData.nickname = 'new editor'
        await pending
        expect(mocks.modify).not.toHaveBeenCalled()
        expect(page.showDrawer.value).toBe(true)
    })

    it('submits an explicit empty email when clearing the existing address', async () => {
        mocks.fetch.mockResolvedValue({ ...mocks.auth.userInfo, email: 'tester@example.com' })
        setup()
        await flushPromises()
        page.openEditDrawer()
        expect(page.formData.email).toBe('tester@example.com')
        page.formData.email = ''
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenCalledWith(expect.objectContaining({ email: '' }))
    })

    it.each(['session', 'unmount'])('ignores profile read after %s changes', async (change) => {
        let resolve!: (value: Partial<UserInfo>) => void
        mocks.fetch.mockReturnValue(
            new Promise((r) => {
                resolve = r
            })
        )
        setup()
        if (change === 'session') {
            mocks.auth.sessionVersion = 2
            mocks.auth.userInfo = { id: 2, nickname: 'other', username: 'other' }
        } else wrapper.unmount()
        resolve({ id: 9, nickname: 'stale', username: 'stale' })
        await flushPromises()
        expect(mocks.auth.userInfo.id).toBe(change === 'session' ? 2 : 1)
    })

    it('toggles password fields and clears the password draft and validation when disabled', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        const clearValidate = vi.fn()
        page.formDataRef.value!.clearValidate = clearValidate
        page.toggleChangePassword(true)
        expect(page.showPasswordFields.value).toBe(true)
        Object.assign(page.formData, { current_password: 'current', password: 'replacement', confirm_password: 'replacement', sms_code: '123456', sms_challenge_id: 'challenge' })
        page.toggleChangePassword(false)
        expect(page.showPasswordFields.value).toBe(false)
        expect(page.formData).toMatchObject({ current_password: '', password: '', confirm_password: '', sms_code: '', sms_challenge_id: '' })
        expect(clearValidate).toHaveBeenCalledTimes(2)
        expect(clearValidate).toHaveBeenLastCalledWith(['current_password', 'password', 'confirm_password'])
    })

    it.each(['', 'different-password'])('does not change password with invalid confirmation %s', async (confirm) => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.change_password = true
        page.formData.current_password = 'current-password'
        page.formData.password = 'new-password'
        page.formData.confirm_password = confirm
        await page.editConfirmSubmit()
        expect(mocks.modify).not.toHaveBeenCalled()
    })

    it('allows unchanged password and matching 32-character passwords, rejects 33', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenCalledWith(expect.not.objectContaining({ current_password: expect.anything(), password: expect.anything() }))
        mocks.modify.mockClear()
        page.openEditDrawer()
        page.formData.change_password = true
        page.formData.current_password = 'current-password'
        page.formData.password = '密'.repeat(32)
        page.formData.confirm_password = page.formData.password
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenCalledWith(expect.objectContaining({ current_password: 'current-password', password: '密'.repeat(32) }))
        mocks.modify.mockClear()
        page.formData.password += 'x'
        page.formData.confirm_password = page.formData.password
        await page.editConfirmSubmit()
        expect(mocks.modify).not.toHaveBeenCalled()
    })

    it('requires the current password when a new password is submitted', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.change_password = true
        page.formData.password = 'new-password'
        page.formData.confirm_password = 'new-password'

        await page.editConfirmSubmit()
        expect(mocks.modify).not.toHaveBeenCalled()

        page.formData.current_password = 'current-password'
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenCalledWith(expect.objectContaining({ current_password: 'current-password', password: 'new-password' }))
    })

    it('requires the bound-phone code for password changes when SMS login is enabled', async () => {
        mocks.security.mockResolvedValue({ sms_verification_required: true })
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.change_password = true
        page.formData.current_password = 'current-password'
        page.formData.password = 'new-password'
        page.formData.confirm_password = 'new-password'
        await page.editConfirmSubmit()
        expect(mocks.modify).not.toHaveBeenCalled()
        await page.sendPasswordCode()
        page.formData.sms_code = '123456'
        await page.editConfirmSubmit()
        expect(mocks.code).toHaveBeenCalledWith({ purpose: 2 })
        expect(mocks.modify).toHaveBeenCalledWith(expect.objectContaining({ sms_challenge_id: 'test-challenge', sms_code: '123456' }))
    })

    it('does not submit password fields when change password is unchecked', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        // 未勾选时即使残留了密码值也不应提交
        page.formData.change_password = false
        page.formData.password = 'should-not-submit'
        page.formData.confirm_password = 'should-not-submit'
        page.formData.current_password = 'should-not-submit'

        await page.editConfirmSubmit()

        expect(mocks.modify).toHaveBeenCalledWith(expect.not.objectContaining({ password: expect.anything(), current_password: expect.anything() }))
    })

    it('submits password only when change password is checked', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.change_password = true
        page.formData.current_password = 'current-password'
        page.formData.password = 'new-password'
        page.formData.confirm_password = 'new-password'

        await page.editConfirmSubmit()

        expect(mocks.modify).toHaveBeenCalledWith(expect.objectContaining({ current_password: 'current-password', password: 'new-password' }))
    })

    it('does not submit phone fields through profile edit', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        await page.editConfirmSubmit()
        expect(mocks.modify).toHaveBeenCalledWith(expect.not.objectContaining({ phone_number: expect.anything() }))
    })

    it.each(['校验表单', '查询安全选项'])('换绑手机%s时关闭再打开，不提交新草稿', async (stage) => {
        setup()
        await flushPromises()
        await page.openPhoneDrawer()
        page.phoneDataRef.value = formValidator(page.phoneRules, page.phoneData)
        Object.assign(page.phoneData, { phone_number: '13800138000', current_password: 'current' })
        const security = Promise.withResolvers<{ sms_verification_required: boolean }>()
        if (stage === '查询安全选项') mocks.security.mockReturnValueOnce(security.promise)
        const pending = page.changePhoneConfirm()
        if (stage === '查询安全选项') await flushPromises()
        page.showPhoneDrawer.value = false
        await page.openPhoneDrawer()
        security.resolve({ sms_verification_required: false })
        await pending
        expect(mocks.changePhone).not.toHaveBeenCalled()
        expect(page.showPhoneDrawer.value).toBe(true)
    })

    it('换绑手机和改密的验证码请求都不能写入重新打开的表单', async () => {
        mocks.security.mockResolvedValue({ sms_verification_required: true })
        setup()
        await flushPromises()
        const code = Promise.withResolvers<{ challenge_id: string }>()
        mocks.code.mockReturnValue(code.promise)
        await page.openPhoneDrawer()
        Object.assign(page.phoneData, { phone_number: '13800138000', current_password: 'current' })
        const phone = page.sendPhoneCode()
        page.showPhoneDrawer.value = false
        await page.openPhoneDrawer()
        page.phoneData.phone_number = '13800138000'
        page.openEditDrawer()
        page.formDataRef.value = undefined
        page.toggleChangePassword(true)
        const password = page.sendPasswordCode()
        await flushPromises()
        expect(mocks.code).toHaveBeenCalledTimes(2)
        page.showDrawer.value = false
        page.openEditDrawer()
        page.toggleChangePassword(true)
        code.resolve({ challenge_id: 'expired' })
        await Promise.all([phone, password])
        expect(page.phoneData.sms_challenge_id).toBe('')
        expect(page.formData.sms_challenge_id).toBe('')
    })

    it('重置表单直接关闭改密后能立即重新发送，旧请求不释放新发送锁', async () => {
        mocks.security.mockResolvedValue({ sms_verification_required: true })
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.change_password = true
        const previous = Promise.withResolvers<{ challenge_id: string }>()
        const current = Promise.withResolvers<{ challenge_id: string }>()
        mocks.code.mockReturnValueOnce(previous.promise).mockReturnValueOnce(current.promise)
        const oldRequest = page.sendPasswordCode()
        await flushPromises()
        page.formData.change_password = false
        expect(page.codeSending.value).toBe(false)
        page.formData.change_password = true
        const newRequest = page.sendPasswordCode()
        await flushPromises()
        previous.resolve({ challenge_id: 'old' })
        await oldRequest
        expect(page.codeSending.value).toBe(true)
        expect(page.formData.sms_challenge_id).toBe('')
        current.resolve({ challenge_id: 'new' })
        await newRequest
        expect(page.codeSending.value).toBe(false)
        expect(page.formData.sms_challenge_id).toBe('new')
    })

    it('changes phone through the separate operation without SMS when disabled', async () => {
        setup()
        await flushPromises()
        await page.openPhoneDrawer()
        page.phoneDataRef.value = formValidator(page.phoneRules, page.phoneData)
        page.phoneData.phone_number = '13800138000'
        page.phoneData.current_password = 'current-password'
        await page.changePhoneConfirm()
        expect(mocks.changePhone).toHaveBeenCalledWith({ country_code: '86', phone_number: '13800138000', current_password: 'current-password' })
        expect(mocks.auth.resetAuthStore).toHaveBeenCalled()
        expect(mocks.replace).toHaveBeenCalledWith({ name: 'Login' })
    })

    it('requires a new-phone code when SMS login is enabled', async () => {
        mocks.security.mockResolvedValue({ sms_verification_required: true })
        setup()
        await flushPromises()
        await page.openPhoneDrawer()
        page.phoneDataRef.value = formValidator(page.phoneRules, page.phoneData)
        page.phoneData.phone_number = '13800138000'
        page.phoneData.current_password = 'current-password'
        await page.changePhoneConfirm()
        expect(mocks.changePhone).not.toHaveBeenCalled()
        await page.sendPhoneCode()
        page.phoneData.sms_code = '123456'
        await page.changePhoneConfirm()
        expect(mocks.changePhone).toHaveBeenCalledWith(expect.objectContaining({ sms_challenge_id: 'test-challenge', sms_code: '123456' }))
    })

    it('hides all password inputs when change password switch is off', async () => {
        mocks.fetch.mockResolvedValue({ ...mocks.auth.userInfo, phone_number: '13800138000' })
        setup()
        await flushPromises()
        page.openEditDrawer()

        expect(page.formData.change_password).toBe(false)
        expect(page.showPasswordFields.value).toBe(false)
        expect(page.showCurrentPassword.value).toBe(false)
    })
    it('closes unchanged profile directly, but preserves edited values when discard is canceled', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
        const close = vi.fn()
        await page.confirmProfileClose(close)
        expect(close).toHaveBeenCalledOnce()
        expect(confirm).not.toHaveBeenCalled()
        close.mockClear()
        page.formData.nickname = 'edited nickname'
        await page.confirmProfileClose(close)
        expect(confirm).toHaveBeenCalledOnce()
        expect(close).not.toHaveBeenCalled()
        expect(page.formData.nickname).toBe('edited nickname')
        confirm.mockResolvedValue('confirm' as MessageBoxData)
        await page.confirmProfileClose(close)
        expect(close).toHaveBeenCalledOnce()
    })

    it('does not close a new editor when an older discard confirmation resolves', async () => {
        setup()
        await flushPromises()
        page.openEditDrawer()
        page.formData.email = 'edited@example.com'
        let resolve!: (value: MessageBoxData) => void
        vi.spyOn(ElMessageBox, 'confirm').mockImplementation(() => new Promise((done) => { resolve = done }))
        const close = vi.fn()
        const pending = page.confirmProfileClose(close)
        page.openEditDrawer()
        resolve('confirm' as MessageBoxData)
        await pending
        expect(close).not.toHaveBeenCalled()
    })

})
