<template>
    <div class="file-picker">
        <slot name="trigger" :open="openDialog">
            <button class="file-picker-trigger" type="button" @click="openDialog">
                <template v-if="selectedItems.length">
                    <AuthenticatedFileImage v-if="isImage(selectedItems[0])" :file="selectedItems[0]" fit="cover" class="file-picker-avatar" />
                    <span v-else class="file-picker-file">{{ selectedItems[0].origin_name || selectedItems[0].uuid || selectedItems[0].id }}</span>
                </template>
                <el-icon v-else class="file-picker-empty"><i-ep-plus /></el-icon>
            </button>
            <el-button v-if="selectedItems.length" class="file-picker-clear" size="small" link type="danger" @click="clearSelection">{{ t('common.actions.reset') }}</el-button>
        </slot>
        <input v-if="canUpload" ref="uploadInputRef" class="file-picker-input" type="file" :multiple="multiple" :accept="accept" @change="handleUploadInputChange" />

        <el-dialog v-model="showDialog" :title="t('filePicker.title')" width="880px" append-to-body @open="handleDialogOpen">
            <div class="file-picker-dialog">
                <aside v-loading="folderLoading" class="file-picker-folders">
                    <div class="file-picker-panel-title">{{ t('system.file.folderTitle') }}</div>
                    <el-tree
                        :data="folderTreeWithRoot"
                        node-key="id"
                        highlight-current
                        default-expand-all
                        :current-node-key="selectedFolderKey"
                        :props="{ label: 'name', children: 'children' }"
                        @node-click="handleFolderSelect"
                    />
                </aside>
                <section class="file-picker-files">
                    <div class="file-picker-toolbar">
                        <el-input v-model.trim="query.origin_name" :placeholder="t('system.file.originNamePlaceholder')" clearable @keyup.enter="reloadList" />
                        <el-button type="primary" :loading="loading" @click="reloadList">{{ t('common.actions.search') }}</el-button>
                        <el-button v-if="canUpload" @click="triggerUpload">{{ t(uploadButtonTextKey) }}</el-button>
                        <div v-if="showImageViewToggle" class="file-picker-view-toggle">
                            <el-button-group>
                                <el-button :type="viewMode === 'grid' ? 'primary' : ''" @click="setViewMode('grid')">
                                    <el-icon><Menu /></el-icon>
                                    <span>{{ t('filePicker.gridView') }}</span>
                                </el-button>
                                <el-button :type="viewMode === 'list' ? 'primary' : ''" @click="setViewMode('list')">
                                    <el-icon><List /></el-icon>
                                    <span>{{ t('filePicker.listView') }}</span>
                                </el-button>
                            </el-button-group>
                        </div>
                    </div>
                    <div
                        v-if="canUpload"
                        class="file-picker-dropzone"
                        role="button"
                        tabindex="0"
                        @keydown.enter.prevent="triggerUpload"
                        @keydown.space.prevent="triggerUpload"
                        :class="{ 'is-dragging': isDraggingUpload }"
                        @dragenter.prevent="handleUploadDragEnter"
                        @dragover.prevent="handleUploadDragOver"
                        @dragleave.prevent="handleUploadDragLeave"
                        @drop.prevent="handleUploadDrop"
                        @click="triggerUpload"
                    >
                        <div class="file-picker-drop-title">{{ t(dropUploadTitleKey) }}</div>
                        <div class="file-picker-drop-tip">{{ t(dropUploadTipKey) }}</div>
                    </div>
                    <div v-if="uploadTasks.length" class="file-picker-upload-queue">
                        <div v-for="task in uploadTasks" :key="task.id" class="file-picker-upload-task">
                            <div class="file-picker-upload-meta">
                                <span class="file-picker-upload-name">{{ task.name }}</span>
                                <el-tag size="small" :type="getUploadTaskTagType(task.status)">{{ getUploadTaskStatusLabel(task.status) }}</el-tag>
                            </div>
                            <el-progress :percentage="task.progress" :status="getUploadProgressStatus(task.status)" />
                            <div v-if="task.error" class="file-picker-upload-error">{{ task.error }}</div>
                        </div>
                    </div>
                    <div v-if="viewMode === 'grid'" v-loading="loading" :inert="loading || undefined" class="file-picker-grid">
                        <button
                            v-for="row in fileList"
                            :key="row.id"
                            type="button"
                            class="file-picker-grid-card"
                            :class="{ 'is-selected': isFileSelected(row) }"
                            @click="handleGridItemClick(row)"
                            @dblclick="handleGridItemDblClick(row)"
                        >
                            <div class="file-picker-grid-media">
                                <AuthenticatedFileImage v-if="isImage(row)" :file="row" fit="cover" class="file-picker-grid-thumb" lazy />
                                <div v-else class="file-picker-grid-file">{{ getFileExt(row) }}</div>
                                <div v-if="isFileSelected(row)" class="file-picker-grid-selected">
                                    <el-icon><Check /></el-icon>
                                </div>
                            </div>
                            <div class="file-picker-grid-name" :title="row.display_name || row.origin_name || row.uuid || '-'">
                                {{ row.display_name || row.origin_name || row.uuid || '-' }}
                            </div>
                            <div class="file-picker-grid-meta">{{ formatFileSize(row.size) }}</div>
                        </button>
                        <el-empty v-if="!loading && fileList.length === 0" :description="t('common.noData')" class="file-picker-empty-state" />
                    </div>
                    <el-table
                        v-else
                        ref="tableRef"
                        v-loading="loading"
                        :data="loading ? [] : fileList"
                        row-key="id"
                        height="300"
                        highlight-current-row
                        :current-row-key="selectedRowKey"
                        :row-class-name="getTableRowClassName"
                        @selection-change="handleSelectionChange"
                        @row-click="handleRowClick"
                        @row-dblclick="handleRowDblClick"
                    >
                        <el-table-column v-if="multiple" type="selection" width="48" reserve-selection />
                        <!-- @vue-generic {SystemFile} -->
                        <el-table-column :label="t('system.file.originName')" min-width="240" show-overflow-tooltip>
                            <template #default="{ row }">
                                <div class="file-picker-name">
                                    <AuthenticatedFileImage v-if="isImage(row)" :file="row" fit="cover" class="file-picker-list-thumb" lazy />
                                    <div v-else class="file-picker-list-file">{{ getFileExt(row) }}</div>
                                    <span>{{ row.display_name || row.origin_name || row.uuid || '-' }}</span>
                                </div>
                            </template>
                        </el-table-column>
                        <el-table-column prop="uuid" :label="t('system.file.uuid')" min-width="220" show-overflow-tooltip />
                        <!-- @vue-generic {SystemFile} -->
                        <el-table-column :label="t('system.file.size')" width="110" align="right">
                            <template #default="{ row }">{{ formatFileSize(row.size) }}</template>
                        </el-table-column>
                    </el-table>
                    <div v-if="offPageSelection.length" class="file-picker-pending">
                        <el-tag v-for="row in offPageSelection" :key="row.id" closable @close="removePendingRow(row)">
                            {{ row.display_name || row.origin_name || row.uuid }}
                        </el-tag>
                    </div>
                    <el-pagination
                        class="file-picker-pagination"
                        layout="total, prev, pager, next"
                        :total="pagination.total"
                        :current-page="pagination.page"
                        :page-size="pagination.per_page"
                        @current-change="handlePageChange"
                    />
                </section>
            </div>
            <template #footer>
                <el-button @click="showDialog = false">{{ t('common.actions.cancel') }}</el-button>
                <el-button type="primary" :disabled="!canConfirm" @click="confirmSelection">{{ t('common.actions.confirm') }}</el-button>
            </template>
        </el-dialog>
    </div>
