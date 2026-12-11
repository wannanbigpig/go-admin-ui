import { TimeBasis } from '@/constants/businessEnums'
import HashWorker from '@/utils/sha256.worker?worker'
import { Logger } from '@/utils/logger'
import axios from 'axios'
import { request } from '@/utils/request'
import { withStorageUploadTimeout } from '@/utils/storageUpload'
import { i18n } from '@/locales'
import * as systemApi from '@/api/system'
import { ErrorCode } from '@/constants/errorCodes'
import * as logApi from '@/api/log'
import { normalizeDetailData, normalizeListData, normalizeArrayData } from '@/modules/shared/response'
import type { NotificationSendPayload, NotificationSendResult } from '@/types/notification'
import type {
    SystemConfig,
    SystemConfigPayload,
    DictType,
    DictItem,
    DictOption,
    TaskDefinition,
    TaskRun,
    CronTaskState,
    CronRecordIncidentResult,
    SystemFile,
    StorageConfig,
    StorageConfigPayload,
    StorageSecretField,
    StorageTestResult,
    SmsConfig,
    SmsConfigPayload,
    SmsTestPayload,
    SmsTestResult,
    SystemFileReference,
    SystemFileFolder,
    SystemFileFolderPayload,
    SystemFilePayload,
    SystemFileBatchDeletePayload,
    SystemFileBatchDeleteResult,
    SystemFileMovePayload,
    SystemFileLocalUploadBatchResult,
    SystemFileLocalUploadFailure,
    SystemFileUploadCompletePayload,
    SystemFileUploadCompleteBatchPayload,
    SystemFileUploadCompleteBatchResult,
    SystemFileUploadCredential,
    SystemFileUploadCredentialPayload,
    SystemFileUploadCredentialBatchPayload,
    SystemFileUploadCredentialBatchResult,
    SystemFileUploadBatchFailure,
    SystemFileUploadCapabilities,
    SystemFileUploadOptions,
    SystemFileExportPayload,
    SystemFileExportResult,
    TaskRunEvent,
    TaskTriggerPayload,
    TaskTriggerResult,
    TaskCancelPayload,
    TaskRecordPolicyPayload,
    TaskOperationConfigPayload,
    TaskRunStats,
    TaskRunStatsQuery,
    TaskRunTrendPoint,
    RequestLogMaskConfig,
    MultipartInitPayload,
    MultipartInitResult,
    MultipartCompletePayload,
    MultipartAbortPayload,
} from '@/types/system'

interface LocalUploadBatchResolvedResult {
    items: SystemFile[]
    failures: SystemFileLocalUploadFailure[]
    message?: string
}

function normalizeBatchFailureEntry(entry: unknown): SystemFileUploadBatchFailure {
    const record = asRecord(entry)
    if (!record) {
        return {
            message: typeof entry === 'string' ? entry : '',
        }
    }
    return {
        client_id: typeof record.client_id === 'string' ? record.client_id : undefined,
        index: typeof record.index === 'number' ? record.index : undefined,
        code: typeof record.code === 'number' ? record.code : undefined,
        message: String(record.message || record.msg || record.error || ''),
        origin_name: typeof record.origin_name === 'string' ? record.origin_name : undefined,
    }
}

function normalizeCredentialBatchResult(response: unknown): SystemFileUploadCredentialBatchResult {
    const payload = normalizeDetailData<SystemFileUploadCredentialBatchResult>(response, {} as SystemFileUploadCredentialBatchResult)
    return {
        total: Number(payload.total || 0),
        success: Number(payload.success || 0),
        failed: Number(payload.failed || 0),
        items: Array.isArray(payload.items)
            ? payload.items.map((item) => ({
                  client_id: item?.client_id,
                  success: Boolean(item?.success),
                  data: item?.data ? normalizeDetailData<SystemFileUploadCredential>(item.data, {} as SystemFileUploadCredential) : undefined,
                  error: item?.error ? normalizeBatchFailureEntry(item.error) : undefined,
              }))
            : [],
    }
}

