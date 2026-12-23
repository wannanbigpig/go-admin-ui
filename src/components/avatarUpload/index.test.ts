import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { uploadAvatar } from '@/api/auth'
import AvatarUpload from '@/components/avatarUpload/index.vue'

vi.mock('element-plus', () => ({
    ElMessage: {
        error: vi.fn(),
    },
}))

vi.mock('vue-i18n', () => ({
    useI18n: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params?.size ? `${key}:${params.size}` : key),
    }),
}))

vi.mock('@/api/auth', () => ({
    uploadAvatar: vi.fn(),
}))

const ElUploadStub = defineComponent({
    name: 'ElUpload',
    props: {
        httpRequest: { type: Function, required: true },
        beforeUpload: { type: Function, required: true },
        accept: { type: String, default: '' },
    },
    template: '<div />',
})

describe('components/avatarUpload/index.vue', () => {
    it('将头像替代文本透传到图片，并响应文本更新', async () => {
        const { ElImage } = await vi.importActual<typeof import('element-plus')>('element-plus')
        const wrapper = mount(AvatarUpload, {
            props: { modelValue: '/avatar.png', alt: '管理员头像' },
            global: { components: { ElImage }, stubs: { ElUpload: { template: '<div><slot /></div>' }, ElIcon: true } },
        })
        try {
            await flushPromises()
            expect(wrapper.get('img').attributes('alt')).toBe('管理员头像')
            await wrapper.setProps({ alt: '' })
            expect(wrapper.get('img').attributes('alt')).toBe('')
        } finally {
            wrapper.unmount()
        }
    })

    it('应按后端头像规则限制类型和字节大小', () => {
        const wrapper = mount(AvatarUpload, {
            global: {
                stubs: {
                    ElUpload: ElUploadStub,
                    ElImage: true,
                    ElIcon: true,
                    Plus: true,
                },
            },
        })

        const upload = wrapper.findComponent(ElUploadStub)
        const beforeUpload = upload.props('beforeUpload') as (file: File) => boolean

        expect(upload.props('accept')).toBe('image/jpeg,image/png,image/webp')
        expect(beforeUpload(new File(['x'], 'avatar.gif', { type: 'image/gif' }))).toBe(false)
        expect(beforeUpload(new File(['x'], 'avatar.webp', { type: 'image/webp' }))).toBe(true)
        expect(beforeUpload(new File([new Uint8Array(3)], 'avatar.png', { type: 'image/png' }))).toBe(true)
    })

    it('returns a promise to Element Plus and emits a changed URL only on success', async () => {
        const wrapper = mount(AvatarUpload, { global: { stubs: { ElUpload: ElUploadStub, ElImage: true, ElIcon: true, Plus: true } } })
        const request = wrapper.getComponent(ElUploadStub).props('httpRequest')!
        const options = { file: new File(['image'], 'avatar.png'), onSuccess: vi.fn(), onError: vi.fn() }
        const response = { url: '/files/avatar.png', path: 'avatar.png', origin_name: 'avatar.png' }
        vi.mocked(uploadAvatar).mockResolvedValueOnce(response).mockRejectedValueOnce(new Error('upload failed'))
        await wrapper.setProps({ disabled: true })
        await request(options)
        expect(uploadAvatar).not.toHaveBeenCalled()
        await wrapper.setProps({ disabled: false })
        await expect(request(options)).resolves.toEqual(response)
        await expect(request(options)).rejects.toThrow('upload failed')
        expect(wrapper.vm.loading).toBe(false)
        expect(wrapper.emitted('change')).toEqual([[response.url]])
        expect(options.onSuccess).not.toHaveBeenCalled()
        expect(options.onError).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('应使用字节单位判断 maxSize', () => {
        const wrapper = mount(AvatarUpload, {
            props: {
                maxSize: 2,
            },
            global: {
                stubs: {
                    ElUpload: ElUploadStub,
                    ElImage: true,
                    ElIcon: true,
                    Plus: true,
                },
            },
        })

        const beforeUpload = wrapper.findComponent(ElUploadStub).props('beforeUpload') as (file: File) => boolean

        expect(beforeUpload(new File([new Uint8Array(3)], 'avatar.png', { type: 'image/png' }))).toBe(false)
    })
})