</template>

<script setup lang="ts">
import { FileKind } from '@/constants/businessEnums'
import { computed, reactive, ref, watch, onUnmounted } from 'vue'
import { Check, List, Menu } from '@element-plus/icons-vue'
import { ElMessage, type TableInstance } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/utils/auth'
import { fetchSystemFileFolderTree, fetchSystemFileList } from '@/modules/system/service'
import { useDialogSession } from '@/composables/useDialogSession'
import { useFileUpload, type UploadTaskStatus } from '@/composables/useFileUpload'
import AuthenticatedFileImage from '@/views/system/components/AuthenticatedFileImage.vue'
import { Logger } from '@/utils/logger'
import type { StorageDriver, SystemFile, SystemFileFolder } from '@/types/system'

export interface FilePickerValue {
    id?: number | string
    uuid?: string
    url?: string
    thumbnail_url?: string
    origin_name?: string
    mime_type?: string
    size?: number
    is_public?: number
}

type FolderTreeNode = SystemFileFolder & { isRoot?: boolean; children?: FolderTreeNode[] }
type FilePickerMode = 'single-image' | 'single-file' | 'multi-file'
type FilePickerViewMode = 'grid' | 'list'

const ROOT_FOLDER_KEY = '__root__'
const GRID_PAGE_SIZE = 15
const LIST_PAGE_SIZE = 15