function normalizeCompleteBatchResult(response: unknown): SystemFileUploadCompleteBatchResult {
    const payload = normalizeDetailData<SystemFileUploadCompleteBatchResult>(response, {} as SystemFileUploadCompleteBatchResult)
    return {
        total: Number(payload.total || 0),
        success: Number(payload.success || 0),
        failed: Number(payload.failed || 0),
        items: Array.isArray(payload.items)
            ? payload.items.map((item) => ({
                  client_id: item?.client_id,
                  success: Boolean(item?.success),
                  data: item?.data ? normalizeDetailData<SystemFile>(item.data, {} as SystemFile) : undefined,
                  error: item?.error ? normalizeBatchFailureEntry(item.error) : undefined,
              }))
            : [],
    }
}

function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value as Record<string, unknown>
}

function extractFirstArray<T>(source: Record<string, unknown>, keys: string[]): T[] {
    for (const key of keys) {
        const value = source[key]
        if (Array.isArray(value)) {
            return value as T[]
        }
    }
    return []
}

function normalizeLocalUploadFailureEntry(entry: unknown): SystemFileLocalUploadFailure {
    const record = asRecord(entry)
    if (!record) {
        return {
            message: typeof entry === 'string' ? entry : '',
        }
    }
    return {
        index: typeof record.index === 'number' ? record.index : undefined,
        code: typeof record.code === 'number' ? record.code : undefined,
        message: String(record.message || record.msg || record.error || ''),
        origin_name: typeof record.origin_name === 'string' ? record.origin_name : undefined,
        name: typeof record.name === 'string' ? record.name : undefined,
        file_name: typeof record.file_name === 'string' ? record.file_name : undefined,
    }
}

function normalizeLocalUploadBatchPayload(payload: unknown, fallbackMessage = ''): LocalUploadBatchResolvedResult {
    if (Array.isArray(payload)) {
        return {
            items: payload as SystemFile[],
            failures: [],
            message: fallbackMessage,
        }
    }

    const record = asRecord(payload)
    if (!record) {
        return {
            items: [],
            failures: [],
            message: fallbackMessage,
        }
    }

    const nestedRecord = asRecord(record.data)
    const source = nestedRecord || record
    const items = extractFirstArray<SystemFile>(source, ['items', 'list', 'files', 'successes', 'success_items', 'uploaded', 'result'])
    const failures = extractFirstArray<unknown>(source, ['failures', 'failed', 'failed_items', 'errors', 'error_items']).map(normalizeLocalUploadFailureEntry)
    const message = String(source.message || source.msg || record.message || record.msg || fallbackMessage || '')

    if (items.length > 0 || failures.length > 0) {
        return { items, failures, message }
    }

    const legacyBatch = source as SystemFileLocalUploadBatchResult
    if (Array.isArray(legacyBatch.items) || Array.isArray(legacyBatch.failures)) {
        return {
            items: Array.isArray(legacyBatch.items) ? legacyBatch.items : [],
            failures: Array.isArray(legacyBatch.failures) ? legacyBatch.failures.map(normalizeLocalUploadFailureEntry) : [],
            message,
        }
    }

    return {
        items: [],
        failures: [],
        message,
    }
}

function parseLocalUploadBatchError(error: unknown): LocalUploadBatchResolvedResult {
    const record = asRecord(error)
    if (!record) {
        return { items: [], failures: [], message: '' }
    }

    const directData = record.data
    const directMessage = String(record.msg || record.message || '')
    const parsed = normalizeLocalUploadBatchPayload(directData, directMessage)
    if (parsed.items.length > 0 || parsed.failures.length > 0) {
        return parsed
    }

    const response = asRecord(record.response)
    const responseData = asRecord(response?.data)
    return normalizeLocalUploadBatchPayload(responseData?.data, String(responseData?.msg || responseData?.message || directMessage))
}

export async function fetchSystemConfigList(params?: Record<string, unknown>) {
    const response = await systemApi.getSystemConfigList(params)
    return normalizeListData<SystemConfig>(response)
}

export async function dispatchSystemNotification(data: NotificationSendPayload) {
    const response = await systemApi.sendSystemNotification(data)
    return normalizeDetailData<NotificationSendResult>(response, {} as NotificationSendResult)
}

export async function fetchSystemConfigDetail(id: number | string) {
    const response = await systemApi.getSystemConfigDetail({ id })
    return normalizeDetailData(response, {} as SystemConfig)
}

export async function addSystemConfig(data: SystemConfigPayload) {
    return systemApi.createSystemConfig(data)
}

