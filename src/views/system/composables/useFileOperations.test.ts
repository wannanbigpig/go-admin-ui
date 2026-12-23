import { hasPermission } from '@/utils/auth'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { ElMessageBox, ElTable, ElTableColumn } from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFileOperations } from './useFileOperations'
import { useFileFolder } from './useFileFolder'
import { buildFileQueryParams } from './fileQuery'
import type { SystemFile } from '@/types/system'

const mocks = vi.hoisted(() => ({
    detail: vi.fn(),
    references: vi.fn(),
    renameFolder: vi.fn(),
    move: vi.fn(),
    moveFolder: vi.fn(),
    batchRemove: vi.fn(),
    removeFolder: vi.fn(),
    folderStats: vi.fn(),
    remove: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    batchRestore: vi.fn(),
    destroyOne: vi.fn(),
    destroy: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
}))
vi.mock('@/utils/auth', () => ({ hasPermission: vi.fn(() => true) }))
vi.mock('@/modules/system/service', () => ({
    fetchSystemFileTrashList: mocks.trash,
    modifySystemFileFolder: mocks.renameFolder,
    moveSystemFiles: mocks.move,
    moveSystemFileFolder: mocks.moveFolder,
    removeSystemFilesBatch: mocks.batchRemove,
    removeSystemFileFolder: mocks.removeFolder,
    fetchSystemFileFolderStats: mocks.folderStats,
    fetchSystemFileDetail: mocks.detail,
    fetchSystemFileReferences: mocks.references,
    removeSystemFile: mocks.remove,
    restoreSystemFileFromTrash: mocks.restore,
    restoreSystemFilesBatchFromTrash: mocks.batchRestore,
    destroySystemFileFromTrash: mocks.destroyOne,
    destroySystemFilesBatchFromTrash: mocks.destroy,
}))
vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('element-plus', async (original) => ({
    ...await original<typeof import('element-plus')>(),
    ElMessage: { success: mocks.success, warning: mocks.warning, error: mocks.error },
    ElMessageBox: { confirm: vi.fn().mockResolvedValue('confirm') },
}))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))

const files = [{ id: 1, origin_name: 'one.txt' }, { id: 2, origin_name: 'two.txt' }] as SystemFile[]
const createHarness = () => {
    let flow!: ReturnType<typeof useFileOperations>
    let folders!: ReturnType<typeof useFileFolder>
    const loadFolderTree = vi.fn().mockResolvedValue(undefined)
    const getList = vi.fn().mockResolvedValue(undefined)
    const wrapper = mount(defineComponent({ setup() {
        folders = useFileFolder()
        flow = useFileOperations({ selectedFolderId: folders.selectedFolderId, onFolderDeleted: folders.clearDeletedFolder, getList, loadFolderTree })
        return () => h(ElTable, { data: flow.trashList.value, rowKey: 'id', onSelectionChange: flow.handleTrashSelectionChange }, () => h(ElTableColumn, { type: 'selection' }))
    } }))
    return { flow, wrapper, loadFolderTree, getList, folders }
}