const props = withDefaults(
    defineProps<{
        modelValue?: string | FilePickerValue | FilePickerValue[] | null
        multiple?: boolean
        accept?: string
        maxSize?: number
        folderId?: number | string | null
        driver?: StorageDriver
        articleAttachable?: boolean
    }>(),
    {
        modelValue: null,
        multiple: false,
        accept: '',
        maxSize: 0,
        folderId: null,
        driver: undefined,
    }
)

const emit = defineEmits<{
    (event: 'update:modelValue', value: string | FilePickerValue | FilePickerValue[] | null): void
    (event: 'change', value: FilePickerValue | FilePickerValue[] | null): void
}>()

let uploadTimer: number | undefined

const acceptsImage = () => props.accept.split(',').some((item) => item.trim().startsWith('image/'))

const { t } = useI18n()
const canUpload = computed(() => hasPermission('file:create', true))
const pickerMode = computed<FilePickerMode>(() => {
    if (props.multiple) return 'multi-file'
    return acceptsImage() ? 'single-image' : 'single-file'
})
const showImageViewToggle = computed(() => pickerMode.value === 'single-image')
const showDialog = ref(false)
const captureDialogSession = useDialogSession(showDialog)
const loading = ref(false)
const folderLoading = ref(false)
const tableRef = ref<TableInstance>()
const uploadInputRef = ref<HTMLInputElement>()
const fileList = ref<SystemFile[]>([])
const folderTree = ref<SystemFileFolder[]>([])
const selectedRows = ref<SystemFile[]>([])
const selectedItems = ref<FilePickerValue[]>([])
const uploadedIds = new Set<string>()
const selectedFolderId = ref<number | string | null>(props.folderId)
const { uploadTasks, createUploadTask, runUploadQueue, clearTasks } = useFileUpload()
const uploadPending = ref(false)
const canConfirm = computed(() => showDialog.value && !uploadPending.value && !loading.value && selectedRows.value.length > 0)
const offPageSelection = computed(() => selectedRows.value.filter((row) => !fileList.value.some((file) => matchesPickerValue(file, row))))
const isDraggingUpload = ref(false)
const viewMode = ref<FilePickerViewMode>(pickerMode.value === 'single-image' ? 'grid' : 'list')
const query = reactive({
    origin_name: '',
})
const pagination = reactive({
    page: 1,
    per_page: LIST_PAGE_SIZE,
    total: 0,
})

const getPageSize = (mode = pickerMode.value, currentView = viewMode.value) => {
    if (mode === 'single-image' && currentView === 'grid') return GRID_PAGE_SIZE
    return LIST_PAGE_SIZE
}

const selectedFolderKey = computed(() => selectedFolderId.value ?? ROOT_FOLDER_KEY)
const selectedRowKey = computed(() => selectedRows.value[0]?.id)
const folderTreeWithRoot = computed<FolderTreeNode[]>(() => [
    {
        id: ROOT_FOLDER_KEY,
        parent_id: null,
        name: t('system.file.allFiles'),
        isRoot: true,
        children: folderTree.value as FolderTreeNode[],
        created_at: '',
        updated_at: '',
    },
])
const uploadButtonTextKey = computed(() => (pickerMode.value === 'single-image' ? 'filePicker.uploadImage' : 'filePicker.upload'))
const dropUploadTitleKey = computed(() => (pickerMode.value === 'single-image' ? 'filePicker.dropUploadImageTitle' : 'filePicker.dropUploadTitle'))
const dropUploadTipKey = computed(() => {
    if (pickerMode.value === 'single-image') return 'filePicker.dropUploadImageTip'
    if (pickerMode.value === 'single-file') return 'filePicker.dropUploadSingleFileTip'
    return 'filePicker.dropUploadTip'
})