export async function modifySystemConfig(data: SystemConfigPayload) {
    return systemApi.updateSystemConfig(data)
}

export async function removeSystemConfig(id: number | string) {
    return systemApi.deleteSystemConfig({ id })
}

export async function refreshSystemConfig() {
    return systemApi.refreshSystemConfigCache()
}

export async function fetchDictTypeList(params?: Record<string, unknown>) {
    const response = await systemApi.getDictTypeList(params)
    return normalizeListData<DictType>(response)
}

export async function fetchDictTypeDetail(id: number | string) {
    const response = await systemApi.getDictTypeDetail({ id })
    return normalizeDetailData(response, {} as DictType)
}

export async function addDictType(data: Record<string, unknown>) {
    return systemApi.createDictType(data)
}

export async function modifyDictType(data: Record<string, unknown>) {
    return systemApi.updateDictType(data)
}

export async function removeDictType(id: number | string) {
    return systemApi.deleteDictType({ id })
}

export async function fetchDictItemList(params: Record<string, unknown>) {
    const response = await systemApi.getDictItemList(params)
    return normalizeListData<DictItem>(response)
}

export async function addDictItem(data: Record<string, unknown>) {
    return systemApi.createDictItem(data)
}

export async function modifyDictItem(data: Record<string, unknown>) {
    return systemApi.updateDictItem(data)
}

export async function removeDictItem(id: number | string) {
    return systemApi.deleteDictItem({ id })
}

export async function fetchDictOptions(typeCode: string) {
    const response = await systemApi.getDictOptions({ type_code: typeCode })
    return normalizeArrayData<DictOption>(response)
}

export async function fetchTaskList(params?: Record<string, unknown>) {
    const response = await systemApi.getTaskList(params)
    return normalizeListData<TaskDefinition>(response)
}

export async function fetchTaskRunList(params?: Record<string, unknown>) {
    const response = await systemApi.getTaskRunList(params)
    return normalizeListData<TaskRun>(response)
}

export async function fetchTaskRunStats(params?: TaskRunStatsQuery) {
    const response = await systemApi.getTaskRunStats(params)
    return normalizeDetailData(response, {
        detail_time_basis: TimeBasis.finished_at,
        detail_start_time: '',
        detail_end_time: '',
        total_count: 0,
        success_count: 0,
        failed_count: 0,
        canceled_count: 0,
        timeout_count: 0,
        interrupted_count: 0,
        sampled_success_count: 0,
        duration_total_ms: 0,
        duration_max_ms: 0,
        duration_avg_ms: 0,
        success_rate: 0,
    } as TaskRunStats)
}

export async function fetchTaskRunStatsTrend(params?: TaskRunStatsQuery) {
    const response = await systemApi.getTaskRunStatsTrend(params)
    return normalizeArrayData<TaskRunTrendPoint>(response)
}

export async function modifyTaskRecordPolicy(data: TaskRecordPolicyPayload) {
    const response = await systemApi.updateTaskRecordPolicy(data)
    return normalizeDetailData(response, {} as TaskDefinition)
}

export async function fetchTaskRunDetail(id: number | string) {
    const response = await systemApi.getTaskRunDetail({ id })
    return normalizeDetailData(response, {} as TaskRun)
}

export async function fetchCronTaskStateList(params?: Record<string, unknown>) {
    const response = await systemApi.getCronTaskStateList(params)
    return normalizeListData<CronTaskState>(response)
}

export async function fetchCronRecordIncidents(params: Record<string, unknown>) {
    const response = await systemApi.getCronRecordIncidents(params)
    return normalizeDetailData<CronRecordIncidentResult>(response, { available: false })
}

export async function fetchSystemFileList(params?: Record<string, unknown>) {
    const response = await systemApi.getSystemFileList(params)
    return normalizeListData<SystemFile>(response)
}

export async function submitSystemFileExportTask(payload: SystemFileExportPayload) {
    const response = await systemApi.submitSystemFileExport(payload)
    return normalizeDetailData(response, {} as SystemFileExportResult)
}

export async function fetchSystemFileTrashList(params?: Record<string, unknown>) {
    const response = await systemApi.getSystemFileTrashList(params)
    return normalizeListData<SystemFile>(response)
}

export async function fetchSystemFileDetail(id: number | string) {
    const response = await systemApi.getSystemFileDetail({ id })
    return normalizeDetailData(response, {} as SystemFile)
}

