import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import axios from 'axios'
import { useFileUpload, type UploadTask } from '@/composables/useFileUpload'
import type { SystemFile, SystemFileUploadCompleteBatchResult } from '@/types/system'

const hoisted = vi.hoisted(() => ({
    mockCalculateHash: vi.fn(),
    mockResolveDriver: vi.fn(),
    mockFetchCredentialBatch: vi.fn(),
    mockCompleteBatch: vi.fn(),
    mockFetchUploadOptions: vi.fn(),
    mockUploadSystemFile: vi.fn<typeof import('@/modules/system/service').uploadSystemFile>(),
    mockUploadSystemFiles: vi.fn(),
    mockInitMultipartUpload: vi.fn(),
    mockCompleteMultipartUpload: vi.fn(),
    mockAbortMultipartUpload: vi.fn(),
}))

vi.mock('@/modules/system/service', () => ({
    calculateSystemFileSha256: hoisted.mockCalculateHash,
    resolveSystemFileUploadDriver: hoisted.mockResolveDriver,
    fetchSystemFileUploadCredentialBatch: hoisted.mockFetchCredentialBatch,
    completeSystemFileUploadBatch: hoisted.mockCompleteBatch,
    fetchSystemFileUploadOptions: hoisted.mockFetchUploadOptions,
    uploadSystemFile: hoisted.mockUploadSystemFile,
    uploadSystemFiles: hoisted.mockUploadSystemFiles,
    initMultipartUpload: hoisted.mockInitMultipartUpload,
    completeMultipartUpload: hoisted.mockCompleteMultipartUpload,
    abortMultipartUpload: hoisted.mockAbortMultipartUpload,
}))

vi.mock('@/utils/logger', () => ({
    Logger: {
        error: vi.fn(),
        warn: vi.fn(),
    },
}))

vi.mock('@/locales', () => ({
    i18n: {
        global: {
            t: (key: string) => key,
        },
    },
}))