const normalizeValue = (value: typeof props.modelValue): FilePickerValue[] => {
    if (!value) return []
    const currentItems = selectedItems.value
    if (typeof value === 'string') {
        if (/^https?:\/\//.test(value) || value.startsWith('/')) {
            const existing = currentItems.find((item) => item.url === value)
            return existing ? [{ ...existing }] : [{ url: value }]
        }
        const existing = currentItems.find((item) => item.uuid === value)
        return existing ? [{ ...existing }] : [{ uuid: value }]
    }
    return (Array.isArray(value) ? value : [value]).map((item) => ({ ...item }))
}

const matchesPickerValue = (file: SystemFile, item: FilePickerValue) => {
    if (item.id != null && String(file.id) === String(item.id)) return true
    if (item.uuid && file.uuid === item.uuid) return true
    if (item.url && file.url === item.url) return true
    return false
}

const selectRows = (rows: SystemFile[]) => {
    if (props.multiple) {
        rows.forEach((row) => tableRef.value?.toggleRowSelection(row, true))
    } else {
        selectedRows.value = rows.slice(0, 1)
    }
}

const syncSelectedRowsWithCurrentPage = (afterUpload = false) => {
    // 翻页、筛选只保留本次上传且仍勾选的文件。上传后的原页刷新还需恢复已有勾选。
    const pending = selectedRows.value.filter((row) => uploadedIds.has(String(row.id)))
    const items = afterUpload ? selectedRows.value : selectedItems.value
    const matched = fileList.value.filter((file) => items.some((item) => matchesPickerValue(file, item)))
    tableRef.value?.clearSelection()
    selectRows([...pending, ...matched])
}

const removePendingRow = (row: SystemFile) => {
    if (props.multiple) tableRef.value?.toggleRowSelection(row, false)
    else selectedRows.value = []
}

watch(
    () => props.modelValue,
    (value) => {
        selectedItems.value = normalizeValue(value)
        if (showDialog.value) syncSelectedRowsWithCurrentPage()
    },
    { immediate: true }
)

const toPickerValue = (file: SystemFile): FilePickerValue => ({
    id: file.id,
    uuid: file.uuid,
    url: file.url,
    thumbnail_url: file.thumbnail_url,
    is_public: file.is_public,
    mime_type: file.mime_type,
    size: file.size,
    origin_name: file.display_name || file.origin_name,
})