describe('file recycle bin operations', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.trash.mockResolvedValue({ list: [...files], total: 2 })
    })

    it('回收站按恢复和永久删除分别授权，确认期间失去权限时不继续操作', async () => {
        const allowed = ref(['file:list', 'file:delete'])
        vi.mocked(hasPermission).mockImplementation((code, visible) => !!visible && typeof code === 'string' && allowed.value.includes(code))
        const { flow, wrapper } = createHarness()
        try {
            flow.openTrashDialog()
            flow.handleTrashSelectionChange(files)
            await flow.handleRestore(files[0])
            await flow.handleBatchRestore()
            await flow.handleDestroy(files[0])
            await flow.handleBatchDestroy()
            expect(mocks.restore).not.toHaveBeenCalled()
            expect(mocks.batchRestore).not.toHaveBeenCalled()
            expect(ElMessageBox.confirm).not.toHaveBeenCalled()
            allowed.value = ['file:list', 'file:restore']
            await flow.handleRestore(files[0])
            expect(mocks.restore).toHaveBeenCalledOnce()
            allowed.value = ['file:list', 'file:destroy']
            const pending = flow.handleDestroy(files[1])
            allowed.value = ['file:list']
            await pending
            expect(ElMessageBox.confirm).toHaveBeenCalledOnce()
            expect(mocks.destroyOne).not.toHaveBeenCalled()
            expect(mocks.destroy).not.toHaveBeenCalled()
        } finally {
            vi.mocked(hasPermission).mockReset()
            wrapper.unmount()
        }
    })

    it.each([0, 1, 2])('shows the move result when %i files move', async (moved) => {
        const { flow, wrapper, getList } = createHarness()
        mocks.move.mockResolvedValue({ moved, skipped: 2 - moved, total: 2 })
        expect(await flow.moveItemsToFolder(files, 3)).toBe(moved > 0)
        expect(mocks.success).toHaveBeenCalledTimes(moved === 2 ? 1 : 0)
        expect(mocks.warning).toHaveBeenCalledTimes(moved < 2 ? 1 : 0)
        expect(getList).toHaveBeenCalledTimes(moved > 0 ? 1 : 0)
        wrapper.unmount()
    })

    it('批量删除遇到引用时保留服务端原因，重新查看引用时不沿用失败标题', async () => {
        const { flow, wrapper } = createHarness()
        const message = '该文件已关联产品'
        mocks.batchRemove.mockResolvedValueOnce({ deleted: 0, failed: 1, failures: [{ message, references: [{ owner_id: 42 }] }] })
        flow.handleSelectionChange([files[0]])
        await flow.handleBatchDelete()
        expect(flow.referencesDialogTitle.value).toBe(message)
        await flow.openReferencesDialog({ ...files[1], references: [] })
        expect(flow.referencesDialogTitle.value).toBe('system.file.referencesTitle')
        wrapper.unmount()
    })

    it.each(['批删文件', '删除目录', '批删目录'])('%s 受阻时，旧查询不能遮挡或替换当前引用', async (action) => {
        const { flow, wrapper } = createHarness()
        const pending = Promise.withResolvers<{ owner_id: number }[]>()
        mocks.references.mockReturnValueOnce(pending.promise)
        const first = flow.openReferencesDialog(files[0])
        expect(flow.referencesLoading.value).toBe(true)
        flow.showReferencesDialog.value = false

        const references = [{ owner_id: 42 }]
        const folder = { id: 7, parent_id: 2, name: 'Docs', item_type: 'folder' as const, created_at: '', updated_at: '' }
        if (action === '批删文件') {
            mocks.batchRemove.mockResolvedValueOnce({ deleted: 0, failed: 1, failures: [{ message: '文件被引用', references }] })
            flow.handleSelectionChange([files[1]])
            await flow.handleBatchDelete()
        } else {
            mocks.folderStats.mockResolvedValueOnce({ file_count: 1, child_folder_count: 0 })
            mocks.removeFolder.mockRejectedValueOnce({ data: { references } })
            if (action === '删除目录') {
                await flow.handleDelete(folder)
            } else {
                flow.handleSelectionChange([folder])
                await flow.handleBatchDelete()
            }
        }
        expect(flow.showReferencesDialog.value).toBe(true)
        expect.soft(flow.referencesLoading.value).toBe(false)
        expect(flow.activeReferences.value).toEqual(references)
        pending.resolve([{ owner_id: 11 }])
        await first
        expect(flow.referencesDialogTitle.value).toBe(action === '批删文件' ? '文件被引用' : 'system.file.deleteBlockedTitle')
        expect(flow.activeReferences.value).toEqual(references)
        wrapper.unmount()
    })

    it('批删返回前打开另一文件的引用，迟到的失败不抢占弹窗或提前结束加载', async () => {
        const { flow, wrapper } = createHarness()
        const batch = Promise.withResolvers<unknown>()
        const pending = Promise.withResolvers<{ owner_id: number }[]>()
        mocks.batchRemove.mockReturnValueOnce(batch.promise)
        mocks.references.mockReturnValueOnce(pending.promise)
        flow.handleSelectionChange([files[0]])
        const deletion = flow.handleBatchDelete()
        await flushPromises()
        expect(mocks.batchRemove).toHaveBeenCalledWith({ ids: [files[0].id] })
        const viewing = flow.openReferencesDialog(files[1])
        batch.resolve({ deleted: 0, failed: 1, failures: [{ message: '旧文件被引用', references: [{ owner_id: 11 }] }] })
        await deletion
        expect(flow.referencesDialogTitle.value).toBe('system.file.referencesTitle')
        expect(flow.referencesLoading.value).toBe(true)
        expect(flow.activeReferences.value).toEqual([])
        expect(mocks.error).toHaveBeenCalledWith('system.file.batchDeleteFailed')
        pending.resolve([{ owner_id: 42 }])
        await viewing
        expect(flow.activeReferences.value).toEqual([{ owner_id: 42 }])
        expect(flow.referencesLoading.value).toBe(false)
        wrapper.unmount()
    })

    it('同批后续目录受阻不重复打开已经关闭的文件引用提示', async () => {
        const { flow, wrapper } = createHarness()
        const folder = { id: 7, parent_id: 2, name: 'Docs', item_type: 'folder' as const, created_at: '', updated_at: '' }
        const removal = Promise.withResolvers<void>()
        mocks.folderStats.mockResolvedValueOnce({ file_count: 1, child_folder_count: 0 })
        mocks.batchRemove.mockResolvedValueOnce({ deleted: 0, failed: 1, failures: [{ message: '文件被引用', references: [{ owner_id: 42 }] }] })
        mocks.removeFolder.mockReturnValueOnce(removal.promise)
        flow.handleSelectionChange([files[0], folder])
        const deleting = flow.handleBatchDelete()
        await flushPromises()
        expect(flow.showReferencesDialog.value).toBe(true)
        flow.showReferencesDialog.value = false
        removal.reject({ data: { references: [{ owner_id: 11 }] } })
        await deleting
        expect(flow.showReferencesDialog.value).toBe(false)
        expect(flow.activeReferences.value).toEqual([{ owner_id: 42 }])
        expect(mocks.error).toHaveBeenCalledWith('system.file.batchDeleteFailed')
        wrapper.unmount()
    })

    it.each([true, false])('同名文件先后删除受阻，只允许确认后一个文件，旧请求先返回 %s', async (olderFirst) => {
        const { flow, wrapper } = createHarness()
        const older = Promise.withResolvers<void>()
        const newer = Promise.withResolvers<void>()
        mocks.remove.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise).mockResolvedValueOnce(undefined)
        const first = flow.handleDelete(files[0])
        await flushPromises()
        const second = flow.handleDelete({ ...files[1], origin_name: files[0].origin_name })
        await flushPromises()
        const blocked = (owner_id: number) => ({ code: 11008, data: { references: [{ owner_id }] } })
        if (olderFirst) {
            older.reject(blocked(11))
            await first
            expect.soft(flow.showDeleteConfirmDialog.value).toBe(false)
            expect.soft(flow.isFileOperationPending(files[1])).toBe(true)
        }
        newer.reject(blocked(42))
        await second
        expect(flow.showDeleteConfirmDialog.value).toBe(true)
        if (!olderFirst) {
            older.reject(blocked(11))
            await first
        }
        expect.soft(flow.deleteConfirmReferences.value).toEqual([{ owner_id: 42 }])
        await flow.confirmForceDelete()
        expect(mocks.remove).toHaveBeenLastCalledWith(files[1].id, true)
        wrapper.unmount()
    })

    it('文件删除按类型和 ID 隔离，重复删除和重叠批次不能提交，同 ID 目录仍可操作', async () => {
        const { flow, wrapper } = createHarness()
        const pending = Promise.withResolvers<void>()
        mocks.remove.mockReturnValueOnce(pending.promise)
        const first = flow.handleDelete(files[0])
        await flushPromises()
        const same = { ...files[0], id: String(files[0].id) }
        await flow.handleDelete(same)
        flow.handleSelectionChange([same, files[1]])
        await flow.handleBatchDelete()
        expect(mocks.remove).toHaveBeenCalledOnce()
        expect(mocks.batchRemove).not.toHaveBeenCalled()
        expect(ElMessageBox.confirm).toHaveBeenCalledOnce()
        mocks.folderStats.mockResolvedValueOnce({ file_count: 0, child_folder_count: 0 })
        await flow.handleDelete({ id: 1, parent_id: 2, name: 'Docs', item_type: 'folder', created_at: '', updated_at: '' })
        expect(mocks.removeFolder).toHaveBeenCalledWith(1)
        expect(flow.isFileOperationPending(files[0])).toBe(true)
        pending.resolve()
        await first
        expect(flow.isFileOperationPending(files[0])).toBe(false)
        wrapper.unmount()
    })

    it.each(['single', 'batch'])('切换范围后不再为旧目录弹出删除确认 %s', async (mode) => {
        const { flow, wrapper } = createHarness()
        const folder = { id: 7, parent_id: 2, name: 'Docs', item_type: 'folder' as const, created_at: '', updated_at: '' }
        const stats = Promise.withResolvers<unknown>()
        mocks.folderStats.mockReturnValueOnce(stats.promise)
        flow.handleSelectionChange([folder])
        const request = mode === 'single' ? flow.handleDelete(folder) : flow.handleBatchDelete()
        flow.resetSelectionScope()
        stats.resolve({ file_count: 1, child_folder_count: 0 })
        await request
        expect(ElMessageBox.confirm).not.toHaveBeenCalled()
        expect(mocks.removeFolder).not.toHaveBeenCalled()
        expect(flow.isFileOperationPending(folder)).toBe(false)
        wrapper.unmount()
    })

    it('目录统计期间锁住本批目标，确认取消后释放所有锁', async () => {
        const { flow, wrapper } = createHarness()
        const folder = { id: 7, parent_id: 2, name: 'Docs', item_type: 'folder' as const, created_at: '', updated_at: '' }
        const stats = Promise.withResolvers<unknown>()
        mocks.folderStats.mockReturnValueOnce(stats.promise)
        flow.handleSelectionChange([folder, files[0]])
        const batch = flow.handleBatchDelete()
        await flow.handleDelete(files[0])
        await flow.handleDelete(folder)
        await flow.handleBatchDelete()
        expect(mocks.folderStats).toHaveBeenCalledOnce()
        expect(ElMessageBox.confirm).not.toHaveBeenCalled()
        vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce('cancel')
        stats.resolve({ file_count: 0, child_folder_count: 0 })
        await batch
        expect(flow.isFileOperationPending(folder)).toBe(false)
        expect(flow.isFileOperationPending(files[0])).toBe(false)
        expect(flow.batchDeleting.value).toBe(false)
        wrapper.unmount()
    })

    it('取消其他行硬删除不会解锁恢复请求，单项和批量互斥，失败后可重试', async () => {
        const { flow, wrapper } = createHarness()
        const pending = Promise.withResolvers<void>()
        mocks.restore.mockReturnValueOnce(pending.promise)
        const restore = flow.handleRestore(files[0])
        vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce('cancel')
        await flow.handleDestroy(files[1])
        expect(flow.isFileOperationPending(files[0])).toBe(true)
        expect(flow.isFileOperationPending(files[1])).toBe(false)
        await flow.handleRestore(files[0])
        await flow.handleDestroy(files[0])
        flow.handleTrashSelectionChange(files)
        await flow.handleBatchRestore()
        await flow.handleBatchDestroy()
        expect(mocks.restore).toHaveBeenCalledOnce()
        expect(mocks.destroyOne).not.toHaveBeenCalled()
        expect(mocks.batchRestore).not.toHaveBeenCalled()
        expect(mocks.destroy).not.toHaveBeenCalled()
        pending.reject(new Error('restore failed'))
        await restore
        const batchPending = Promise.withResolvers<void>()
        mocks.batchRestore.mockReturnValueOnce(batchPending.promise)
        const batch = flow.handleBatchRestore()
        await flow.handleDestroy(files[1])
        expect(mocks.batchRestore).toHaveBeenCalledWith([1, 2])
        expect(mocks.destroyOne).not.toHaveBeenCalled()
        batchPending.resolve()
        await batch
        await flow.handleDestroy(files[1])
        expect(mocks.destroyOne).toHaveBeenCalledWith(2)
        wrapper.unmount()
    })

    it('取消另一行的移动后，批量删除仍使用原勾选文件', async () => {
        const { flow, wrapper } = createHarness()
        mocks.batchRemove.mockResolvedValue({ deleted: 1, failed: 0 })
        flow.handleSelectionChange([files[0]])
        flow.openSingleMoveDialog(files[1])
        expect(flow.selectedFiles.value).toEqual([files[0]])
        flow.showMoveDialog.value = false
        await flow.handleBatchDelete()
        expect(mocks.batchRemove).toHaveBeenCalledWith({ ids: [1] })
        expect(mocks.move).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('单项移动只提交目标文件，失败后取消并重开批量移动使用原勾选', async () => {
        const { flow, wrapper } = createHarness()
        mocks.move.mockRejectedValueOnce(new Error('move failed')).mockResolvedValueOnce({ moved: 1, skipped: 0 })
        flow.handleSelectionChange([files[0]])
        flow.openSingleMoveDialog(files[1])
        flow.moveTargetFolderId.value = 5
        await flow.submitMoveDialog()
        expect(mocks.move).toHaveBeenCalledWith({ ids: [2], folder_id: 5 })
        expect(flow.showMoveDialog.value).toBe(true)
        expect(flow.selectedFiles.value).toEqual([files[0]])
        flow.showMoveDialog.value = false
        flow.openBatchMoveDialog()
        flow.moveTargetFolderId.value = 6
        await flow.submitMoveDialog()
        expect(mocks.move).toHaveBeenLastCalledWith({ ids: [1], folder_id: 6 })
        expect(flow.showMoveDialog.value).toBe(false)
        wrapper.unmount()
    })

    it('移动同 ID 的目录不会连带移动文件，且正常刷新目录和列表', async () => {
        const { flow, wrapper, getList, loadFolderTree } = createHarness()
        flow.handleSelectionChange([files[0]])
        flow.openSingleMoveDialog({ id: 1, parent_id: 2, name: 'Docs', item_type: 'folder', created_at: '', updated_at: '' })
        expect(flow.selectedFiles.value).toEqual([files[0]])
        flow.moveTargetFolderId.value = 3
        await flow.submitMoveDialog()
        expect(mocks.moveFolder).toHaveBeenCalledWith(1, 3)
        expect(mocks.move).not.toHaveBeenCalled()
        expect(loadFolderTree).toHaveBeenCalledOnce()
        expect(getList).toHaveBeenCalledOnce()
        expect(flow.showMoveDialog.value).toBe(false)
        wrapper.unmount()
    })

    it.each([
        { id: 7, batch: false, target: null },
        { id: 2, batch: false, target: null },
        { id: 2, batch: true, target: null },
        { id: 8, batch: false, target: 7 },
    ])('删除目录 $id 后列表与新建位置一致，批量模式 $batch', async ({ id, batch, target }) => {
        const { flow, folders, wrapper, getList, loadFolderTree } = createHarness()
        const folder = (id: number) => ({ id, parent_id: id === 7 ? 2 : null, name: '目录' + id, item_type: 'folder' as const, created_at: '', updated_at: '' })
        const child = folder(7)
        folders.folderTree.value = [{ ...folder(2), children: [child] }, folder(8)]
        folders.handleFolderSelect(child)
        mocks.folderStats.mockResolvedValue({ file_count: 0, child_folder_count: id === 2 ? 1 : 0 })
        mocks.removeFolder.mockResolvedValue(undefined)
        loadFolderTree.mockImplementation(async () => { folders.folderTree.value = [] })
        getList.mockImplementation(async () => buildFileQueryParams({ folder_id: 7 }, 'all', folders.selectedFolderId.value, []))
        if (batch) {
            flow.handleSelectionChange([folder(id)])
            await flow.handleBatchDelete()
        } else {
            await flow.handleDelete(folder(id))
        }
        expect(getList).toHaveBeenCalledOnce()
        await expect(getList.mock.results[0].value).resolves.toMatchObject({ folder_id: target ?? 0 })
        expect(folders.selectedFolderId.value).toBe(target)
        folders.openCreateFolderDialog()
        expect(folders.folderForm.parent_id).toBe(target)
        wrapper.unmount()
    })

    it('uses the empty-folder message and reports blocked batch deletion', async () => {
        const { flow, wrapper, folders } = createHarness()
        const folder = { id: 7, parent_id: 2, name: 'Empty', item_type: 'folder' as const, created_at: '', updated_at: '' }
        mocks.folderStats.mockResolvedValue({ file_count: 0, child_folder_count: 0 })
        folders.handleFolderSelect(folder)
        mocks.removeFolder.mockRejectedValue({ data: { references: [{ owner_type: 'product', owner_id: 42 }] } })
        await flow.handleDelete(folder)
        expect(flow.referencesDialogTitle.value).toBe('system.file.deleteBlockedTitle')
        expect(ElMessageBox.confirm).toHaveBeenCalledWith('system.file.deleteFolderConfirm', expect.anything(), expect.anything())
        flow.handleSelectionChange([folder])
        await flow.handleBatchDelete()
        expect(folders.selectedFolderId.value).toBe(7)
        expect(mocks.success).not.toHaveBeenCalled()
        expect(mocks.error).toHaveBeenCalledWith('system.file.batchDeleteFailed')
        wrapper.unmount()
    })

    it.each(['single', 'batch'])('refreshes restored ancestor folders after %s restore', async (mode) => {
        const { flow, wrapper, loadFolderTree, getList } = createHarness()
        flow.selectedTrashFiles.value = [files[0]]
        if (mode === 'single') await flow.handleRestore(files[0])
        else await flow.handleBatchRestore()
        expect(loadFolderTree).toHaveBeenCalledOnce()
        expect(getList).toHaveBeenCalledOnce()
        wrapper.unmount()
    })

    it.each(['恢复', '彻底删除'])('回收站重开后旧批量%s不清空新勾选或带回旧错误', async (action) => {
        const { flow, wrapper } = createHarness()
        const pending = Promise.withResolvers<unknown>()
        const restore = action === '恢复'
        const operation = restore ? mocks.batchRestore : mocks.destroy
        operation.mockReturnValueOnce(pending.promise)
        flow.openTrashDialog()
        await flow.loadTrashList()
        const checkboxes = () => wrapper.findAll('tbody input[type="checkbox"]')
        await checkboxes()[0]!.setValue(true)
        const running = restore ? flow.handleBatchRestore() : flow.handleBatchDestroy()
        await flushPromises()
        expect(operation).toHaveBeenCalledWith([files[0].id])
        flow.showTrashDialog.value = false
        flow.openTrashDialog()
        await flow.loadTrashList()
        await checkboxes()[0]!.setValue(false)
        await checkboxes()[1]!.setValue(true)
        pending.resolve(restore ? undefined : { failed: 1, destroyed: 0, failures: [{ id: 1, message: '旧失败' }] })
        await running
        await flushPromises()
        expect.soft(flow.trashDestroyFailures.value).toEqual([])
        expect(flow.selectedTrashFiles.value).toEqual([files[1]])
        expect(checkboxes()[1]!.element).toHaveProperty('checked', true)
        wrapper.unmount()
    })

    it.each([0, 1, 2])('reports %i failed deletions and retains failed checkboxes', async (failed) => {
        const { flow, wrapper } = createHarness()
        await flow.loadTrashList()
        await flushPromises()
        await wrapper.find('thead input[type="checkbox"]').setValue(true)
        await vi.waitFor(() => expect(flow.selectedTrashFiles.value).toHaveLength(2))
        const remaining = files.slice(0, failed)
        mocks.destroy.mockResolvedValue({ total: 2, destroyed: 2 - failed, failed, failures: remaining.map((file) => ({ id: file.id, message: 'Storage unavailable' })) })
        mocks.trash.mockResolvedValue({ list: remaining.map((file) => ({ ...file })), total: failed })
        await flow.handleBatchDestroy()
        await flushPromises()
        expect(mocks.success).toHaveBeenCalledTimes(failed === 0 ? 1 : 0)
        expect(mocks.warning).toHaveBeenCalledTimes(failed === 1 ? 1 : 0)
        expect(mocks.error).toHaveBeenCalledTimes(failed === 2 ? 1 : 0)
        expect(flow.selectedTrashFiles.value.map((file) => file.id)).toEqual(remaining.map((file) => file.id))
        expect(wrapper.findAll('tbody input[type="checkbox"]:checked')).toHaveLength(failed)
        expect(flow.trashDestroyFailures.value).toHaveLength(failed)
        if (failed) expect(flow.trashDestroyFailures.value[0].message).toBe('Storage unavailable')
        wrapper.unmount()
    })
})

