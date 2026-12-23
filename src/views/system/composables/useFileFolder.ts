import { useDialogSession } from '@/composables/useDialogSession'
import { ref, computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { Logger } from '@/utils/logger'
import type { SystemFileFolder } from '@/types/system'
import { fetchSystemFileFolderTree, addSystemFileFolder } from '@/modules/system/service'

export const ROOT_FOLDER_KEY = '__root__'
export type FolderTreeNode = SystemFileFolder & { isRoot?: boolean; children?: FolderTreeNode[] }

export function useFileFolder(options?: { onSelectFolder?: (folderId: number | string | null) => void; includeHidden?: () => boolean }) {
    const { t } = useI18n()
    const folderTree = ref<SystemFileFolder[]>([])
    const selectedFolderId = ref<number | string | null>(null)
    const showFolderDialog = ref(false)
    const captureFolderSession = useDialogSession(showFolderDialog)
    const folderSubmitting = ref(false)
    const folderForm = reactive<{ parent_id?: number | string | null; name: string }>({
        parent_id: null,
        name: '',
    })

    const normalizeFolderId = (value?: number | string | null) => {
        return value === ROOT_FOLDER_KEY || value === undefined ? null : value
    }

    const folderSelectOptions = computed<FolderTreeNode[]>(() => [
        {
            id: ROOT_FOLDER_KEY,
            parent_id: null,
            name: t('system.file.rootFolder'),
            isRoot: true,
            children: folderTree.value as FolderTreeNode[],
            created_at: '',
            updated_at: '',
        },
    ])

    const folderDialogTitle = computed(() => t('system.file.createFolder'))

    const currentLevelFolders = computed(() => {
        if (selectedFolderId.value === null || selectedFolderId.value === ROOT_FOLDER_KEY) {
            return folderTree.value.filter((f) => !f.parent_id)
        }

        const findChildren = (folders: FolderTreeNode[]): FolderTreeNode[] => {
            for (const f of folders) {
                if (f.id === selectedFolderId.value) return f.children || []
                if (f.children) {
                    const result = findChildren(f.children)
                    if (result.length) return result
                }
            }
            return []
        }
        return findChildren(folderTree.value)
    })

    const folderPath = computed(() => {
        if (!selectedFolderId.value || selectedFolderId.value === ROOT_FOLDER_KEY) return []

        const path: { id: number | string; name: string }[] = []
        const findPath = (folders: FolderTreeNode[], targetId: number | string): boolean => {
            for (const f of folders) {
                if (f.id === targetId) {
                    path.push({ id: f.id, name: f.name })
                    return true
                }
                if (f.children && findPath(f.children, targetId)) {
                    path.unshift({ id: f.id, name: f.name })
                    return true
                }
            }
            return false
        }
        findPath(folderTree.value, selectedFolderId.value)
        return path
    })

    let folderRequest = 0
    const loadFolderTree = async () => {
        const request = ++folderRequest
        try {
            const folders = await fetchSystemFileFolderTree(options?.includeHidden?.())
            if (request === folderRequest) folderTree.value = folders
        } catch (error) {
            Logger.error('获取文件目录树失败:', error)
            if (request === folderRequest) folderTree.value = []
        }
    }

    const handleFolderSelect = (folder: FolderTreeNode) => {
        selectedFolderId.value = normalizeFolderId(folder.id)
        options?.onSelectFolder?.(selectedFolderId.value)
    }

    // 删除成功后、重载目录树前，旧路径仍能判断级联删除是否包含当前目录。
    const clearDeletedFolder = (id: number | string) => {
        if (selectedFolderId.value === null) return false
        if (String(selectedFolderId.value) !== String(id) && !folderPath.value.some((folder) => String(folder.id) === String(id))) return false
        selectedFolderId.value = null
        return true
    }

    const openCreateFolderDialog = (folder?: SystemFileFolder) => {
        folderForm.parent_id = folder?.id ?? selectedFolderId.value
        folderForm.name = ''
        showFolderDialog.value = true
    }

    const submitFolderDialog = async () => {
        const isCurrent = captureFolderSession()
        if (folderSubmitting.value) return
        if (!folderForm.name.trim()) {
            ElMessage.warning(t('system.file.folderNameRequired'))
            return
        }
        folderSubmitting.value = true
        try {
            await addSystemFileFolder({ name: folderForm.name.trim(), parent_id: normalizeFolderId(folderForm.parent_id) })
            ElMessage.success(t('common.result.addSuccess'))
            if (isCurrent()) showFolderDialog.value = false
            await loadFolderTree()
        } catch (error) {
            Logger.error('保存文件目录失败:', error)
        } finally {
            folderSubmitting.value = false
        }
    }

    return {
        folderTree,
        selectedFolderId,
        showFolderDialog,
        folderSubmitting,
        folderForm,
        folderSelectOptions,
        folderDialogTitle,
        currentLevelFolders,
        folderPath,
        loadFolderTree,
        handleFolderSelect,
        clearDeletedFolder,
        openCreateFolderDialog,
        submitFolderDialog,
        normalizeFolderId,
    }
}
