import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { useFileUploadFlow } from './useFileUploadFlow'

const complete = vi.hoisted(() => vi.fn())
vi.mock('@/utils/auth', () => ({ hasPermission: vi.fn(() => true) }))
vi.mock('@/modules/system/service', () => ({
    fetchSystemFileUploadOptions: async () => ({ active_driver: 'aliyun_oss', supports_multipart_upload: true }),
    calculateSystemFileSha256: async () => 'file-hash',
    initMultipartUpload: async () => ({ complete_token: 'registration', upload_id: '' }),
    completeMultipartUpload: complete,
    abortMultipartUpload: vi.fn(),
}))
vi.mock('@/locales', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

it('文件复用登记期间阻止卸载和覆盖队列，登记失败可重试', async () => {
    const registration = Promise.withResolvers<void>()
    complete.mockReturnValueOnce(registration.promise).mockResolvedValueOnce({ id: 1 })
    const getList = vi.fn()
    let flow!: ReturnType<typeof useFileUploadFlow>
    const host = mount(defineComponent({
        setup() {
            flow = useFileUploadFlow({ selectedFolderId: ref(null), folderTree: ref([]), getList, loadFolderTree: vi.fn() })
            return () => h('div')
        },
    }))
    const select = (name: string) => {
        const file = new File(['content'], name)
        Object.defineProperty(file, 'size', { value: 25 * 1024 * 1024 })
        return flow.handleFileInputChange(Object.defineProperty(new Event('change'), 'target', { value: { files: [file] } }))
    }
    try {
        const upload = select('a.txt')
        await flushPromises()
        expect(complete).toHaveBeenCalledTimes(1)
        expect(flow.uploading.value).toBe(true)
        expect(flow.uploadFinished.value).toBe(false)
        const unload = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(unload)
        expect(unload.defaultPrevented).toBe(true)
        await select('b.txt')
        expect(flow.uploadTasks.value.map((task) => task.name)).toEqual(['a.txt'])
        registration.reject(new Error('registration failed'))
        await upload
        const task = flow.uploadTasks.value[0]
        expect(task.status).toBe('error')
        expect(task.file).toBeInstanceOf(File)
        expect(getList).not.toHaveBeenCalled()
        await flow.retryUploadTask(task)
        expect(task.status).toBe('reuse')
        expect(flow.uploadFinished.value).toBe(true)
        expect(getList).toHaveBeenCalledOnce()
    } finally {
        host.unmount()
    }
})
