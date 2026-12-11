import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { ElMessageBox, ElTable, ElTableColumn } from 'element-plus'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useFileOperations } from './useFileOperations'
import type { SystemFile } from '@/types/system'

const mocks = vi.hoisted(() => ({
    detail: vi.fn(),
    renameFolder: vi.fn(),
    move: vi.fn(),
    removeFolder: vi.fn(),
    folderStats: vi.fn(),
    remove: vi.fn(),
    trash: vi.fn(),
    restore: vi.fn(),
    batchRestore: vi.fn(),
    destroy: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
}))
vi.mock('@/modules/system/service', () => ({
    fetchSystemFileTrashList: mocks.trash,
    modifySystemFileFolder: mocks.renameFolder,
    moveSystemFiles: mocks.move,
    removeSystemFileFolder: mocks.removeFolder,
    fetchSystemFileFolderStats: mocks.folderStats,
    fetchSystemFileDetail: mocks.detail,
    removeSystemFile: mocks.remove,
    restoreSystemFileFromTrash: mocks.restore,
    restoreSystemFilesBatchFromTrash: mocks.batchRestore,
    destroySystemFilesBatchFromTrash: mocks.destroy,
}))
vi.mock('./useFileFolder', () => ({ ROOT_FOLDER_KEY: 'root' }))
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
    const loadFolderTree = vi.fn().mockResolvedValue(undefined)
    const getList = vi.fn().mockResolvedValue(undefined)
    const wrapper = mount(defineComponent({ setup() {
        flow = useFileOperations({ selectedFolderId: ref(null), getList, loadFolderTree })
        return () => h(ElTable, { data: flow.trashList.value, rowKey: 'id', onSelectionChange: flow.handleTrashSelectionChange }, () => h(ElTableColumn, { type: 'selection' }))
    } }))
    return { flow, wrapper, loadFolderTree, getList }
}

describe('file recycle bin operations', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.trash.mockResolvedValue({ list: [...files], total: 2 })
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

    it('uses the empty-folder message and reports blocked batch deletion', async () => {
        const { flow, wrapper } = createHarness()
        const folder = { id: 7, parent_id: 2, name: 'Empty', item_type: 'folder' as const, created_at: '', updated_at: '' }
        mocks.folderStats.mockResolvedValue({ file_count: 0, child_folder_count: 0 })
        mocks.removeFolder.mockRejectedValue({ data: { references: [{ owner_type: 'product', owner_id: 42 }] } })
        await flow.handleDelete(folder)
        expect(ElMessageBox.confirm).toHaveBeenCalledWith('system.file.deleteFolderConfirm', expect.anything(), expect.anything())
        flow.handleSelectionChange([folder])
        await flow.handleBatchDelete()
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
