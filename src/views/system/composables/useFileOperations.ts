import { useFilePermissions } from './useFilePermissions'
import { useDialogSession } from '@/composables/useDialogSession'
import { ref, computed, reactive, shallowRef, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Logger } from '@/utils/logger'
import { CONFIRM_DIALOG_TITLE } from '@/constants/messages'
import type { SystemFile, SystemFileFolder, SystemFileReference, SystemFileBatchDestroyResult } from '@/types/system'
import {
    fetchSystemFileDetail,
    fetchSystemFileFolderStats,
    removeSystemFile,
    removeSystemFileFolder,
    fetchSystemFileTrashList,
    restoreSystemFileFromTrash,
    restoreSystemFilesBatchFromTrash,
    destroySystemFileFromTrash,
    destroySystemFilesBatchFromTrash,
    fetchSystemFileReferences,
    modifySystemFile,
    modifySystemFileFolder,
    removeSystemFilesBatch,
    moveSystemFileFolder,
    moveSystemFiles,
} from '@/modules/system/service'
import { ROOT_FOLDER_KEY } from './useFileFolder'

export type FileOperationItem = (SystemFile & { item_type?: 'file' }) | (SystemFileFolder & { item_type: 'folder'; origin_name?: string; total_size?: number; file_count?: number; child_folder_count?: number })

type OperationTarget = Pick<SystemFile, 'id' | 'item_type'>
export const getOperationItemKey = (item: OperationTarget) => `${item.item_type === 'folder' ? 'folder' : 'file'}-${item.id}`