const isImage = (file: SystemFile | FilePickerValue) => {
    const value = file as SystemFile
    return acceptsImage() || value.file_type === FileKind.image || String(value.mime_type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(String(file.url || file.thumbnail_url || file.uuid || ''))
}

const getFileExt = (file: SystemFile) =>
    String(file.ext || file.origin_name?.split('.').pop() || 'FILE')
        .replace(/^\./, '')
        .slice(0, 4)
        .toUpperCase()

const formatFileSize = (size?: number) => {
    const bytes = Number(size || 0)
    if (!bytes) return '0 B'
    const units = ['B', 'KB', 'MB', 'GB']
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
    return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`
}

const openDialog = () => {
    showDialog.value = true
}

const handleDialogOpen = async () => {
    const isCurrent = captureDialogSession()
    clearTasks()
    uploadedIds.clear()
    selectedItems.value = normalizeValue(props.modelValue)
    tableRef.value?.clearSelection()
    selectedRows.value = []
    pagination.per_page = getPageSize()
    // 初始列表与目录独立加载，避免慢目录返回后再次刷新用户刚选中的结果。
    fileList.value = []
    void loadList()

    folderLoading.value = true
    try {
        const folders = await fetchSystemFileFolderTree()
        if (!isCurrent()) return
        folderTree.value = folders
    } catch (error) {
        if (!isCurrent()) return
        Logger.error('加载文件目录失败:', error)
        folderTree.value = []
    } finally {
        if (isCurrent()) folderLoading.value = false
    }
}

let listRequest = 0
const loadList = async (afterUpload = false) => {
    const request = ++listRequest
    loading.value = true
    try {
        const result = await fetchSystemFileList({
            page: pagination.page,
            per_page: pagination.per_page,
            origin_name: query.origin_name,
            folder_id: selectedFolderId.value,
            file_type: acceptsImage() ? FileKind.image : undefined,
            ...(props.articleAttachable && { article_attachable: 1 }),
        })
        if (request !== listRequest) return
        fileList.value = result.list
        pagination.total = result.total
        syncSelectedRowsWithCurrentPage(afterUpload)
    } catch (error) {
        if (request !== listRequest) return
        Logger.error('加载文件选择列表失败:', error)
        fileList.value = []
        pagination.total = 0
        syncSelectedRowsWithCurrentPage()
    } finally {
        if (request === listRequest) {
            loading.value = false
        }
    }
}

const reloadList = () => {
    pagination.page = 1
    void loadList()
}

const handleFolderSelect = (folder: FolderTreeNode) => {
    selectedFolderId.value = folder.id === ROOT_FOLDER_KEY || folder.id === undefined ? null : folder.id
    reloadList()
}

const handlePageChange = (page: number) => {
    pagination.page = page
    void loadList()
}

const handleSelectionChange = (selection: SystemFile[]) => {
    if (props.multiple) {
        selectedRows.value = selection
    }
}

const isFileSelected = (row: SystemFile) => selectedRows.value.some((item) => matchesPickerValue(row, item))

const handleRowClick = (row: SystemFile) => {
    if (!props.multiple) {
        selectedRows.value = [row]
    } else {
        tableRef.value?.toggleRowSelection(row)
    }
}

const handleRowDblClick = (row: SystemFile) => {
    if (props.multiple) return
    selectedRows.value = [row]
    confirmSelection()
}

const handleGridItemClick = (row: SystemFile) => {
    selectedRows.value = [row]
}

const handleGridItemDblClick = (row: SystemFile) => {
    selectedRows.value = [row]
    confirmSelection()
}

const getTableRowClassName = ({ row }: { row: SystemFile }) => {
    if (props.multiple) return ''
    return isFileSelected(row) ? 'file-picker-row-selected' : ''
}

const emitSelection = (items: FilePickerValue[]) => {
    selectedItems.value = items
    const value = props.multiple ? items : items[0] || null
    emit('update:modelValue', props.multiple ? items : items[0]?.uuid || items[0]?.url || null)
    emit('change', value)
}

const confirmSelection = () => {
    if (!canConfirm.value) return
    showDialog.value = false
    emitSelection(selectedRows.value.map(toPickerValue))
}

const clearSelection = () => {
    emitSelection([])
}

const setViewMode = (mode: FilePickerViewMode) => {
    if (viewMode.value === mode) return
    viewMode.value = mode
}

const canStartUpload = () => {
    if (!showDialog.value || !canUpload.value) return false
    if (!uploadPending.value) return true
    ElMessage.warning(t('system.file.uploadInProgress'))
    return false
}

const triggerUpload = () => {
    if (canStartUpload()) uploadInputRef.value?.click()
}

const getUploadTaskStatusLabel = (status: UploadTaskStatus) => {
    const statusMap: Record<UploadTaskStatus, string> = {
        hashing: t('system.file.uploadTaskStatuses.hashing'),
        pending: t('system.file.uploadTaskStatuses.pending'),
        uploading: t('system.file.uploadTaskStatuses.uploading'),
        reuse: t('system.file.uploadTaskStatuses.reuse'),
        success: t('system.file.uploadTaskStatuses.success'),
        error: t('system.file.uploadTaskStatuses.error'),
    }
    return statusMap[status]
}

const getUploadTaskTagType = (status: UploadTaskStatus) => {
    const typeMap: Record<UploadTaskStatus, 'info' | 'warning' | 'success' | 'danger'> = {
        hashing: 'info',
        pending: 'info',
        uploading: 'warning',
        reuse: 'success',
        success: 'success',
        error: 'danger',
    }
    return typeMap[status]
}

const getUploadProgressStatus = (status: UploadTaskStatus) => {
    if (status === 'reuse' || status === 'success') return 'success'
    if (status === 'error') return 'exception'
    return undefined
}

const validateUploadFile = (file: File) => {
    if (props.accept) {
        const acceptList = props.accept.split(',').map((item) => item.trim())
        const ext = '.' + file.name.split('.').pop()?.toLowerCase()
        const mimeType = file.type.toLowerCase()

        const isMatch = acceptList.some((acceptItem) => {
            if (acceptItem.startsWith('.')) {
                return acceptItem.toLowerCase() === ext
            }
            if (acceptItem.includes('/*')) {
                const prefix = acceptItem.replace('/*', '')
                return mimeType.startsWith(prefix)
            }
            return mimeType === acceptItem.toLowerCase()
        })

        if (!isMatch) {
            ElMessage.error(t('filePicker.acceptInvalid'))
            return false
        }
    }
    if (props.maxSize > 0 && file.size > props.maxSize) {
        ElMessage.error(t('filePicker.maxSizeInvalid'))
        return false
    }
    return true
}

const uploadFilesInQueue = async (files: File[]) => {
    if (!files.length || !canStartUpload()) return
    const validFiles = files.filter(validateUploadFile)
    if (validFiles.length === 0) return

    const finalFiles =
        pickerMode.value === 'multi-file'
            ? validFiles
            : (() => {
                  if (validFiles.length > 1) {
                      const messageKey = pickerMode.value === 'single-image' ? 'filePicker.singleImageOnlyNotice' : 'filePicker.singleFileOnlyNotice'
                      ElMessage.warning(t(messageKey))
                  }
                  return validFiles.slice(0, 1)
              })()

    const currentTasks = finalFiles.map((file) => createUploadTask(file))
    uploadTasks.value = currentTasks
    const batch = uploadTasks.value
    const uploaded: SystemFile[] = []
    // 启动新队列会取消上一批，直到整批登记结束前都要阻止重复上传和提前确认。
    uploadPending.value = true
    try {
        await runUploadQueue(batch, {
            folderId: selectedFolderId.value,
            driver: props.driver,
            onResult: (result) => {
                if (result) uploaded.push(result as SystemFile)
            },
        })
    } finally {
        if (uploadTasks.value === batch) uploadPending.value = false
    }
    if (uploadTasks.value !== batch || !showDialog.value) return
    if (uploaded.length > 0) {
        // 上传只改变本次弹窗的待选项，确认后才通知正文或附件列表。
        uploaded.forEach((row) => uploadedIds.add(String(row.id)))
        selectRows(uploaded)
        ElMessage.success(t('common.result.uploadSuccess'))
        await loadList(true)
    }
    if (uploadTasks.value.every((task) => task.status === 'success' || task.status === 'reuse')) {
        uploadTimer = window.setTimeout(() => {
            if (uploadTasks.value === batch) {
                clearTasks()
            }
        }, 1200)
    }
}

const handleUploadInputChange = async (event: Event) => {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files || [])
    input.value = ''
    await uploadFilesInQueue(files)
}

const handleUploadDragEnter = () => {
    isDraggingUpload.value = true
}

const handleUploadDragOver = () => {
    isDraggingUpload.value = true
}

const handleUploadDragLeave = (event: DragEvent) => {
    const current = event.currentTarget as HTMLElement
    const related = event.relatedTarget as Node | null
    if (!related || !current.contains(related)) isDraggingUpload.value = false
}

const handleUploadDrop = async (event: DragEvent) => {
    isDraggingUpload.value = false
    await uploadFilesInQueue(Array.from(event.dataTransfer?.files || []))
}

watch(
    pickerMode,
    (mode) => {
        if (mode !== 'single-image') {
            viewMode.value = 'list'
        }
        pagination.per_page = getPageSize(mode, viewMode.value)
    },
    { immediate: true }
)

watch(viewMode, () => {
    const nextPageSize = getPageSize()
    if (pagination.per_page === nextPageSize) return
    pagination.per_page = nextPageSize
    pagination.page = 1
    if (showDialog.value) {
        void loadList()
    }
})

watch(showDialog, (val) => {
    if (!val) {
        listRequest++
        loading.value = false
        uploadPending.value = false
        clearTasks()
    }
})

onUnmounted(() => {
    listRequest++
    clearTasks()
    if (uploadTimer) {
        window.clearTimeout(uploadTimer)
    }
})
</script>

<style scoped lang="scss">
.file-picker {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
}

.file-picker-trigger {
    width: 96px;
    height: 96px;
    padding: 0;
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
    overflow: hidden;
    background: var(--el-fill-color-lighter);
    cursor: pointer;
}

.file-picker-trigger:hover {
    border-color: var(--el-color-primary);
}

.file-picker-avatar {
    width: 100%;
    height: 100%;
}

.file-picker-empty {
    width: 100%;
    height: 100%;
    font-size: 26px;
    color: var(--el-text-color-placeholder);
}

.file-picker-clear {
    margin-left: 0;
}

.file-picker-dialog {
    display: grid;
    grid-template-columns: 180px minmax(0, 1fr);
    gap: 12px;
}

.file-picker-folders {
    min-height: 320px;
    padding: 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    overflow: auto;
}

.file-picker-panel-title {
    margin-bottom: 10px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.file-picker-files {
    min-width: 0;
}

.file-picker-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;

    :deep(.el-input) {
        width: 200px;
    }
}

.file-picker-view-toggle {
    margin-left: auto;
}

.file-picker-dropzone {
    margin-bottom: 10px;
    padding: 6px 12px;
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
    background: var(--el-fill-color-lighter);
    cursor: pointer;
    text-align: center;
    transition:
        border-color 0.2s ease,
        background-color 0.2s ease;
}

.file-picker-dropzone:hover,
.file-picker-dropzone.is-dragging {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}

.file-picker-drop-title {
    font-size: 13px;
    font-weight: 600;
    line-height: 18px;
    color: var(--el-text-color-primary);
}

.file-picker-drop-tip {
    margin-top: 1px;
    font-size: 11px;
    line-height: 14px;
    color: var(--el-text-color-secondary);
}

.file-picker-upload-queue {
    display: grid;
    gap: 8px;
    margin-bottom: 12px;
}

.file-picker-upload-task {
    padding: 8px 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    background: var(--el-fill-color-light);
}

.file-picker-upload-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
}

.file-picker-upload-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--el-text-color-primary);
}

.file-picker-upload-error {
    margin-top: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--el-color-danger);
}

.file-picker-grid {
    min-height: 340px;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
    align-content: start;
}

.file-picker-grid-card {
    position: relative;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    background: var(--el-bg-color);
    padding: 8px;
    text-align: left;
    cursor: pointer;
    transition:
        border-color 0.2s ease,
        box-shadow 0.2s ease,
        transform 0.2s ease;
}

.file-picker-grid-card:hover {
    border-color: var(--el-color-primary-light-5);
    box-shadow: 0 8px 18px rgb(64 158 255 / 12%);
    transform: translateY(-1px);
}

.file-picker-grid-card.is-selected {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 1px rgb(64 158 255 / 18%);
}

.file-picker-grid-media {
    position: relative;
    aspect-ratio: 1 / 1;
    border-radius: 8px;
    overflow: hidden;
    background: var(--el-fill-color-light);
}

.file-picker-grid-thumb {
    width: 100%;
    height: 100%;
}

.file-picker-grid-file {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--el-text-color-secondary);
    font-size: 18px;
    font-weight: 600;
}

.file-picker-grid-selected {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--el-color-primary);
    color: var(--el-color-white);
    box-shadow: 0 4px 10px rgb(64 158 255 / 28%);
}

.file-picker-grid-name {
    margin-top: 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.file-picker-grid-meta {
    margin-top: 2px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.file-picker-empty-state {
    grid-column: 1 / -1;
    align-self: center;
}

.file-picker-file {
    display: block;
    padding: 10px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    word-break: break-all;
}

.file-picker-name {
    display: flex;
    align-items: center;
    gap: 8px;
}

.file-picker-list-thumb,
.file-picker-list-file {
    width: 36px;
    height: 36px;
    flex: none;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
    overflow: hidden;
    background: var(--el-fill-color-light);
}

.file-picker-list-file {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    color: var(--el-color-primary);
}

.file-picker-pending {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
}

.file-picker-pagination {
    justify-content: flex-end;
    margin-top: 12px;
}

:deep(.file-picker-row-selected td) {
    background: var(--el-color-primary-light-9);
}

.file-picker-input {
    display: none;
}

@media (max-width: 1280px) {
    .file-picker-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}
</style>