export async function removeSystemFile(id: number | string, force?: boolean) {
    return systemApi.deleteSystemFile({ id, force: force ? 1 : 0 })
}

export async function removeSystemFilesBatch(data: SystemFileBatchDeletePayload) {
    const response = await systemApi.deleteSystemFileBatch(data)
    return normalizeDetailData(response, {
        total: 0,
        deleted: 0,
        failed: 0,
        failures: [],
    } as SystemFileBatchDeleteResult)
}

export async function restoreSystemFileFromTrash(id: number | string) {
    return systemApi.restoreSystemFile({ id })
}

export async function restoreSystemFilesBatchFromTrash(ids: (number | string)[]) {
    return systemApi.restoreSystemFileBatch({ ids })
}

export async function destroySystemFileFromTrash(id: number | string) {
    return systemApi.destroySystemFile({ id })
}

export async function destroySystemFilesBatchFromTrash(ids: (number | string)[]) {
    return systemApi.destroySystemFileBatch({ ids })
}

export async function fetchSystemFileReferences(params: { id?: number | string; file_id?: number | string; uuid?: string }) {
    const response = await systemApi.getSystemFileReferences(params)
    return normalizeListData<SystemFileReference>(response).list
}

export async function modifySystemFile(data: SystemFilePayload) {
    const response = await systemApi.updateSystemFile(data)
    return normalizeDetailData(response, {} as SystemFile)
}

export async function fetchSystemFileFolderTree(includeHidden?: boolean) {
    const response = await systemApi.getSystemFileFolderTree(includeHidden)
    return normalizeArrayData<SystemFileFolder>(response)
}

export async function addSystemFileFolder(data: SystemFileFolderPayload) {
    const response = await systemApi.createSystemFileFolder(data)
    return normalizeDetailData(response, {} as SystemFileFolder)
}

export async function modifySystemFileFolder(data: SystemFileFolderPayload) {
    const response = await systemApi.updateSystemFileFolder(data)
    return normalizeDetailData(response, {} as SystemFileFolder)
}

export async function removeSystemFileFolder(id: number | string) {
    return systemApi.deleteSystemFileFolder({ id, confirm: 1 })
}

export async function fetchSystemFileFolderStats(id: number | string) {
    return systemApi.getSystemFileFolderStats({ id })
}

export async function moveSystemFileFolder(id: number | string, targetParentId?: number | string | null) {
    return systemApi.moveSystemFileFolder({ id, target_parent_id: targetParentId ?? null })
}

export async function moveSystemFiles(data: SystemFileMovePayload) {
    return systemApi.moveSystemFile(data)
}

export async function fetchSystemFileUploadCredential(data: SystemFileUploadCredentialPayload) {
    const response = await systemApi.getSystemFileUploadCredential(data)
    return normalizeDetailData<SystemFileUploadCredential>(response, {})
}

export async function fetchSystemFileUploadCredentialBatch(data: SystemFileUploadCredentialBatchPayload) {
    const response = await systemApi.getSystemFileUploadCredentialBatch(data)
    return normalizeCredentialBatchResult(response)
}

export async function completeSystemFileUpload(data: SystemFileUploadCompletePayload) {
    const response = await systemApi.completeSystemFileUpload(data)
    return normalizeDetailData(response, {} as SystemFile)
}

export async function completeSystemFileUploadBatch(data: SystemFileUploadCompleteBatchPayload) {
    const response = await systemApi.completeSystemFileUploadBatch(data)
    return normalizeCompleteBatchResult(response)
}

export async function calculateSystemFileSha256(file: File, onProgress?: (progress: number) => void) {
    try {
        return await new Promise<string>((resolve, reject) => {
            const worker = new HashWorker()
            worker.onmessage = (e) => {
                const { type, progress, hash, error } = e.data
                if (type === 'progress') {
                    onProgress?.(progress)
                } else if (type === 'success') {
                    worker.terminate()
                    resolve(hash)
                } else if (type === 'error') {
                    worker.terminate()
                    reject(new Error(error))
                }
            }
            worker.onerror = (err) => {
                worker.terminate()
                reject(err)
            }
            worker.postMessage({ file })
        })
    } catch (error) {
        Logger.warn('Worker 计算 Hash 失败，降级为原生 Subtle Crypto 载入计算:', error)
        try {
            if (!globalThis.crypto?.subtle) {
                throw new Error('Web Crypto is not available', { cause: error })
            }
            const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer())
            return Array.from(new Uint8Array(hashBuffer))
                .map((value) => value.toString(16).padStart(2, '0'))
                .join('')
        } catch (fallbackError) {
            Logger.error('降级原生 Web Crypto 计算 Hash 失败:', fallbackError)
            throw new Error(`计算文件 Hash 失败: ${String(fallbackError)}`, { cause: fallbackError })
        }
    }
}