it('renames folders using only the fields supported by the update endpoint', async () => {
    const { flow, wrapper, loadFolderTree } = createHarness()
    flow.openRenameDialog({ id: 7, parent_id: 2, name: 'Old', item_type: 'folder', created_at: '', updated_at: '' })
    flow.renameForm.name = 'Renamed'
    await flow.submitRenameDialog()
    expect(mocks.renameFolder).toHaveBeenCalledWith({ id: 7, name: 'Renamed' })
    expect(loadFolderTree).toHaveBeenCalled()
    expect(flow.showRenameDialog.value).toBe(false)
    wrapper.unmount()
})

it('retries a referenced file deletion with force only after confirmation', async () => {
    const { flow, wrapper, getList } = createHarness()
    mocks.remove.mockRejectedValueOnce({ code: 11008, data: { references: [{ owner_type: 'product', owner_id: 42 }] } }).mockResolvedValueOnce(undefined)
    await flow.handleDelete(files[0])
    expect(flow.showDeleteConfirmDialog.value).toBe(true)
    expect(mocks.remove).toHaveBeenLastCalledWith(files[0].id)
    await flow.confirmForceDelete()
    expect(mocks.remove).toHaveBeenLastCalledWith(files[0].id, true)
    expect(flow.showDeleteConfirmDialog.value).toBe(false)
    expect(getList).toHaveBeenCalled()
    wrapper.unmount()
})