export function useFileOperations(options: {
    selectedFolderId: Ref<number | string | null>
    getList: () => Promise<void>
    loadFolderTree: () => Promise<void>
    onFolderDeleted: (id: number | string) => void
}) {
    const { t } = useI18n()
    const { canDetail, canUpdate, canDelete, canRestore, canDestroy } = useFilePermissions()
    const { selectedFolderId, getList, loadFolderTree } = options

    const selectedFiles = ref<FileOperationItem[]>([])
    let scope = 0
    const resetSelectionScope = () => {
        scope++
        selectedFiles.value = []
    }
    const selectedTrashFiles = ref<SystemFile[]>([])
    const trashDestroyFailures = ref<NonNullable<SystemFileBatchDestroyResult['failures']>>([])
    const batchDeleting = ref(false)
    const batchTrashOperating = ref(false)
    const showMoveDialog = ref(false)
    const captureMoveSession = useDialogSession(showMoveDialog)
    const moveSubmitting = ref(false)
    const moveTargetFolderId = ref<number | string | null>(null)
    const singleMoveItem = shallowRef<FileOperationItem | null>(null)

    const showDetailDrawer = ref(false)
    const detailLoading = ref(false)
    const currentDetail = ref<SystemFile | null>(null)
    const detailReferences = ref<SystemFileReference[]>([])

    // 单项和批量操作共享目标锁。确认或统计目录前锁定整批，取消时只释放本次持有的键。
    const pendingKeys = reactive(new Set<string>())
    const isFileOperationPending = (item: OperationTarget) => pendingKeys.has(getOperationItemKey(item))
    const lockTargets = (items: OperationTarget[]) => {
        const keys = items.map(getOperationItemKey)
        if (keys.some((key) => pendingKeys.has(key))) return
        keys.forEach((key) => pendingKeys.add(key))
        return () => keys.forEach((key) => pendingKeys.delete(key))
    }

    const showReferencesDialog = ref(false)
    const referencesLoading = ref(false)
    const activeReferences = ref<SystemFileReference[]>([])
    const referenceContext = shallowRef<{ name: string | number } | { message?: string }>()
    const referencesDialogTitle = computed(() => {
        const context = referenceContext.value
        if (!context) return ''
        return 'name' in context ? t('system.file.referencesTitle', { name: context.name }) : context.message || t('system.file.deleteBlockedTitle')
    })

    // 引用文件删除确认弹窗状态
    const showDeleteConfirmDialog = ref(false)
    const captureDeleteSession = useDialogSession(showDeleteConfirmDialog)
    const deleteConfirmLoading = ref(false)
    const deleteConfirmName = ref('')
    const deleteConfirmReferences = ref<SystemFileReference[]>([])
    const deleteConfirmWarning = computed(() => t('system.file.deleteReferencedConfirm', { count: deleteConfirmReferences.value.length }))
    const pendingDeleteFile = ref<SystemFile | null>(null)

    const showRenameDialog = ref(false)
    const captureRenameSession = useDialogSession(showRenameDialog)
    const renameSubmitting = ref(false)
    const renameTarget = ref<FileOperationItem | null>(null)
    const renameForm = reactive({ name: '' })

    const showTrashDialog = ref(false)
    const captureTrashSession = useDialogSession(showTrashDialog)
    const trashList = ref<SystemFile[]>([])
    const trashLoading = ref(false)

    const trashPagination = reactive({
        page: 1,
        pageSize: 10,
        total: 0,
        pageChange: (page: number) => {
            trashPagination.page = page
            loadTrashList()
        },
        pageSizeChange: (pageSize: number) => {
            trashPagination.page = 1
            trashPagination.pageSize = pageSize
            loadTrashList()
        },
    })

    const moveDialogTitle = computed(() => {
        if (!singleMoveItem.value) return t('system.file.batchMove')
        return isFolderItem(singleMoveItem.value) ? t('system.file.moveFolder') : t('system.file.moveFile')
    })
    const renameDialogTitle = computed(() => (isFolderItem(renameTarget.value) ? t('system.file.renameFolder') : t('system.file.renameFile')))

    const normalizeFolderId = (value?: number | string | null) => (value === ROOT_FOLDER_KEY || value === undefined || value === '' || value === 0 || value === '0' ? null : value)
    const normalizeFolderSelectValue = (value?: number | string | null): number | string | null => (normalizeFolderId(value) === null ? ROOT_FOLDER_KEY : (value ?? null))

    const isFolderItem = (item?: FileOperationItem | null): item is Extract<FileOperationItem, { item_type: 'folder' }> => item?.item_type === 'folder'
    const isFileItem = (item?: FileOperationItem | null): item is SystemFile => !isFolderItem(item)
    const splitOperationItems = (items: FileOperationItem[]) => ({
        files: items.filter(isFileItem),
        folders: items.filter(isFolderItem),
    })
    const getItemName = (item: FileOperationItem | null) => {
        if (!item) return ''
        return isFolderItem(item) ? item.name : item.origin_name || item.display_name || item.name || ''
    }

    const handleSelectionChange = (selection: FileOperationItem[]) => {
        selectedFiles.value = selection
    }

    const openBatchMoveDialog = () => {
        if (!canUpdate.value) return
        if (selectedFiles.value.length === 0) {
            ElMessage.warning(t('system.file.selectFileFirst'))
            return
        }
        singleMoveItem.value = null
        moveTargetFolderId.value = normalizeFolderSelectValue(selectedFolderId.value)
        showMoveDialog.value = true
    }

    const openSingleMoveDialog = (item: FileOperationItem) => {
        if (!canUpdate.value) return
        singleMoveItem.value = item
        moveTargetFolderId.value = normalizeFolderSelectValue(isFolderItem(item) ? item.parent_id : selectedFolderId.value)
        showMoveDialog.value = true
    }

    const moveItemsToFolder = async (items: FileOperationItem[], targetFolderId?: number | string | null) => {
        if (!canUpdate.value || moveSubmitting.value) return false
        const { files, folders } = splitOperationItems(items)
        if (files.length === 0 && folders.length === 0) {
            ElMessage.warning(t('system.file.selectFileFirst'))
            return false
        }

        const selection = selectedFiles.value
        moveSubmitting.value = true
        let moved = 0
        let skipped = 0
        try {
            const normalizedTargetFolderId = normalizeFolderId(targetFolderId)
            if (files.length > 0) {
                const result = await moveSystemFiles({ ids: files.map((item) => item.id), folder_id: normalizedTargetFolderId })
                moved += result.moved
                skipped += result.skipped
            }
            for (const folder of folders) {
                await moveSystemFileFolder(folder.id, normalizedTargetFolderId)
                moved++
            }
            if (skipped > 0 || moved === 0) {
                ElMessage.warning(t('system.file.moveSummary', { moved, skipped }))
            } else {
                ElMessage.success(t('system.file.moveSuccess'))
            }
            return moved > 0
        } catch (error) {
            if (moved > 0) ElMessage.warning(t('system.file.moveInterrupted', { moved }))
            Logger.error('移动文件资源失败:', error)
            return false
        } finally {
            try {
                if (moved > 0) {
                    if (selectedFiles.value === selection) selectedFiles.value = []
                    await loadFolderTree()
                    await getList()
                }
            } finally {
                moveSubmitting.value = false
            }
        }
    }

    const submitMoveDialog = async () => {
        const isCurrent = captureMoveSession()
        if (!showMoveDialog.value || moveSubmitting.value) return
        const targets = singleMoveItem.value ? [singleMoveItem.value] : selectedFiles.value
        try {
            const moved = await moveItemsToFolder(targets, moveTargetFolderId.value)
            if (moved && isCurrent()) showMoveDialog.value = false
        } catch (error) {
            Logger.error('移动文件资源失败:', error)
        }
    }

    let detailRequest = 0
    const openDetailDrawer = async (row: FileOperationItem) => {
        if (!canDetail.value) return
        const request = ++detailRequest
        currentDetail.value = null
        showDetailDrawer.value = true
        detailLoading.value = true
        detailReferences.value = []
        try {
            if (isFolderItem(row)) {
                const stats = await fetchSystemFileFolderStats(row.id)
                if (request !== detailRequest || !showDetailDrawer.value) return
                currentDetail.value = {
                    id: row.id,
                    item_type: 'folder',
                    uid: 0,
                    folder_id: row.parent_id ?? null,
                    logical_path: row.path || '',
                    display_name: row.name,
                    origin_name: row.name,
                    name: row.name,
                    path: row.path || '',
                    size: stats.total_size || row.total_size || 0,
                    uuid: '',
                    mime_type: '',

                    is_public: 0,
                    file_count: stats.file_count,
                    child_folder_count: stats.child_folder_count,
                    total_size: stats.total_size,
                    created_at: row.created_at,
                    updated_at: row.updated_at,
                } as SystemFile
                return
            }
            const detail = await fetchSystemFileDetail(row.id)
            if (request !== detailRequest || !showDetailDrawer.value) return
            const references = Array.isArray(detail.references) ? detail.references : await fetchSystemFileReferences({ id: row.id })
            if (request !== detailRequest || !showDetailDrawer.value) return
            currentDetail.value = detail
            detailReferences.value = references
        } catch (error) {
            Logger.error('获取文件资源详情失败:', error)
        } finally {
            if (request === detailRequest) {
                detailLoading.value = false
            }
        }
    }

    const openRenameDialog = (item: FileOperationItem) => {
        if (!canUpdate.value) return
        renameTarget.value = item
        renameForm.name = getItemName(item)
        showRenameDialog.value = true
    }

    const submitRenameDialog = async () => {
        if (!canUpdate.value || renameSubmitting.value) return
        const isCurrent = captureRenameSession()
        const target = renameTarget.value
        const name = renameForm.name.trim()
        if (!target || !name) {
            ElMessage.warning(t('system.file.fileNameRequired'))
            return
        }
        renameSubmitting.value = true
        try {
            if (isFolderItem(target)) {
                await modifySystemFileFolder({ id: target.id, name })
                await loadFolderTree()
            } else {
                await modifySystemFile({ id: target.id, origin_name: name })
            }
            ElMessage.success(t('common.result.editSuccess'))
            if (isCurrent()) showRenameDialog.value = false
            await getList()
        } catch (error) {
            Logger.error('重命名文件资源失败:', error)
        } finally {
            renameSubmitting.value = false
        }
    }

    const formatReferenceField = (row: SystemFileReference) => {
        const field = String(row.owner_field || '').trim()
        const name = String(row.field_name || '').trim()
        if (field && name) return `${field}（${name}）`
        return field || name || '-'
    }

    const findReferencesInError = (value: unknown): SystemFileReference[] => {
        if (!value || typeof value !== 'object') return []
        const record = value as Record<string, unknown>
        if (Array.isArray(record.references)) return record.references as SystemFileReference[]
        if (record.data) return findReferencesInError(record.data)
        if (record.response) return findReferencesInError(record.response)
        return []
    }

    // 查看和删除受阻共用弹窗。按发起顺序更新，取消或成功的删除不接管弹窗。
    let referenceSequence = 0
    let displayedReferenceRequest = 0
    const openReferencesDialog = async (row: SystemFile) => {
        if (!canDetail.value) return
        const request = ++referenceSequence
        displayedReferenceRequest = request
        referenceContext.value = { name: row.origin_name || row.uuid || row.id }
        activeReferences.value = []
        showReferencesDialog.value = true
        referencesLoading.value = true
        try {
            const references = Array.isArray(row.references) ? row.references : await fetchSystemFileReferences({ id: row.id })
            if (request === displayedReferenceRequest && showReferencesDialog.value) {
                activeReferences.value = references
            }
        } catch (error) {
            Logger.error('获取文件引用列表失败:', error)
        } finally {
            if (request === displayedReferenceRequest) {
                referencesLoading.value = false
            }
        }
    }

    let trashRequest = 0
    const loadTrashList = async () => {
        if (!canDetail.value) return
        const request = ++trashRequest
        trashLoading.value = true
        try {
            const result = await fetchSystemFileTrashList({
                page: trashPagination.page,
                per_page: trashPagination.pageSize,
                is_deleted: 1,
            })
            if (request !== trashRequest) return
            // 保持数组引用，让表格按 row-key 清理已删除项并保留失败项的勾选。
            trashList.value.splice(0, trashList.value.length, ...result.list)
            trashPagination.total = result.total
            trashPagination.page = result.page ?? trashPagination.page
            trashPagination.pageSize = result.pageSize ?? trashPagination.pageSize
        } catch (error) {
            if (request !== trashRequest) return
            Logger.error('获取文件回收站列表失败:', error)
            trashList.value = []
            trashPagination.total = 0
        } finally {
            if (request === trashRequest) {
                trashLoading.value = false
            }
        }
    }

    const openTrashDialog = () => {
        if (!canDetail.value) return
        trashDestroyFailures.value = []
        showTrashDialog.value = true
    }

    const handleRestore = async (row: SystemFile) => {
        if (!canRestore.value) return
        const release = lockTargets([row])
        if (!release) return
        try {
            await restoreSystemFileFromTrash(row.id)
            trashDestroyFailures.value = trashDestroyFailures.value.filter((failure) => String(failure.id) !== String(row.id))
            await loadFolderTree()
            ElMessage.success(t('system.file.restoreSuccess'))
            await loadTrashList()
            await getList()
        } catch (error) {
            Logger.error('恢复文件失败:', error)
        } finally {
            release()
        }
    }

    const handleDestroy = async (row: SystemFile) => {
        if (!canDestroy.value) return
        const release = lockTargets([row])
        if (!release) return
        const isCurrent = captureTrashSession()
        try {
            await ElMessageBox.confirm(t('system.file.destroyConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
            if (!isCurrent() || !canDestroy.value) return
            await destroySystemFileFromTrash(row.id)
            ElMessage.success(t('common.result.deleteSuccess'))
            await loadTrashList()
        } catch (error) {
            if (error === 'cancel' || error === 'close') return
            Logger.error('硬删除文件失败:', error)
        } finally {
            release()
        }
    }

    const showReferenceFailure = (request: number, references: SystemFileReference[], title?: string) => {
        // 同一批次只展示首个引用失败，后续目录失败仍计入批量结果。
        if (request <= displayedReferenceRequest) return
        displayedReferenceRequest = request
        referencesLoading.value = false
        activeReferences.value = references
        referenceContext.value = { message: title }
        showReferencesDialog.value = true
    }

    const deleteFolderWithConfirm = async (folder: Extract<FileOperationItem, { item_type: 'folder' }>) => {
        const current = scope
        const stats = await fetchSystemFileFolderStats(folder.id)
        if (current !== scope || !canDelete.value) return
        await ElMessageBox.confirm(
            stats.file_count || stats.child_folder_count
                ? t('system.file.deleteFolderCascadeConfirm', { fileCount: stats.file_count, folderCount: stats.child_folder_count })
                : t('system.file.deleteFolderConfirm'),
            t(CONFIRM_DIALOG_TITLE),
            { type: 'warning' }
        )
        if (current !== scope || !canDelete.value) return
        await removeSystemFileFolder(folder.id)
        options.onFolderDeleted(folder.id)
        ElMessage.success(t('common.result.deleteSuccess'))
        await loadFolderTree()
        await getList()
    }

    let fileDeleteRequest = 0
    const handleDelete = async (row: FileOperationItem) => {
        if (!canDelete.value) return
        const release = lockTargets([row])
        if (!release) return
        if (isFolderItem(row)) {
            const request = ++referenceSequence
            try {
                await deleteFolderWithConfirm(row)
            } catch (error) {
                if (error === 'cancel' || error === 'close') return
                const references = findReferencesInError(error)
                if (references.length > 0) {
                    showReferenceFailure(request, references)
                    return
                }
                Logger.error('删除文件夹失败:', error)
            } finally {
                release()
            }
            return
        }

        let request: number | undefined
        try {
            await ElMessageBox.confirm(t('system.file.deleteConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
            if (!canDelete.value) return
            // 以已确认的操作为准，较早的受阻响应不能更换强制删除目标。
            request = ++fileDeleteRequest
            showDeleteConfirmDialog.value = false
            await removeSystemFile(row.id)
            ElMessage.success(t('common.result.deleteSuccess'))
            await getList()
        } catch (error) {
            if (error === 'cancel' || error === 'close') return
            // 有引用：弹出输入名称确认弹窗
            const references = findReferencesInError(error)
            if (references.length > 0) {
                if (request !== fileDeleteRequest) return
                deleteConfirmLoading.value = false
                deleteConfirmReferences.value = references
                deleteConfirmName.value = row.origin_name
                pendingDeleteFile.value = row
                showDeleteConfirmDialog.value = true
                return
            }
            Logger.error('删除文件资源失败:', error)
        } finally {
            release()
        }
    }

    const confirmForceDelete = async () => {
        if (!canDelete.value) return
        const isCurrent = captureDeleteSession()
        const file = pendingDeleteFile.value
        if (!file || !showDeleteConfirmDialog.value || deleteConfirmLoading.value) return
        const release = lockTargets([file])
        if (!release) return
        const request = fileDeleteRequest
        deleteConfirmLoading.value = true
        try {
            await removeSystemFile(file.id, true)
            ElMessage.success(t('common.result.deleteSuccess'))
            if (isCurrent()) showDeleteConfirmDialog.value = false
            await getList()
        } catch (error) {
            Logger.error('强制删除文件资源失败:', error)
        } finally {
            release()
            if (request === fileDeleteRequest) deleteConfirmLoading.value = false
        }
    }

    const handleTrashSelectionChange = (selection: SystemFile[]) => {
        selectedTrashFiles.value = selection
    }

    const handleBatchRestore = async () => {
        if (!canRestore.value) return
        if (batchTrashOperating.value) return
        if (selectedTrashFiles.value.length === 0) {
            ElMessage.warning(t('system.file.selectFileFirst'))
            return
        }
        const release = lockTargets(selectedTrashFiles.value)
        if (!release) return
        const isCurrent = captureTrashSession()
        try {
            batchTrashOperating.value = true
            const ids = selectedTrashFiles.value.map((item) => item.id)
            await restoreSystemFilesBatchFromTrash(ids)
            if (isCurrent()) {
                trashDestroyFailures.value = []
                const restored = new Set(ids.map(String))
                selectedTrashFiles.value = selectedTrashFiles.value.filter((file) => !restored.has(String(file.id)))
            }
            await loadFolderTree()
            ElMessage.success(t('system.file.restoreSuccess'))
            await loadTrashList()
            await getList()
        } catch (error) {
            Logger.error('批量恢复文件失败:', error)
        } finally {
            release()
            batchTrashOperating.value = false
        }
    }

    const handleBatchDestroy = async () => {
        if (!canDestroy.value) return
        if (batchTrashOperating.value) return
        if (selectedTrashFiles.value.length === 0) {
            ElMessage.warning(t('system.file.selectFileFirst'))
            return
        }
        const release = lockTargets(selectedTrashFiles.value)
        if (!release) return
        const isCurrent = captureTrashSession()
        const ids = selectedTrashFiles.value.map((item) => item.id)
        batchTrashOperating.value = true
        try {
            await ElMessageBox.confirm(t('system.file.batchDestroyConfirm', { count: ids.length }), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
            if (!isCurrent() || !canDestroy.value) return
            trashDestroyFailures.value = []
            const result = await destroySystemFilesBatchFromTrash(ids)
            if (isCurrent()) {
                trashDestroyFailures.value = result.failures || []
                const destroyed = new Set(ids.map(String))
                for (const failure of trashDestroyFailures.value) destroyed.delete(String(failure.id))
                selectedTrashFiles.value = selectedTrashFiles.value.filter((file) => !destroyed.has(String(file.id)))
            }
            if (result.failed === 0) {
                ElMessage.success(t('system.file.batchDestroySuccess', { count: result.destroyed }))
            } else if (result.destroyed > 0) {
                ElMessage.warning(t('system.file.batchDestroyPartial', { success: result.destroyed, failed: result.failed }))
            } else {
                ElMessage.error(t('system.file.batchDestroyFailed'))
            }
            await loadTrashList()
        } catch (error) {
            if (error === 'cancel' || error === 'close') return
            Logger.error('批量彻底删除文件失败:', error)
        } finally {
            release()
            batchTrashOperating.value = false
        }
    }

    const handleBatchDelete = async () => {
        if (!canDelete.value) return
        if (batchDeleting.value) return
        if (selectedFiles.value.length === 0) {
            ElMessage.warning(t('system.file.selectFileFirst'))
            return
        }

        const selection = selectedFiles.value
        const release = lockTargets(selection)
        if (!release) return
        batchDeleting.value = true
        const request = ++referenceSequence
        let deleted = 0
        let failed = 0
        try {
            const { files, folders } = splitOperationItems(selection)
            if (folders.length > 0) {
                const statsList = await Promise.all(folders.map((folder) => fetchSystemFileFolderStats(folder.id)))
                if (selection !== selectedFiles.value || !canDelete.value) return
                const fileCount = statsList.reduce((total, item) => total + Number(item.file_count || 0), 0)
                const childFolderCount = statsList.reduce((total, item) => total + Number(item.child_folder_count || 0), 0)
                await ElMessageBox.confirm(
                    t('system.file.batchDeleteWithFoldersConfirm', {
                        count: files.length + folders.length,
                        folderCount: folders.length,
                        fileCount,
                        childFolderCount,
                    }),
                    t(CONFIRM_DIALOG_TITLE),
                    { type: 'warning' }
                )
            } else {
                await ElMessageBox.confirm(t('system.file.batchDeleteConfirm', { count: files.length }), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
            }
            if (selection !== selectedFiles.value || !canDelete.value) return
            if (files.length > 0) {
                const fileResult = await removeSystemFilesBatch({
                    ids: files.map((item) => item.id),
                })

                deleted += fileResult.deleted
                failed += fileResult.failed
                const firstFailureWithReferences = (fileResult.failures || []).find((item) => Array.isArray(item.references) && item.references.length > 0)
                if (firstFailureWithReferences) {
                    showReferenceFailure(request, firstFailureWithReferences.references || [], firstFailureWithReferences.message)
                }
            }

            for (const folder of folders) {
                try {
                    await removeSystemFileFolder(folder.id)
                    options.onFolderDeleted(folder.id)
                    deleted++
                } catch (error) {
                    failed++
                    const references = findReferencesInError(error)
                    if (references.length > 0) showReferenceFailure(request, references)
                    Logger.warn('批量删除目录失败:', error)
                }
            }
            if (deleted > 0 && failed === 0) {
                ElMessage.success(t('system.file.batchDeleteSuccess', { count: deleted }))
            } else if (deleted > 0) {
                ElMessage.warning(t('system.file.batchDeletePartial', { success: deleted, failed }))
            } else {
                ElMessage.error(t('system.file.batchDeleteFailed'))
            }
        } catch (error) {
            if (error === 'cancel' || error === 'close') return
            Logger.error('批量删除文件资源失败:', error)
        } finally {
            try {
                if (deleted > 0) {
                    if (selectedFiles.value === selection) selectedFiles.value = []
                    await loadFolderTree()
                    await getList()
                }
            } finally {
                release()
                batchDeleting.value = false
            }
        }
    }

    return {
        selectedFiles,
        resetSelectionScope,
        batchDeleting,
        showMoveDialog,
        moveSubmitting,
        moveTargetFolderId,
        moveDialogTitle,
        showRenameDialog,
        renameSubmitting,
        renameTarget,
        renameForm,
        renameDialogTitle,
        showDetailDrawer,
        detailLoading,
        currentDetail,
        detailReferences,
        isFileOperationPending,
        showReferencesDialog,
        referencesLoading,
        activeReferences,
        referencesDialogTitle,
        showTrashDialog,
        trashList,
        trashLoading,
        trashPagination,
        selectedTrashFiles,
        trashDestroyFailures,
        batchTrashOperating,
        showDeleteConfirmDialog,
        deleteConfirmLoading,
        deleteConfirmName,
        deleteConfirmWarning,
        deleteConfirmReferences,
        confirmForceDelete,
        handleSelectionChange,
        handleTrashSelectionChange,
        moveItemsToFolder,
        openBatchMoveDialog,
        openSingleMoveDialog,
        submitMoveDialog,
        openDetailDrawer,
        openRenameDialog,
        submitRenameDialog,
        formatReferenceField,
        openReferencesDialog,
        loadTrashList,
        openTrashDialog,
        handleRestore,
        handleDestroy,
        handleDelete,
        handleBatchDelete,
        handleBatchRestore,
        handleBatchDestroy,
    }
}