const buildUploadMeta = (file: File, options: SystemFileUploadOptions, hash: string) => ({
    hash,
    origin_name: options.origin_name || file.name,
    size: file.size,
    mime_type: options.mime_type || file.type || 'application/octet-stream',
    folder_id: options.folder_id ?? null,
    is_public: options.is_public ?? 0,
})

function resolveCredentialCompleteToken(credential: SystemFileUploadCredential) {
    const payloadToken = credential.complete_payload?.complete_token
    return String(credential.complete_token || (typeof payloadToken === 'string' ? payloadToken : '')).trim()
}

function buildDirectCompletePayload(credential: SystemFileUploadCredential, uploadMeta: ReturnType<typeof buildUploadMeta>, driver: SystemFileUploadOptions['driver'], reuse: boolean): SystemFileUploadCompletePayload {
    const completeToken = resolveCredentialCompleteToken(credential)
    if (!completeToken) {
        throw new Error(i18n.global.t('system.file.getUploadTokenFailed'))
    }
    return {
        complete_token: completeToken,
        reuse,
        driver: credential.driver || driver,
        ...uploadMeta,
    }
}

let cachedSystemFileUploadOptions: SystemFileUploadCapabilities | undefined

export function invalidateSystemFileUploadDriverCache() {
    cachedSystemFileUploadOptions = undefined
}

export async function fetchSystemFileUploadOptions(refresh = false) {
    if (!refresh && cachedSystemFileUploadOptions) return cachedSystemFileUploadOptions
    const response = await systemApi.getSystemFileUploadOptions()
    const options = normalizeDetailData<SystemFileUploadCapabilities>(response, {
        active_driver: 'local',
        max_file_size_mb: 0,
        allowed_extensions: [],
        allowed_mime_types: [],
        supports_direct_upload: false,
        supports_multipart_upload: false,
    })
    cachedSystemFileUploadOptions = {
        active_driver: options.active_driver || 'local',
        max_file_size_mb: Number(options.max_file_size_mb || 0),
        max_upload_body_mb: options.max_upload_body_mb,
        allowed_extensions: Array.isArray(options.allowed_extensions) ? options.allowed_extensions : [],
        allowed_mime_types: Array.isArray(options.allowed_mime_types) ? options.allowed_mime_types : [],
        supports_direct_upload: Boolean(options.supports_direct_upload),
        supports_multipart_upload: Boolean(options.supports_multipart_upload),
    }
    return cachedSystemFileUploadOptions
}

export async function resolveSystemFileUploadDriver(options: SystemFileUploadOptions = {}) {
    if (options.driver) return options.driver
    const uploadOptions = await fetchSystemFileUploadOptions()
    return uploadOptions.active_driver
}

async function uploadSystemFilesLocal(files: File[], options: SystemFileUploadOptions = {}): Promise<LocalUploadBatchResolvedResult> {
    try {
        const response = await systemApi.uploadSystemFileLocal(
            files,
            {
                folder_id: options.folder_id ?? '',
                is_public: options.is_public ?? 0,
                driver: 'local',
            },
            {
                onUploadProgress: (event) => options.onProgress?.(event.total ? Math.round((event.loaded * 100) / event.total) : 0),
                signal: options.signal,
            }
        )
        return normalizeLocalUploadBatchPayload(response)
    } catch (error) {
        const parsed = parseLocalUploadBatchError(error)
        if (parsed.items.length > 0 || parsed.failures.length > 0) {
            return parsed
        }
        throw error
    }
}