it('同一强制删除只提交一次，关闭重开后旧请求不能关闭或解锁新确认框', async () => {
    const { flow, wrapper } = createHarness()
    const old = Promise.withResolvers<void>()
    const current = Promise.withResolvers<void>()
    const blocked = { code: 11008, data: { references: [{ owner_id: 42 }] } }
    mocks.remove.mockRejectedValueOnce(blocked).mockReturnValueOnce(old.promise).mockRejectedValueOnce(blocked).mockReturnValueOnce(current.promise)
    await flow.handleDelete(files[0])
    const first = flow.confirmForceDelete()
    await flow.confirmForceDelete()
    expect(mocks.remove).toHaveBeenCalledTimes(2)
    flow.showDeleteConfirmDialog.value = false
    mocks.batchRemove.mockClear()
    flow.handleSelectionChange([files[0]])
    await flow.handleBatchDelete()
    expect(flow.isFileOperationPending(files[0])).toBe(true)
    expect(mocks.batchRemove).not.toHaveBeenCalled()
    await flow.handleDelete(files[1])
    const second = flow.confirmForceDelete()
    expect(mocks.remove).toHaveBeenLastCalledWith(files[1].id, true)
    old.resolve()
    await first
    expect(flow.showDeleteConfirmDialog.value).toBe(true)
    expect(flow.deleteConfirmLoading.value).toBe(true)
    current.resolve()
    await second
    expect(flow.showDeleteConfirmDialog.value).toBe(false)
    expect(flow.deleteConfirmLoading.value).toBe(false)
    wrapper.unmount()
})

it('keeps the newly opened file detail when the previous file resolves last', async () => {
    const { flow, wrapper } = createHarness()
    let resolveFirst!: (value: SystemFile) => void
    mocks.detail
        .mockReturnValueOnce(
            new Promise((resolve) => {
                resolveFirst = resolve
            })
        )
        .mockResolvedValueOnce({ ...files[1], uuid: 'second', references: [] })
    try {
        const first = flow.openDetailDrawer(files[0])
        flow.showDetailDrawer.value = false
        await flow.openDetailDrawer(files[1])
        resolveFirst({ ...files[0], uuid: 'first', references: [] })
        await first
        expect(flow.currentDetail.value?.uuid).toBe('second')
    } finally {
        wrapper.unmount()
    }
})
