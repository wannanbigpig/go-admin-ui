import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import type { SystemFile } from '@/types/system'

const hoisted = vi.hoisted(() => ({
    getSystemFileUploadOptions: vi.fn(),
    getSystemFileUploadCredential: vi.fn(),
    getSystemFileUploadCredentialBatch: vi.fn(),
    completeSystemFileUploadBatch: vi.fn(),
    completeSystemFileUpload: vi.fn(),
    uploadSystemFileLocal: vi.fn(),
}))

vi.mock('@/api/system', () => ({
    getSystemFileUploadOptions: hoisted.getSystemFileUploadOptions,
    getSystemFileUploadCredential: hoisted.getSystemFileUploadCredential,
    getSystemFileUploadCredentialBatch: hoisted.getSystemFileUploadCredentialBatch,
    completeSystemFileUploadBatch: hoisted.completeSystemFileUploadBatch,
    completeSystemFileUpload: hoisted.completeSystemFileUpload,
    uploadSystemFileLocal: hoisted.uploadSystemFileLocal,
}))

vi.mock('@/api/log', () => ({}))

import {
    completeSystemFileUploadBatch,
    fetchSystemFileUploadCredentialBatch,
    fetchSystemFileUploadOptions,
    invalidateSystemFileUploadDriverCache,
    resolveSystemFileUploadDriver,
    uploadSystemFile,
    uploadSystemFiles,
} from '@/modules/system/service'

describe('modules/system/service upload', () => {
    beforeEach(() => {
        vi.resetAllMocks()
        invalidateSystemFileUploadDriverCache()
        hoisted.getSystemFileUploadOptions.mockResolvedValue({
            active_driver: 'local',
            max_file_size_mb: 20,
            allowed_extensions: [],
            allowed_mime_types: [],
            supports_direct_upload: false,
            supports_multipart_upload: false,
        })
    })

    it('resolves the active driver from the upload capability endpoint', async () => {
        await expect(resolveSystemFileUploadDriver()).resolves.toBe('local')
        await expect(resolveSystemFileUploadDriver()).resolves.toBe('local')

        expect(hoisted.getSystemFileUploadOptions).toHaveBeenCalledTimes(1)
    })

    it('observes a new limit at the beginning of the next upload batch', async () => {
        expect((await fetchSystemFileUploadOptions()).max_file_size_mb).toBe(20)
        hoisted.getSystemFileUploadOptions.mockResolvedValue({ active_driver: 'local', max_file_size_mb: 40 })
        expect((await fetchSystemFileUploadOptions(true)).max_file_size_mb).toBe(40)
    })

    it.each(['success', 'failure', 'cancel'])('直传复用仅在登记成功且未取消时通知调用方（%s）', async (outcome) => {
        const controller = new AbortController()
        const onReuse = vi.fn()
        const registration = Promise.withResolvers<{ id: number }>()
        hoisted.getSystemFileUploadCredential.mockResolvedValue({ reuse: true, complete_token: 'reuse-token' })
        hoisted.completeSystemFileUpload.mockReturnValueOnce(registration.promise)
        const pending = uploadSystemFile(new File(['test'], 'test.txt'), {
            driver: 'aliyun_oss',
            hash: 'hash-code',
            signal: controller.signal,
            onReuse,
        })
        await flushPromises()
        expect(hoisted.completeSystemFileUpload).toHaveBeenCalledWith(expect.objectContaining({ complete_token: 'reuse-token', reuse: true }))
        expect(onReuse).not.toHaveBeenCalled()
        if (outcome === 'failure') {
            registration.reject(new Error('registration failed'))
            await expect(pending).rejects.toThrow('registration failed')
        } else {
            if (outcome === 'cancel') controller.abort()
            registration.resolve({ id: 42 })
            await expect(pending).resolves.toEqual({ id: 42 })
        }
        expect(onReuse).toHaveBeenCalledTimes(outcome === 'success' ? 1 : 0)
    })

    it('批量直传申请和登记在缺失或无效 items 时均返回空数组', async () => {
        hoisted.getSystemFileUploadCredentialBatch.mockResolvedValue({})
        hoisted.completeSystemFileUploadBatch.mockResolvedValue({ items: null })
        await expect(fetchSystemFileUploadCredentialBatch({ items: [] })).resolves.toMatchObject({ items: [] })
        await expect(completeSystemFileUploadBatch({ items: [] })).resolves.toMatchObject({ items: [] })
    })

    it('本地批量上传保留空列表优先级、历史字段和部分失败信息', async () => {
        const file = new File(['a'], 'a.txt')
        hoisted.uploadSystemFileLocal.mockResolvedValueOnce({ items: [], files: [{ id: 9 }], failures: [], message: '未上传' })
        await expect(uploadSystemFiles([file])).rejects.toMatchObject({ data: { items: [], failures: [], message: '未上传' } })
        hoisted.uploadSystemFileLocal.mockRejectedValueOnce({ response: { data: { msg: '部分失败', data: { uploaded: [{ id: 1 }], failed_items: [{ index: 1, msg: '重试' }] } } } })
        await expect(uploadSystemFiles([file, new File(['b'], 'b.txt')])).rejects.toMatchObject({
            data: { items: [{ id: 1 }], failures: [{ index: 1, message: '重试' }], message: '部分失败' },
        })
    })

    it('passes AbortSignal through to the local batch axios request', async () => {
        const result = { id: 1 } as SystemFile
        hoisted.uploadSystemFileLocal.mockResolvedValue([result])
        const controller = new AbortController()
        const file = new File(['content'], 'report.txt', { type: 'text/plain' })

        await expect(uploadSystemFiles([file], { signal: controller.signal })).resolves.toEqual([result])

        expect(hoisted.uploadSystemFileLocal).toHaveBeenCalledWith(
            [file],
            expect.objectContaining({ driver: 'local' }),
            expect.objectContaining({ signal: controller.signal })
        )
    })
})