async function uploadSystemFileDirect(file: File, options: SystemFileUploadOptions) {
    const hash = options.hash || (await calculateSystemFileSha256(file))
    const uploadMeta = buildUploadMeta(file, options, hash)
    const credential = await fetchSystemFileUploadCredential({
        ...uploadMeta,
        driver: options.driver,
    })

    if (credential.reuse) {
        options.onReuse?.()
        return completeSystemFileUpload(buildDirectCompletePayload(credential, uploadMeta, options.driver, true))
    }

    if (!credential.upload_url) {
        return completeSystemFileUpload(buildDirectCompletePayload(credential, uploadMeta, options.driver, false))
    }

    const method = String(credential.method || 'PUT').toUpperCase()
    const uploadURL = credential.upload_url
    if (credential.form_data && method === 'POST') {
        const formData = new FormData()
        Object.entries(credential.form_data).forEach(([key, value]) => formData.append(key, value))
        formData.append('file', file)
        await withStorageUploadTimeout(options.signal, (signal, keepAlive) => axios.post(uploadURL, formData, {
            headers: credential.headers,
            signal,
            onUploadProgress: (event) => {
                keepAlive()
                options.onProgress?.(event.total ? Math.round((event.loaded * 100) / event.total) : 0)
            },
        }))
    } else {
        await withStorageUploadTimeout(options.signal, (signal, keepAlive) => axios.request({
            url: uploadURL,
            method,
            data: file,
            headers: credential.headers,
            signal,
            onUploadProgress: (event) => {
                keepAlive()
                options.onProgress?.(event.total ? Math.round((event.loaded * 100) / event.total) : 0)
            },
        }))
    }

    return completeSystemFileUpload(buildDirectCompletePayload(credential, uploadMeta, options.driver, false))
}

export async function uploadSystemFile(file: File, options: SystemFileUploadOptions = {}) {
    const driver = await resolveSystemFileUploadDriver(options)
    const hash = options.hash || (await calculateSystemFileSha256(file))
    if (driver === 'local') {
        const response = await systemApi.uploadSystemFileLocal(
            file,
            {
                hash,
                origin_name: options.origin_name || file.name,
                size: file.size,
                mime_type: options.mime_type || file.type,
                folder_id: options.folder_id ?? '',
                is_public: options.is_public ?? 0,
                driver,
            },
            {
                onUploadProgress: (event) => options.onProgress?.(event.total ? Math.round((event.loaded * 100) / event.total) : 0),
                signal: options.signal,
            }
        )
        return normalizeDetailData(response, {} as SystemFile)
    }

    try {
        return await uploadSystemFileDirect(file, { ...options, hash, driver })
    } catch (error: unknown) {
        // 如果错误码是 LocalStorageMultipartUnsupported 或 FileTooLarge，自动降级为本地普通上传
        const errObj = error as { code?: number; data?: { code?: number } } | null | undefined
        const code = errObj?.code ?? errObj?.data?.code
        if (code === ErrorCode.LocalStorageMultipartUnsupported || code === ErrorCode.FileTooLarge) {
            Logger.warn(`直传触发 ${code} 错误，自动降级为本地普通上传:`, error)
            const response = await systemApi.uploadSystemFileLocal(
                file,
                {
                    hash,
                    origin_name: options.origin_name || file.name,
                    size: file.size,
                    mime_type: options.mime_type || file.type,
                    folder_id: options.folder_id ?? '',
                    is_public: options.is_public ?? 0,
                    driver: 'local',
                },
                {
                    onUploadProgress: (event) => options.onProgress?.(event.total ? Math.round((event.loaded * 100) / event.total) : 0),
                    signal: options.signal,
                }
            )
            return normalizeDetailData(response, {} as SystemFile)
        }
        throw error
    }
}

export async function uploadSystemFiles(files: File[], options: SystemFileUploadOptions = {}) {
    if (files.length === 0) return []
    const driver = await resolveSystemFileUploadDriver(options)
    if (driver === 'local') {
        const result = await uploadSystemFilesLocal(files, { ...options, driver })
        if (result.failures.length > 0 || result.items.length !== files.length) {
            const error = new Error(result.message || i18n.global.t('system.file.partialUploadFailed'))
            Object.assign(error, {
                code: -1,
                data: result,
            })
            throw error
        }
        return result.items
    }

    const result: SystemFile[] = []
    for (const file of files) {
        result.push(await uploadSystemFile(file, { ...options, driver }))
    }
    return result
}