describe('composables/useFileUpload.ts', () => {
    const uploadedFile: SystemFile = {
        id: 1,
        uid: 1,
        origin_name: 'test.txt',
        name: 'test.txt',
        path: '/test.txt',
        size: 4,
        uuid: 'upload-1',
        mime_type: 'text/plain',
        is_public: 0,
    }

    beforeEach(() => {
        vi.resetAllMocks()
        hoisted.mockFetchUploadOptions.mockResolvedValue({
            active_driver: 'local',
            max_file_size_mb: 10,
            allowed_extensions: [],
            allowed_mime_types: [],
            supports_direct_upload: false,
            supports_multipart_upload: false,
        })
        hoisted.mockCalculateHash.mockResolvedValue('hash-code')
        hoisted.mockUploadSystemFile.mockResolvedValue(uploadedFile)
    })

    it.each([false, true])('复用登记期间保持上传保护，失败后保留原文件供重试（分片 %s）', async (enableMultipart) => {
        const upload = useFileUpload()
        const file = new File(['test'], 'test.txt')
        if (enableMultipart) Object.defineProperty(file, 'size', { value: 21 * 1024 * 1024 })
        const task = upload.createUploadTask(file)
        upload.uploadTasks.value = [task]
        const options = { driver: 'aliyun_oss', enableMultipart, onReuse: vi.fn(), onResult: vi.fn() }
        hoisted.mockFetchUploadOptions.mockResolvedValue({ max_file_size_mb: 0, supports_multipart_upload: true })
        hoisted.mockCalculateHash.mockImplementation(async (_file, progress: (percent: number) => void) => {
            progress(100)
            return 'hash-code'
        })
        const registration = Promise.withResolvers<SystemFile>()
        if (enableMultipart) {
            hoisted.mockInitMultipartUpload.mockResolvedValue({ complete_token: 'reuse-token' })
            hoisted.mockCompleteMultipartUpload.mockReturnValueOnce(registration.promise).mockResolvedValue(uploadedFile)
        } else {
            hoisted.mockUploadSystemFile.mockImplementationOnce(async (_file, request) => {
                request?.onReuse?.()
                return registration.promise
            }).mockImplementationOnce(async (_file, request) => {
                request?.onReuse?.()
                return uploadedFile
            })
        }

        const pending = upload.uploadOneTask(task, options)
        await flushPromises()
        expect(task.status).toBe('uploading')
        expect(task.progress).toBeLessThan(100)
        expect(upload.uploading.value).toBe(true)
        expect(upload.uploadFinishedCount.value).toBe(0)
        expect(options.onReuse).not.toHaveBeenCalled()
        expect(options.onResult).not.toHaveBeenCalled()
        if (enableMultipart) {
            expect(hoisted.mockCompleteMultipartUpload).toHaveBeenCalledWith(expect.objectContaining({ complete_token: 'reuse-token', reuse: true, parts: [] }))
        }

        registration.reject(new Error('registration failed'))
        await pending
        expect(task.status).toBe('error')
        expect(task.file).toBe(file)
        expect(upload.uploading.value).toBe(false)
        expect(options.onReuse).not.toHaveBeenCalled()
        expect(options.onResult).not.toHaveBeenCalled()

        await upload.uploadOneTask(task, options)
        expect(task).toMatchObject({ status: 'reuse', progress: 100, result: uploadedFile, file: null })
        expect(upload.uploadFinished.value).toBe(true)
        expect(options.onReuse).toHaveBeenCalledTimes(1)
        expect(options.onResult).toHaveBeenCalledWith(uploadedFile)
    })

    it('批量复用仅通知登记成功项，失败项保留原文件', async () => {
        const upload = useFileUpload()
        const tasks = ['a.txt', 'b.txt'].map((name) => upload.createUploadTask(new File(['test'], name)))
        upload.uploadTasks.value = tasks
        const options = { onReuse: vi.fn(), onResult: vi.fn() }
        hoisted.mockFetchUploadOptions.mockResolvedValue({ active_driver: 'aliyun_oss', max_file_size_mb: 0, supports_direct_upload: true })
        hoisted.mockResolveDriver.mockResolvedValue('aliyun_oss')
        hoisted.mockCalculateHash.mockImplementation(async (_file, progress: (percent: number) => void) => {
            progress(100)
            return 'hash-code'
        })
        hoisted.mockFetchCredentialBatch.mockResolvedValue({
            items: tasks.map(({ id }) => ({ client_id: id, success: true, data: { reuse: true, complete_token: id } })),
        })
        const registration = Promise.withResolvers<SystemFileUploadCompleteBatchResult>()
        hoisted.mockCompleteBatch.mockReturnValueOnce(registration.promise)

        const pending = upload.runUploadQueue(tasks, options)
        await flushPromises()
        expect(hoisted.mockCompleteBatch).toHaveBeenCalledTimes(1)
        expect(tasks.every((task) => task.status === 'uploading' && task.progress < 100)).toBe(true)
        expect(upload.uploading.value).toBe(true)
        expect(options.onReuse).not.toHaveBeenCalled()
        registration.resolve({
            items: [
                { client_id: tasks[1].id, success: false },
                { client_id: tasks[0].id, success: true, data: uploadedFile },
            ],
        })
        await pending
        expect(tasks[0]).toMatchObject({ status: 'reuse', progress: 100, result: uploadedFile, file: null })
        expect(tasks[1].status).toBe('error')
        expect(tasks[1].file).not.toBeNull()
        expect(options.onReuse).toHaveBeenCalledTimes(1)
        expect(options.onResult).toHaveBeenCalledTimes(1)
        expect(options.onResult).toHaveBeenCalledWith(uploadedFile)
    })

    it.each(['success', 'failure'])('marks a retried task busy before upload capabilities resolve (%s)', async (outcome) => {
        let resolveCapabilities!: (value: object) => void
        let rejectCapabilities!: (error: Error) => void
        hoisted.mockFetchUploadOptions.mockReturnValueOnce(new Promise((resolve, reject) => {
            resolveCapabilities = resolve
            rejectCapabilities = reject
        }))
        const upload = useFileUpload()
        const task = upload.createUploadTask(new File(['test'], 'test.txt'))
        task.status = 'error'
        upload.uploadTasks.value = [task]
        const pending = upload.uploadOneTask(task)
        expect(upload.uploading.value).toBe(true)
        expect(upload.uploadTasks.value[0].status).toBe('pending')
        if (outcome === 'success') resolveCapabilities({ max_file_size_mb: 10 })
        else rejectCapabilities(new Error('capabilities unavailable'))
        await pending
        expect(upload.uploading.value).toBe(false)
        expect(upload.uploadTasks.value[0].status).toBe(outcome === 'success' ? 'success' : 'error')
    })

    it('批量直传 complete 漏项时应将对应任务标记为 error', async () => {
        hoisted.mockFetchUploadOptions.mockResolvedValue({ active_driver: 'aliyun_oss', max_file_size_mb: 0, supports_direct_upload: true, supports_multipart_upload: true })
        hoisted.mockResolveDriver.mockResolvedValue('aliyun_oss')
        hoisted.mockCalculateHash.mockResolvedValueOnce('a'.repeat(64)).mockResolvedValueOnce('b'.repeat(64))
        hoisted.mockFetchCredentialBatch.mockResolvedValue({
            items: [
                {
                    client_id: 'task-1',
                    success: true,
                    data: { complete_token: 'token-a', complete_payload: { complete_token: 'token-a' } },
                },
                {
                    client_id: 'task-2',
                    success: true,
                    data: { complete_token: 'token-b', complete_payload: { complete_token: 'token-b' } },
                },
            ],
        })
        hoisted.mockCompleteBatch.mockResolvedValue({
            items: [{ client_id: 'task-1', success: true, data: { id: 1 } }],
        })

        const { runUploadQueue } = useFileUpload()
        const tasks: UploadTask[] = [
            { id: 'task-1', file: new File(['a'], 'a.txt', { type: 'text/plain' }), name: 'a.txt', size: 1, progress: 0, status: 'pending' as const },
            { id: 'task-2', file: new File(['b'], 'b.txt', { type: 'text/plain' }), name: 'b.txt', size: 1, progress: 0, status: 'pending' as const },
        ]

        await runUploadQueue(tasks)

        expect(tasks[0].status).toBe('success')
        expect(tasks[1].status).toBe('error')
        expect(tasks[1].error).toBe('system.file.completeUploadRegistrationFailed')
        expect(tasks[0].file).toBeNull()
        expect(tasks[1].file).not.toBeNull()
    })

    it('runUploadQueue 批量上传时，fetchSystemFileUploadOptions 调用次数不超过 1 次', async () => {
        const { runUploadQueue } = useFileUpload()
        const tasks: UploadTask[] = [
            { id: 'task-1', file: new File(['a'], 'a.txt', { type: 'text/plain' }), name: 'a.txt', size: 1, progress: 0, status: 'pending' as const },
            { id: 'task-2', file: new File(['b'], 'b.txt', { type: 'text/plain' }), name: 'b.txt', size: 1, progress: 0, status: 'pending' as const },
        ]

        await runUploadQueue(tasks, { enableMultipart: true })

        expect(hoisted.mockFetchUploadOptions).toHaveBeenCalledTimes(1)
    })

    it('clearTasks 应取消进行中的 axios 请求', async () => {
        const { uploadSystemFile: mockUploadSystemFile } = await import('@/modules/system/service')

        let capturedSignal: AbortSignal | undefined
        vi.mocked(mockUploadSystemFile).mockImplementation(async (file, options) => {
            capturedSignal = options?.signal
            return new Promise((resolve) => setTimeout(resolve, 1000))
        })

        const { runUploadQueue, clearTasks } = useFileUpload()
        const tasks: UploadTask[] = [{ id: 'task-1', file: new File(['a'], 'a.txt', { type: 'text/plain' }), name: 'a.txt', size: 1, progress: 0, status: 'pending' as const }]

        const uploadPromise = runUploadQueue(tasks, { enableMultipart: true })

        await new Promise((resolve) => setTimeout(resolve, 10))

        expect(capturedSignal).toBeDefined()
        expect(capturedSignal?.aborted).toBe(false)

        clearTasks()

        expect(capturedSignal?.aborted).toBe(true)

        await uploadPromise.catch((error) => {
            void error
        })
    })

    it('multipart init 已创建会话后发生取消应使用 complete_token 清理服务端会话', async () => {
        let resolveInit!: (value: { complete_token: string; upload_id: string; parts: Array<{ part_number: number; upload_url: string }> }) => void
        hoisted.mockInitMultipartUpload.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveInit = resolve
                })
        )
        hoisted.mockAbortMultipartUpload.mockResolvedValue(undefined)
        const controller = new AbortController()
        const file = new File(['content'], 'large.bin', { type: 'application/octet-stream' })
        Object.defineProperty(file, 'size', { value: 21 * 1024 * 1024 })
        const task: UploadTask = { id: 'task-1', file, name: file.name, size: file.size, progress: 0, status: 'pending' }
        const { uploadOneTask } = useFileUpload()

        const uploadPromise = uploadOneTask(task, {
            enableMultipart: true,
            signal: controller.signal,
            capabilities: {
                active_driver: 'aliyun_oss',
                max_file_size_mb: 0,
                allowed_extensions: [],
                allowed_mime_types: [],
                supports_direct_upload: true,
                supports_multipart_upload: true,
            },
        })
        await vi.waitFor(() => expect(hoisted.mockInitMultipartUpload).toHaveBeenCalledTimes(1))

        resolveInit({
            complete_token: 'multipart-session-token',
            upload_id: 'upload-id',
            parts: [{ part_number: 1, upload_url: 'https://upload.example/part-1' }],
        })
        controller.abort()
        await uploadPromise

        expect(hoisted.mockAbortMultipartUpload).toHaveBeenCalledWith({ complete_token: 'multipart-session-token' })
    })

    it('stops other multipart PUTs and waits for them before aborting the storage session', async () => {
        hoisted.mockInitMultipartUpload.mockResolvedValue({
            complete_token: 'part-session',
            upload_id: 'upload-id',
            parts: Array.from({ length: 5 }, (_, i) => ({ part_number: i + 1, upload_url: `https://upload.example/part-${i + 1}` })),
        })
        hoisted.mockAbortMultipartUpload.mockResolvedValue(undefined)
        const inflight: Array<{ signal: AbortSignal; reject: (error: Error) => void }> = []
        const put = vi.spyOn(axios, 'put').mockImplementation(
            (_url, _blob, config) =>
                new Promise((_, reject) => {
                    inflight.push({ signal: config?.signal as AbortSignal, reject })
                })
        )
        try {
            const { createUploadTask, uploadOneTask } = useFileUpload()
            const file = new File(['content'], 'large.bin')
            Object.defineProperty(file, 'size', { value: 23 * 1024 * 1024 })
            const task = createUploadTask(file)
            const upload = uploadOneTask(task, {
                enableMultipart: true,
                capabilities: {
                    active_driver: 'aliyun_oss',
                    max_file_size_mb: 0,
                    allowed_extensions: [],
                    allowed_mime_types: [],
                    supports_direct_upload: true,
                    supports_multipart_upload: true,
                },
            })
            await vi.waitFor(() => expect(inflight).toHaveLength(3))
            inflight[0].reject(new Error('first PUT failed'))
            await vi.waitFor(() => expect(inflight.slice(1).every(({ signal }) => signal.aborted)).toBe(true))
            expect(hoisted.mockAbortMultipartUpload).not.toHaveBeenCalled()
            inflight.slice(1).forEach(({ reject }) => reject(new axios.CanceledError()))
            await upload
            expect(put).toHaveBeenCalledTimes(3)
            expect(hoisted.mockAbortMultipartUpload).toHaveBeenCalledExactlyOnceWith({ complete_token: 'part-session' })
            expect(task.status).toBe('error')
        } finally {
            inflight.forEach(({ reject }) => reject(new axios.CanceledError()))
            put.mockRestore()
        }
    })

    it('groups local multipart-enabled uploads within the body limit and does not hash files unnecessarily', async () => {
        hoisted.mockResolveDriver.mockResolvedValue('local')
        hoisted.mockFetchUploadOptions.mockResolvedValue({ active_driver: 'local', max_upload_body_mb: 1, max_file_size_mb: 10 })
        hoisted.mockUploadSystemFiles.mockResolvedValue([{ id: 1 }, { id: 2 }])
        const { createUploadTask, runUploadQueue } = useFileUpload()
        const tasks = Array.from({ length: 4 }, (_, i) => createUploadTask(new File([new Uint8Array(400_000)], i + '.txt')))
        await runUploadQueue(tasks, { enableMultipart: true })
        expect(hoisted.mockUploadSystemFiles).toHaveBeenCalledTimes(2)
        expect(hoisted.mockCalculateHash).not.toHaveBeenCalled()
        expect(tasks.map((task) => task.status)).toEqual(['success', 'success', 'success', 'success'])
    })

    it('keeps a single visibility value per local upload request', async () => {
        hoisted.mockResolveDriver.mockResolvedValue('local')
        hoisted.mockFetchUploadOptions.mockResolvedValue({ active_driver: 'local', max_upload_body_mb: 1 })
        hoisted.mockUploadSystemFiles.mockResolvedValue([{ id: 1 }, { id: 2 }])
        const { createUploadTask, runUploadQueue } = useFileUpload()
        const tasks = [0, 0, 1, 1].map((is_public, index) => createUploadTask(new File(['a'], index + '.txt'), { uploadOptions: { is_public } }))
        await runUploadQueue(tasks, { enableMultipart: true })
        expect(hoisted.mockUploadSystemFiles.mock.calls.map(([, options]) => options.is_public)).toEqual([0, 1])
    })

    it('本地批量上传应把取消信号传给底层请求', async () => {
        hoisted.mockResolveDriver.mockResolvedValue('local')
        const { uploadSystemFiles: mockUploadSystemFiles } = await import('@/modules/system/service')
        let resolveUpload!: (value: SystemFile[]) => void
        let capturedSignal: AbortSignal | undefined
        vi.mocked(mockUploadSystemFiles).mockImplementation(async (_files, options) => {
            capturedSignal = options?.signal
            return new Promise((resolve) => {
                resolveUpload = resolve
            })
        })

        const { runUploadQueue, clearTasks } = useFileUpload()
        const tasks: UploadTask[] = [
            { id: 'task-1', file: new File(['a'], 'a.txt'), name: 'a.txt', size: 1, progress: 0, status: 'pending' },
            { id: 'task-2', file: new File(['b'], 'b.txt'), name: 'b.txt', size: 1, progress: 0, status: 'pending' },
        ]
        const uploadPromise = runUploadQueue(tasks)

        await vi.waitFor(() => expect(capturedSignal).toBeDefined())
        clearTasks()
        expect(capturedSignal?.aborted).toBe(true)
        resolveUpload([{ id: 1 } as SystemFile, { id: 2 } as SystemFile])
        await uploadPromise

        expect(tasks.every((task) => task.status !== 'success')).toBe(true)
    })

    it('clearTasks 后迟到的上传响应不得改写成功状态或触发结果回调', async () => {
        const { uploadSystemFile: mockUploadSystemFile } = await import('@/modules/system/service')
        let resolveUpload!: (value: SystemFile) => void
        vi.mocked(mockUploadSystemFile).mockImplementation(
            async () =>
                new Promise((resolve) => {
                    resolveUpload = resolve
                })
        )
        hoisted.mockCalculateHash.mockResolvedValue('hash-code')
        const onResult = vi.fn()
        const { runUploadQueue, clearTasks } = useFileUpload()
        const task: UploadTask = { id: 'task-1', file: new File(['a'], 'a.txt'), name: 'a.txt', size: 1, progress: 0, status: 'pending' }
        const uploadPromise = runUploadQueue([task], { enableMultipart: true, onResult })

        await vi.waitFor(() => expect(mockUploadSystemFile).toHaveBeenCalledTimes(1))
        clearTasks()
        resolveUpload({ id: 1 } as SystemFile)
        await uploadPromise

        expect(task.status).not.toBe('success')
        expect(onResult).not.toHaveBeenCalled()
    })

    it('单任务 retry 应创建可由 clearTasks 取消的信号', async () => {
        const { uploadSystemFile: mockUploadSystemFile } = await import('@/modules/system/service')
        let resolveUpload!: (value: SystemFile) => void
        let capturedSignal: AbortSignal | undefined
        vi.mocked(mockUploadSystemFile).mockImplementation(
            async (_file, options) =>
                new Promise((resolve) => {
                    capturedSignal = options?.signal
                    resolveUpload = resolve
                })
        )
        hoisted.mockCalculateHash.mockResolvedValue('hash-code')
        const { uploadOneTask, clearTasks } = useFileUpload()
        const task: UploadTask = { id: 'task-1', file: new File(['a'], 'a.txt'), name: 'a.txt', size: 1, progress: 0, status: 'error' }
        const retryPromise = uploadOneTask(task, task.uploadOptions)

        await vi.waitFor(() => expect(capturedSignal).toBeDefined())
        clearTasks()
        expect(capturedSignal?.aborted).toBe(true)
        resolveUpload({ id: 1 } as SystemFile)
        await retryPromise

        expect(task.status).not.toBe('success')
    })

    it('retry 时 uploadOneTask 应使用 task 自身固化的 uploadOptions', async () => {
        const { uploadSystemFile: mockUploadSystemFile } = await import('@/modules/system/service')
        vi.mocked(mockUploadSystemFile).mockReset().mockResolvedValue({ id: 1 } as SystemFile)

        const { uploadOneTask } = useFileUpload()

        const task: UploadTask = {
            id: 'task-1',
            file: new File(['a'], 'a.txt', { type: 'text/plain' }),
            name: 'a.txt',
            size: 1,
            progress: 0,
            status: 'error' as const,
            uploadOptions: { folderId: 101, enableMultipart: true },
        }

        await uploadOneTask(task, task.uploadOptions)

        expect(vi.mocked(mockUploadSystemFile)).toHaveBeenCalledWith(
            expect.any(File),
            expect.objectContaining({
                folder_id: 101,
            })
        )
    })
})