export async function fetchStorageConfig() {
    const response = await systemApi.getStorageConfig()
    return normalizeDetailData(response, {} as StorageConfig)
}

export async function updateStorageConfig(data: StorageConfigPayload) {
    const response = await systemApi.saveStorageConfig(data)
    invalidateSystemFileUploadDriverCache()
    return response
}

export async function testStorageConnection(data: StorageConfigPayload) {
    const response = await systemApi.testStorageConfig(data)
    return normalizeDetailData(response, {} as StorageTestResult)
}

export async function fetchStorageSecret(driver: string, field: StorageSecretField) {
    const response = await systemApi.getStorageSecret({ driver, field })
    const detail = normalizeDetailData(response, { value: '' })
    return String(detail.value || '')
}

export async function fetchSmsConfig() {
    const response = await systemApi.getSmsConfig()
    return normalizeDetailData(response, {} as SmsConfig)
}

export async function updateSmsConfig(data: SmsConfigPayload) {
    return await systemApi.saveSmsConfig(data)
}

export async function testSmsConnection(data: SmsTestPayload) {
    const response = await systemApi.testSmsConfig(data)
    return normalizeDetailData(response, {} as SmsTestResult)
}

export async function fetchTaskRunEvents(runId: number | string) {
    const response = await systemApi.getTaskRunEvents({ run_id: runId })
    return normalizeArrayData<TaskRunEvent>(response)
}

export async function triggerTaskNow(data: TaskTriggerPayload) {
    const response = await systemApi.triggerTask(data)
    return normalizeDetailData(response, {} as TaskTriggerResult)
}

export async function modifyTaskOperationConfig(data: TaskOperationConfigPayload) {
    const response = await systemApi.updateTaskOperationConfig(data)
    return normalizeDetailData(response, {} as TaskDefinition)
}

export async function retryTaskByRunId(runId: number | string) {
    const response = await systemApi.retryTaskRun({ run_id: runId })
    return normalizeDetailData(response, {} as TaskTriggerResult)
}

export async function cancelTaskByRunId(runId: number | string, reason = '') {
    const payload: TaskCancelPayload = { run_id: runId }
    if (reason.trim()) {
        payload.reason = reason.trim()
    }
    const response = await systemApi.cancelTaskRun(payload)
    return normalizeDetailData(response, {} as TaskTriggerResult)
}

export async function fetchRequestLogMaskConfig() {
    const response = await logApi.getRequestLogMaskConfig()
    return normalizeDetailData(response, {
        common: [],
        request_header: [],
        request_body: [],
        response_header: [],
        response_body: [],
    } as RequestLogMaskConfig)
}

export async function updateRequestLogMaskConfig(data: RequestLogMaskConfig) {
    const response = await logApi.updateRequestLogMaskConfig(data)
    return normalizeDetailData(response, data)
}

export async function fetchSystemFileBlob(uuid: string, variant?: 'thumb', signal?: AbortSignal) {
    return request<Blob>(`/v1/file/${encodeURIComponent(uuid)}${variant ? `?variant=${variant}` : ''}`, 'GET', {
        responseType: 'blob',
        rawBlob: true,
        signal,
        silent: variant === 'thumb',
    })
}

export async function downloadSystemFileBlob(uuid: string, fileName?: string) {
    if (!uuid) return
    const blob = await fetchSystemFileBlob(uuid)
    downloadFileBlob(blob, fileName || uuid)
}

export function downloadFileBlob(blob: Blob, fileName: string) {
    const objectUrl = URL.createObjectURL(blob)
    try {
        const anchor = document.createElement('a')
        anchor.href = objectUrl
        anchor.download = fileName
        document.body.appendChild(anchor)
        anchor.click()
        document.body.removeChild(anchor)
    } finally {
        URL.revokeObjectURL(objectUrl)
    }
}

export async function initMultipartUpload(data: MultipartInitPayload) {
    const response = await systemApi.multipartInit(data)
    return normalizeDetailData<MultipartInitResult>(response, {} as MultipartInitResult)
}

export async function completeMultipartUpload(data: MultipartCompletePayload) {
    const response = await systemApi.multipartComplete(data)
    return normalizeDetailData(response, {} as SystemFile)
}

export async function abortMultipartUpload(data: MultipartAbortPayload) {
    return systemApi.multipartAbort(data)
}
