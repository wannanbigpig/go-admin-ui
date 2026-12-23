<template>
    <FileExplorerLayout>
        <template #sidebar>
            <FileSidebar
                :folder-tree="folderTree"
                :is-operation-pending="isFileOperationPending"
                :selected-folder-id="selectedFolderId"
                :selected-category="selectedCategory"
                :dragging-items="draggingItems"
                :drop-target-folder-id="dragOverFolderId"
                @select-category="selectCategory"
                @select-folder="handleFolderSelect"
                @folder-command="({ command, folder }) => handleFolderAction(command, folder)"
                @drag-start="handleResourceDragStart"
                @drag-end="handleResourceDragEnd"
                @folder-drag-enter="handleDropTargetEnter"
                @folder-drag-leave="handleDropTargetLeave"
                @folder-drop="handleTreeFolderDrop"
                @open-folder-dialog="openCreateFolderDialog"
                @open-trash-dialog="openTrashDialog"
            >
                <template v-if="canShowHiddenFolders" #folder-options>
                    <el-switch
                        :model-value="showHiddenFolders"
                        @update:model-value="showHiddenFolders = $event === true"
                        size="small"
                        :active-text="t('system.file.showHiddenFolders')"
                        :aria-label="t('system.file.showHiddenFolders')"
                    />
                </template>
            </FileSidebar>
        </template>

        <template #content>
            <FileToolbar
                v-model:view-mode="viewMode"
                v-model:search-name="queryWhere.origin_name"
                :selected-category="selectedCategory"
                :folder-path="folderPath"
                :exporting="exporting"
                :selected-count="selectedFiles.length"
                :batch-deleting="batchDeleting || selectedFiles.some(isFileOperationPending)"
                :files-length="fileList.length"
                :is-all-selected="isAllSelected"
                :is-indeterminate="isIndeterminate"
                @breadcrumb-click="handleBreadcrumbClick"
                @search="scheduleSearch"
                @export="handleExportList"
                @upload-files="openUploadPicker"
                @upload-directory="openUploadDirectoryPicker"
                @batch-move="openBatchMoveDialog"
                @batch-delete="handleBatchDelete"
                @toggle-select-all="handleToggleSelectAll"
            />

            <div
                class="file-content-wrapper"
                v-loading="loading"
                @dragenter.prevent="handleUploadDragEnter"
                @dragover.prevent="handleUploadDragOver"
                @dragleave.prevent="handleUploadDragLeave"
                @drop.prevent="handleUploadDrop"
            >
                <div v-if="canUpload && isDraggingUpload" class="upload-drag-overlay">
                    <div class="drag-message">
                        <el-icon class="drag-icon"><UploadFilled /></el-icon>
                        <span>{{ t('system.file.releaseToUpload') }}</span>
                    </div>
                </div>

                <FileUploadQueue
                    :tasks="uploadTasks"
                    :can-retry="canRetryUpload"
                    :uploading="uploading"
                    :finished-count="uploadFinishedCount"
                    :upload-finished="uploadFinished"
                    :expanded="uploadQueueExpanded"
                    @toggle-expand="toggleUploadQueueExpanded"
                    @retry="retryUploadTask"
                />

                <el-scrollbar v-if="viewMode === 'grid'" :distance="30" @end-reached="handleScrollEnd" style="height: 100%">
                    <FileGrid
                        :can-detail="canDetail"
                        :can-update="canUpdate"
                        :can-delete="canDelete"
                        :is-operation-pending="isFileOperationPending"
                        :files="displayFiles"
                        :folders="displayFolders"
                        :selected-category="selectedCategory"
                        :selected-files="selectedFiles"
                        @selection-change="handleSelectionChange"
                        @folder-click="handleFolderSelect"
                        @file-click="openDetailDrawer"
                        @folder-command="({ command, folder }) => handleFolderAction(command, folder)"
                        @drag-start="handleResourceDragStart"
                        @drag-end="handleResourceDragEnd"
                        @folder-drop="({ folder, items }) => handleGridFolderDrop(folder, items)"
                        @rename-file="openRenameDialog"
                        @delete-file="handleDelete"
                        @move-file="openSingleMoveDialog"
                    />
                </el-scrollbar>

                <div v-else class="file-list-view">
                    <xl-pro-table
                        :loading="loading"
                        :skeleton="false"
                        :data="listTableRows"
                        :columns="columns"
                        :pagination="pagination"
                        row-key="list_key"
                        :selectable="canSelectFiles"
                        @selection-change="handleListSelectionChange"
                    >
                        <template #td="{ item, val, row }">
                            <div v-if="item.prop === 'origin_name'" class="file-name-cell" :class="{ clickable: canDetail || isFolderListRow(row) }" @click="handleListNameClick(row)">
                                <div v-if="isFolderListRow(row)" class="file-thumbnail-placeholder folder-thumbnail">
                                    <el-icon color="var(--el-color-primary)"><FolderOpened /></el-icon>
                                </div>
                                <AuthenticatedFileImage
                                    v-else-if="isImageFile(row) && getFileThumbnailUrl(row)"
                                    :file="row"
                                    class="file-thumbnail"
                                    preview
                                    @click.stop
                                />
                                <div v-else class="file-thumbnail-placeholder">
                                    <el-icon color="var(--el-text-color-placeholder)"><Document /></el-icon>
                                    <span class="file-ext" v-if="row.ext">{{ String(row.ext).substring(0, 4).toUpperCase() }}</span>
                                </div>
                                <button
                                    type="button"
                                    :disabled="!canDetail && !isFolderListRow(row)"
                                    class="file-name-text"
                                    :class="{ 'is-dragging': isDraggedOperationItem(row), 'is-drop-target': isFolderListRow(row) && isDropTargetFolderId(row.id) }"
                                    :draggable="canUpdate"
                                    @dragstart="handleListItemDragStart($event, row)"
                                    @dragend="handleResourceDragEnd"
                                    @dragenter="isFolderListRow(row) ? handleListFolderDragEnter($event, row) : undefined"
                                    @dragover="isFolderListRow(row) ? handleListFolderDragOver($event, row) : undefined"
                                    @dragleave="isFolderListRow(row) ? handleListFolderDragLeave($event, row) : undefined"
                                    @drop="isFolderListRow(row) ? handleListFolderDrop($event, row) : undefined"
                                >
                                    {{ val || '-' }}
                                </button>
                            </div>
                            <span v-else-if="isFolderListRow(row) && item.prop === 'uploader_name'">{{ getFolderUploaderName(row) }}</span>
                            <el-tag v-else-if="isFolderListRow(row) && item.prop === 'is_public' && hasCellValue(row.is_public)" :type="item.tag?.[row.is_public as string | number]?.type || 'info'">
                                {{ item.tag?.[row.is_public as string | number]?.text || row.is_public }}
                            </el-tag>
                            <el-tag v-else-if="isFolderListRow(row) && item.prop === 'storage_driver' && hasCellValue(row.storage_driver)" :type="getStorageDriverTagType(row.storage_driver)">
                                {{ getStorageDriverLabel(row.storage_driver) }}
                            </el-tag>
                            <el-tag v-else-if="isFolderListRow(row) && item.prop === 'storage_status' && hasCellValue(row.storage_status)" :type="getStorageStatusTagType(row.storage_status)">
                                {{ getStorageStatusLabel(row.storage_status) }}
                            </el-tag>
                            <span v-else-if="isFolderListRow(row) && hasCellValue(val)">{{ val }}</span>
                            <span v-else-if="isFolderListRow(row)">-</span>
                            <el-tag v-else-if="item.prop === 'storage_driver'" :type="getStorageDriverTagType(row.storage_driver)">
                                {{ getStorageDriverLabel(row.storage_driver) }}
                            </el-tag>
                            <el-tag v-else-if="item.prop === 'storage_status'" :type="getStorageStatusTagType(row.storage_status)">
                                {{ getStorageStatusLabel(row.storage_status) }}
                            </el-tag>
                            <el-button v-else-if="canDetail && item.prop === 'reference_count'" type="primary" link :disabled="Number(row.reference_count || 0) <= 0" @click="openReferencesDialog(row)">
                                {{ row.reference_count || 0 }}
                            </el-button>
                            <el-tag v-else-if="item.tag" :type="item.tag[val as string | number]?.type || 'info'">
                                {{ item.tag[val as string | number]?.text || val }}
                            </el-tag>
                            <span v-else>{{ val }}</span>
                        </template>
                        <template #operation>
                            <!-- @vue-generic {FileListRow} -->
                            <xl-action-column :width="150" :buttons="actionButtons" />
                        </template>
                    </xl-pro-table>
                </div>
            </div>
        </template>

        <template #extras>
            <input ref="uploadInputRef" type="file" multiple class="file-upload-input" @change="handleFileInputChange" />
            <input ref="uploadDirectoryInputRef" type="file" multiple webkitdirectory directory class="file-upload-input" @change="handleDirectoryInputChange" />

            <el-dialog v-model="showFolderDialog" :title="folderDialogTitle" width="420px" append-to-body>
                <el-form ref="folderFormRef" @submit.prevent :disabled="folderSubmitting || !canUpdate" :model="folderForm" :rules="folderRules" label-width="auto">
                    <el-form-item :label="t('system.file.folderName')" prop="name">
                        <el-input v-model.trim="folderForm.name" :placeholder="t('system.file.folderNamePlaceholder')" @keyup.enter="handleSubmitFolderDialog" />
                    </el-form-item>
                    <el-form-item :label="t('system.file.parentFolder')">
                        <el-tree-select v-model="folderForm.parent_id" :data="folderSelectOptions" node-key="id" :props="{ label: 'name', children: 'children' }" check-strictly clearable />
                    </el-form-item>
                </el-form>
                <template #footer>
                    <el-button @click="showFolderDialog = false">{{ t('common.actions.cancel') }}</el-button>
                    <el-button type="primary" :disabled="!canUpdate" :loading="folderSubmitting" @click="handleSubmitFolderDialog">{{ t('common.actions.confirm') }}</el-button>
                </template>
            </el-dialog>

            <el-dialog v-model="showMoveDialog" :title="moveDialogTitle" width="420px" append-to-body>
                <el-form ref="moveFormRef" @submit.prevent :disabled="moveSubmitting || !canUpdate" :model="moveFormData" :rules="moveRules" label-width="auto">
                    <el-form-item :label="t('system.file.targetFolder')" prop="target_folder_id">
                        <el-tree-select v-model="moveTargetFolderId" :data="folderSelectOptions" node-key="id" :props="{ label: 'name', children: 'children' }" check-strictly clearable />
                    </el-form-item>
                </el-form>
                <template #footer>
                    <el-button @click="showMoveDialog = false">{{ t('common.actions.cancel') }}</el-button>
                    <el-button type="primary" :disabled="!canUpdate" :loading="moveSubmitting" @click="handleSubmitMoveDialog">{{ t('common.actions.confirm') }}</el-button>
                </template>
            </el-dialog>

            <el-dialog v-model="showRenameDialog" :title="renameDialogTitle" width="420px" append-to-body>
                <el-form label-width="90px" :disabled="renameSubmitting || !canUpdate" @submit.prevent>
                    <el-form-item :label="t('system.file.fileName')">
                        <el-input v-model.trim="renameForm.name" :placeholder="t('system.file.fileNamePlaceholder')" @keyup.enter="submitRenameDialog" />
                    </el-form-item>
                </el-form>
                <template #footer>
                    <el-button @click="showRenameDialog = false">{{ t('common.actions.cancel') }}</el-button>
                    <el-button type="primary" :disabled="!canUpdate" :loading="renameSubmitting" @click="submitRenameDialog">{{ t('common.actions.confirm') }}</el-button>
                </template>
            </el-dialog>

            <FileDetailDrawer v-model="showDetailDrawer" :file="currentDetail" :references="detailReferences" :loading="detailLoading" />

            <!-- 引用文件删除确认弹窗 -->
            <ConfirmDeleteByNameDialog
                v-model="showDeleteConfirmDialog"
                :title="t('common.actions.delete')"
                :warning-message="deleteConfirmWarning"
                :confirm-name="deleteConfirmName"
                :references="deleteConfirmReferences"
                :loading="deleteConfirmLoading"
                @confirm="confirmForceDelete"
            />

            <el-dialog v-model="showReferencesDialog" :title="referencesDialogTitle" width="780px" append-to-body>
                <el-table v-loading="referencesLoading" :data="activeReferences" border size="small" empty-text="-" class="reference-dialog-table">
                    <el-table-column prop="owner_type" :label="t('system.file.referenceOwnerType')" width="120" show-overflow-tooltip />
                    <el-table-column prop="owner_id" :label="t('system.file.referenceOwnerId')" width="90" show-overflow-tooltip />
                    <!-- @vue-generic {import('@/types/system').SystemFileReference} -->
                    <el-table-column prop="source_name" :label="t('system.file.referenceSource')" min-width="130" show-overflow-tooltip>
                        <template #default="{ row }">
                            {{ row.source_name || row.owner_type || '-' }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {import('@/types/system').SystemFileReference} -->
                    <el-table-column prop="owner_field" :label="t('system.file.referenceField')" min-width="170" show-overflow-tooltip>
                        <template #default="{ row }">
                            {{ formatReferenceField(row) }}
                        </template>
                    </el-table-column>
                </el-table>
            </el-dialog>

            <el-drawer
                v-model="showTrashDialog"
                :title="t('system.file.trash')"
                size="min(100vw, clamp(760px, 72vw, 1200px))"
                append-to-body
                @open="loadTrashList"
                class="trash-drawer"
            >
                <div class="trash-drawer-content">
                    <div v-if="canManageTrash" class="trash-batch-actions" style="margin-bottom: 12px; display: flex; gap: 10px">
                        <el-button v-if="canRestore" type="primary" :disabled="trashBatchDisabled" :loading="batchTrashOperating" @click="handleBatchRestore">
                            {{ t('system.file.batchRestore') }}
                        </el-button>
                        <el-button v-if="canDestroy" type="danger" :disabled="trashBatchDisabled" :loading="batchTrashOperating" @click="handleBatchDestroy">
                            {{ t('system.file.batchDestroy') }}
                        </el-button>
                    </div>
                    <el-alert v-if="trashDestroyFailures.length" :title="t('system.file.batchDestroyFailureDetails')" type="error" :closable="false" show-icon style="margin-bottom: 12px">
                        <p v-for="failure in trashDestroyFailures" :key="failure.id">#{{ failure.id }}: {{ failure.message }}</p>
                    </el-alert>
                    <xl-pro-table :loading="trashLoading" :data="trashList" :columns="trashColumns" :pagination="trashPagination" :selectable="canManageTrash" height="calc(100vh - 200px)" @selection-change="handleTrashSelectionChange">
                        <template #td="{ item, val, row }">
                            <div v-if="item.prop === 'origin_name'" class="file-name-cell">
                                <AuthenticatedFileImage
                                    v-if="isImageFile(row) && getFileThumbnailUrl(row)"
                                    :file="row"
                                    class="file-thumbnail"
                                    preview
                                />
                                <div v-else class="file-thumbnail-placeholder">
                                    <el-icon color="var(--el-text-color-placeholder)"><Document /></el-icon>
                                    <span class="file-ext" v-if="row.ext">{{ String(row.ext).substring(0, 4).toUpperCase() }}</span>
                                </div>
                                <span class="file-name-text">{{ val || '-' }}</span>
                            </div>
                            <el-tag v-else-if="item.prop === 'storage_status'" :type="getStorageStatusTagType(row.storage_status)">
                                {{ getStorageStatusLabel(row.storage_status) }}
                            </el-tag>
                            <el-tag v-else-if="item.prop === 'storage_driver'" :type="getStorageDriverTagType(row.storage_driver)">
                                {{ getStorageDriverLabel(row.storage_driver) }}
                            </el-tag>
                            <span v-else>{{ val }}</span>
                        </template>
                        <template v-if="canManageTrash" #operation>
                            <!-- @vue-generic {SystemFile} -->
                            <xl-action-column :width="130" :buttons="trashActionButtons" />
                        </template>
                    </xl-pro-table>
                </div>
            </el-drawer>
        </template>
    </FileExplorerLayout>
</template>

<script setup lang="ts">
import { FileKind, FileState } from '@/constants/businessEnums'
import { computed, onMounted, onScopeDispose, reactive, ref, watch } from 'vue'
import { Document, FolderOpened, UploadFilled } from '@element-plus/icons-vue'
import { ElMessage, type FormInstance, type TagProps } from 'element-plus'
import xlProTable from '@/components/proTable/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import type { ActionButtonConfig, TableScope } from '@/components/actionButtons/index.vue'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/utils/auth'
import { useListPage } from '@/composables/useListPage'
import { createSystemFileQuery } from '@/modules/system/model'
import { fetchSystemFileList } from '@/modules/system/service'
import { buildFileQueryParams } from '../composables/fileQuery'
import { formatFileSize, getImageUrl } from '@/utils/helper'
import type { ProTableColumns } from '@/components/proTable/types'
import type { SystemFile, SystemFileFolder } from '@/types/system'

import { RESOURCE_DRAG_MIME, isResourceDragEvent } from '../composables/fileDragDrop'
import { useFileFolder, ROOT_FOLDER_KEY } from '../composables/useFileFolder'
import { getOperationItemKey, useFileOperations, type FileOperationItem } from '../composables/useFileOperations'
import { useFilePermissions } from '../composables/useFilePermissions'
import { useFileExport } from '../composables/useFileExport'
import { useFileUploadFlow } from '../composables/useFileUploadFlow'

import FileSidebar from '../components/FileSidebar.vue'
import FileToolbar from '../components/FileToolbar.vue'
import FileGrid from '../components/FileGrid.vue'
import FileDetailDrawer from '../components/FileDetailDrawer.vue'
import FileUploadQueue from '../components/FileUploadQueue.vue'
import FileExplorerLayout from '../components/FileExplorerLayout.vue'
import AuthenticatedFileImage from '../components/AuthenticatedFileImage.vue'
import ConfirmDeleteByNameDialog from '../components/ConfirmDeleteByNameDialog.vue'

const { t } = useI18n()

const queryFormRef = ref()
const queryWhere = reactive(createSystemFileQuery())
queryWhere.per_page = 40
const { canDetail, canUpdate, canUpload, canDelete, canRestore, canDestroy } = useFilePermissions()
const canManageTrash = computed(() => canRestore.value || canDestroy.value)
const canSelectFiles = computed(() => canUpdate.value || canDelete.value)
const canShowHiddenFolders = computed(() => hasPermission('file:showHidden', true))
const showHiddenFolders = computed({
    get: () => canShowHiddenFolders.value && queryWhere.include_hidden === 1,
    set: (show: boolean) => {
        queryWhere.include_hidden = show && canShowHiddenFolders.value ? 1 : undefined
    },
})
const dateRange = ref<[string, string] | []>([])
const viewMode = ref<'grid' | 'list'>('grid')

type FileListRow =
    | (SystemFile & {
          item_type: 'file'
          list_key: string
      })
    | (SystemFileFolder & {
          item_type: 'folder'
          list_key: string
          origin_name: string
          file_type?: undefined
          mime_type?: string
          is_public?: number
          storage_driver?: string
          storage_status?: number
          reference_count?: number
          uploader_name?: string
          uploader_username?: string
          creator_name?: string
          creator_username?: string
          created_by?: number | string
          uuid?: string
      })

type FolderRowSource = Omit<Partial<SystemFileFolder>, 'item_type'> & {
    id?: number | string
    item_type?: string
    file_type?: number
    origin_name?: string
    display_name?: string
}

const syncFolderSelection = () => {
    selectedFiles.value = []
    queryWhere.folder_id = selectedFolderId.value
    pagination.page = 1
}

const {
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
} = useFileFolder({
    includeHidden: () => showHiddenFolders.value,
    onSelectFolder: () => {
        syncFolderSelection()
        refreshScope()
    },
})

const {
    loading,
    items: fileList,
    pagination,
    getList: rawGetList,
    clearList,
    handleSearch: rawHandleSearch,
} = useListPage<SystemFile, typeof queryWhere>({
    query: queryWhere,
    queryFormRef,
    transformParams: (query) => buildFileQueryParams(query, selectedCategory.value, selectedFolderId.value, dateRange.value),
    fetcher: fetchSystemFileList,
    onSuccess: (result, params) => {
        if (viewMode.value === 'grid') {
            allFilesList.value = params.page === 1 || !params.page ? result.list : [...allFilesList.value, ...result.list]
        }
    },
    onError: () => {
        allFilesList.value = []
    },
})

let searchTimer: ReturnType<typeof setTimeout> | undefined
const cancelSearch = () => clearTimeout(searchTimer)
onScopeDispose(cancelSearch)

const getList = () => {
    cancelSearch()
    return viewMode.value === 'grid' ? rawHandleSearch() : rawGetList()
}

const clearScope = () => {
    resetSelectionScope()
    handleResourceDragEnd()
    allFilesList.value = []
    clearList()
}

const refreshScope = () => {
    clearScope()
    return getList()
}

const scheduleSearch = () => {
    cancelSearch()
    clearScope()
    searchTimer = setTimeout(getList, 300)
}

const selectedCategory = ref('all')
// 文件名搜索递归返回匹配资源，不能混入当前目录的整棵子目录。
const displayFolders = computed(() => selectedCategory.value === 'all' && !queryWhere.origin_name ? currentLevelFolders.value : [])
const selectCategory = (category: string) => {
    selectedCategory.value = category
    selectedFolderId.value = null
    queryWhere.folder_id = null
    queryWhere.file_type = category === 'all' ? null : category === 'document' ? [FileKind.pdf, FileKind.word, FileKind.excel, FileKind.ppt, FileKind.text] : FileKind[category as keyof typeof FileKind]
    void refreshScope()
}

const { exporting, handleExportList } = useFileExport({
    queryWhere,
    selectedCategory,
    selectedFolderId,
    dateRange,
})

const {
    uploadInputRef,
    uploadDirectoryInputRef,
    isDraggingUpload,
    uploadQueueExpanded,
    uploadTasks,
    uploading,
    uploadFinishedCount,
    uploadFinished,
    toggleUploadQueueExpanded,
    openUploadPicker,
    openUploadDirectoryPicker,
    canRetryUpload,
    retryUploadTask,
    handleFileInputChange,
    handleDirectoryInputChange,
    handleUploadDragEnter,
    handleUploadDragOver,
    handleUploadDragLeave,
    handleUploadDrop,
} = useFileUploadFlow({
    selectedFolderId,
    folderTree,
    getList,
    loadFolderTree,
})

const {
    selectedFiles,
    resetSelectionScope,
    batchDeleting,
    showMoveDialog,
    moveSubmitting,
    moveTargetFolderId,
    moveDialogTitle,
    showRenameDialog,
    renameSubmitting,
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
    handleSelectionChange,
    selectedTrashFiles,
    trashDestroyFailures,
    batchTrashOperating,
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
    showDeleteConfirmDialog,
    deleteConfirmLoading,
    deleteConfirmName,
    deleteConfirmWarning,
    deleteConfirmReferences,
    confirmForceDelete,
} = useFileOperations({
    selectedFolderId,
    getList,
    loadFolderTree,
    onFolderDeleted: (id) => {
        if (clearDeletedFolder(id)) syncFolderSelection()
    },
})

// ==================== 表单校验 ====================
const folderFormRef = ref<FormInstance>()
const moveFormRef = ref<FormInstance>()

const folderRules = {
    name: [{ required: true, min: 1, message: t('system.file.folderNameRequired'), trigger: 'blur' }],
}

const normalizeMoveTargetFolderId = (value?: number | string | null) => (value === '' || value === ROOT_FOLDER_KEY || value === undefined || value === 0 || value === '0' ? null : value)
const moveFormData = computed(() => ({ target_folder_id: normalizeMoveTargetFolderId(moveTargetFolderId.value) }))
const moveRules = {}

const handleSubmitFolderDialog = async () => {
    const valid = await folderFormRef.value?.validate().catch(() => false)
    if (!valid) return
    if (canUpdate.value) await submitFolderDialog()
}

const handleSubmitMoveDialog = async () => {
    moveTargetFolderId.value = normalizeMoveTargetFolderId(moveTargetFolderId.value)
    const valid = await moveFormRef.value?.validate().catch(() => false)
    if (!valid) return
    await submitMoveDialog()
}

const handleBreadcrumbClick = (folderId: number | string | null) => {
    selectedFolderId.value = folderId === ROOT_FOLDER_KEY ? null : folderId
    queryWhere.folder_id = selectedFolderId.value
    void refreshScope()
}

const toFolderOperationItem = (folder: SystemFileFolder): FileOperationItem => ({
    ...folder,
    item_type: 'folder',
    origin_name: folder.name,
})

const draggingItems = ref<FileOperationItem[]>([])
const dragOverFolderId = ref<number | string | null>(null)

const isSameOperationItem = (left: FileOperationItem, right: FileOperationItem) => {
    const leftType = left.item_type === 'folder' ? 'folder' : 'file'
    const rightType = right.item_type === 'folder' ? 'folder' : 'file'
    return leftType === rightType && String(left.id) === String(right.id)
}

const getDragItemsForItem = (item: FileOperationItem) => {
    return selectedFiles.value.some((selected) => isSameOperationItem(selected, item)) ? [...selectedFiles.value] : [item]
}

const isDraggedOperationItem = (item: FileOperationItem) => {
    return draggingItems.value.some((dragItem) => isSameOperationItem(dragItem, item))
}

const isDescendantFolder = (sourceFolderId: number | string, targetFolderId: number | string, folders: SystemFileFolder[]) => {
    const containsTarget = (nodes?: SystemFileFolder[]): boolean => {
        if (!Array.isArray(nodes)) return false
        return nodes.some((node) => String(node.id) === String(targetFolderId) || containsTarget(node.children))
    }

    const walk = (nodes: SystemFileFolder[]): boolean => {
        for (const node of nodes) {
            if (String(node.id) === String(sourceFolderId)) {
                return containsTarget(node.children)
            }
            if (Array.isArray(node.children) && walk(node.children)) {
                return true
            }
        }
        return false
    }

    return walk(folders)
}

const canDropItemsToFolder = (folderId: number | string) => {
    if (!canUpdate.value || draggingItems.value.length === 0) return false
    return !draggingItems.value.some((item) => {
        if (item.item_type !== 'folder') return false
        return String(item.id) === String(folderId) || isDescendantFolder(item.id, folderId, folderTree.value)
    })
}

const isDropTargetFolderId = (folderId?: number | string | null) => dragOverFolderId.value !== null && folderId !== undefined && folderId !== null && String(dragOverFolderId.value) === String(folderId)

const handleResourceDragStart = (items: FileOperationItem[]) => {
    if (!canUpdate.value) return
    draggingItems.value = [...items]
}

const handleResourceDragEnd = () => {
    draggingItems.value = []
    dragOverFolderId.value = null
}

const handleListItemDragStart = (event: DragEvent, item: FileOperationItem) => {
    if (!canUpdate.value) return event.preventDefault()
    const items = getDragItemsForItem(item)
    draggingItems.value = items
    dragOverFolderId.value = null
    event.dataTransfer?.setData(RESOURCE_DRAG_MIME, JSON.stringify(items.map((dragItem) => ({ id: dragItem.id, item_type: dragItem.item_type === 'folder' ? 'folder' : 'file' }))))
    event.dataTransfer?.setData('text/plain', item.item_type === 'folder' ? item.name : item.origin_name || item.name || '')
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
    }
}

const handleDropTargetEnter = (folder: SystemFileFolder) => {
    dragOverFolderId.value = canDropItemsToFolder(folder.id) ? folder.id : null
}

const handleDropTargetLeave = (folder: SystemFileFolder) => {
    if (String(dragOverFolderId.value) === String(folder.id)) {
        dragOverFolderId.value = null
    }
}

const moveDraggedItemsToFolder = async (folder: SystemFileFolder) => {
    if (!canUpdate.value || moveSubmitting.value || draggingItems.value.length === 0) return
    if (!canDropItemsToFolder(folder.id)) {
        ElMessage.warning(t('system.file.dragMoveSelfInvalid'))
        return
    }
    await moveItemsToFolder(draggingItems.value, folder.id)
    handleResourceDragEnd()
}

const handleGridFolderDrop = async (folder: SystemFileFolder, items: FileOperationItem[]) => {
    if (!canUpdate.value) return
    draggingItems.value = [...items]
    await moveDraggedItemsToFolder(folder)
}

const handleTreeFolderDrop = async (folder: SystemFileFolder) => {
    await moveDraggedItemsToFolder(folder)
}

const handleListFolderDragEnter = (event: DragEvent, folder: Extract<FileListRow, { item_type: 'folder' }>) => {
    if (!isResourceDragEvent(event)) return
    handleDropTargetEnter(folder)
}

const handleListFolderDragOver = (event: DragEvent, folder: Extract<FileListRow, { item_type: 'folder' }>) => {
    if (!isResourceDragEvent(event)) return
    if (!canDropItemsToFolder(folder.id)) {
        dragOverFolderId.value = null
        return
    }
    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }
    dragOverFolderId.value = folder.id
}

const handleListFolderDragLeave = (event: DragEvent, folder: Extract<FileListRow, { item_type: 'folder' }>) => {
    if (!isResourceDragEvent(event)) return
    const current = event.currentTarget as HTMLElement | null
    const related = event.relatedTarget as Node | null
    if (current && related && current.contains(related)) return
    handleDropTargetLeave(folder)
}

const handleListFolderDrop = async (event: DragEvent, folder: Extract<FileListRow, { item_type: 'folder' }>) => {
    if (!isResourceDragEvent(event)) return
    event.preventDefault()
    event.stopPropagation()
    await moveDraggedItemsToFolder(folder)
}

const isFolderLikeRow = (row?: { item_type?: string } | null) => row?.item_type === 'folder'
const hasCellValue = (value: unknown) => value !== undefined && value !== null && value !== ''

const getFolderUploaderName = (row: Extract<FileListRow, { item_type: 'folder' }>) => {
    return row.uploader_name || row.creator_name || row.uploader_username || row.creator_username || (hasCellValue(row.created_by) ? String(row.created_by) : '-')
}

const toListFolderRow = (folder: FolderRowSource): Extract<FileListRow, { item_type: 'folder' }> => {
    const folderWithoutChildren = { ...folder }
    delete folderWithoutChildren.children
    const name = String(folder.name || folder.origin_name || folder.display_name || '')
    const uploaderName = folder.uploader_name || folder.creator_name || ''
    const uploaderUsername = folder.uploader_username || folder.creator_username || ''
    return {
        ...folderWithoutChildren,
        item_type: 'folder',
        list_key: `folder-${folder.id}`,
        origin_name: name,
        name,
        reference_count: 0,
        uploader_name: uploaderName,
        uploader_username: uploaderUsername,
    } as Extract<FileListRow, { item_type: 'folder' }>
}

const handleFolderAction = (command: string, folder: SystemFileFolder | null) => {
    if (!folder || !(command === 'delete' ? canDelete.value : canUpdate.value)) return
    const folderItem = toFolderOperationItem(folder)

    if (command === 'rename') {
        openRenameDialog(folderItem)
        return
    }

    if (command === 'move') {
        openSingleMoveDialog(folderItem)
        return
    }

    if (command === 'delete') {
        void handleDelete(folderItem)
        return
    }

    if (command === 'create') {
        openCreateFolderDialog(folder)
    }
}

const isFolderListRow = (row?: FileListRow | FileOperationItem): row is Extract<FileListRow, { item_type: 'folder' }> => isFolderLikeRow(row)

const listTableRows = computed<FileListRow[]>(() => {
    const rows = fileList.value.map((file) => {
        if (isFolderLikeRow(file)) {
            return toListFolderRow(file)
        }
        return {
            ...file,
            item_type: 'file' as const,
            list_key: `file-${file.id}`,
        }
    })

    if (selectedCategory.value !== 'all') return rows

    const folderRows = displayFolders.value.map(toListFolderRow)

    const uniqueRows = new Map<string, FileListRow>()
    for (const row of [...folderRows, ...rows]) {
        uniqueRows.set(row.list_key, row)
    }
    return [...uniqueRows.values()]
})

const handleListSelectionChange = (selection: FileListRow[]) => {
    handleSelectionChange(selection)
}

const handleListNameClick = (row: FileListRow) => {
    if (isFolderListRow(row)) {
        handleFolderSelect(row)
        return
    }
    openDetailDrawer(row)
}

// ==================== 全选/反选计算与逻辑 ====================
const gridSelectableItems = computed<FileOperationItem[]>(() => {
    const fileRows = displayFiles.value.map((file) => ({
        ...file,
        item_type: 'file' as const,
    }))

    if (selectedCategory.value !== 'all') return fileRows

    return [...displayFolders.value.map(toFolderOperationItem), ...fileRows]
})

const selectedCurrentGridCount = computed(() => {
    const selectedKeys = new Set(selectedFiles.value.map(getOperationItemKey))
    return gridSelectableItems.value.filter((item) => selectedKeys.has(getOperationItemKey(item))).length
})

const isAllSelected = computed(() => {
    return gridSelectableItems.value.length > 0 && selectedCurrentGridCount.value === gridSelectableItems.value.length
})

const isIndeterminate = computed(() => {
    return selectedCurrentGridCount.value > 0 && selectedCurrentGridCount.value < gridSelectableItems.value.length
})

const handleToggleSelectAll = (val: boolean) => {
    if (val) {
        selectedFiles.value = [...gridSelectableItems.value]
    } else {
        selectedFiles.value = []
    }
}

// ==================== 滚动加载与网格展示逻辑 ====================
const allFilesList = ref<SystemFile[]>([])

const displayFiles = computed(() => {
    return viewMode.value === 'grid' ? allFilesList.value : fileList.value
})

// 网格追加加载时保留勾选，搜索或刷新后移除不再展示的资源。
watch([allFilesList, displayFolders], () => {
    if (viewMode.value !== 'grid' || !selectedFiles.value.length) return
    const visibleKeys = new Set(gridSelectableItems.value.map(getOperationItemKey))
    const retained = selectedFiles.value.filter((item) => visibleKeys.has(getOperationItemKey(item)))
    if (retained.length !== selectedFiles.value.length) selectedFiles.value = retained
})

const noMore = computed(() => {
    return fileList.value.length === 0 || allFilesList.value.length >= pagination.total
})

const scrollDisabled = computed(() => {
    return viewMode.value !== 'grid' || loading.value || noMore.value
})

const loadMore = async () => {
    if (viewMode.value !== 'grid' || loading.value || noMore.value) return
    const nextPage = (queryWhere.page || 1) + 1
    queryWhere.page = nextPage
    pagination.page = nextPage
    await rawGetList()
}

const handleScrollEnd = (direction: 'top' | 'bottom' | 'left' | 'right') => {
    if (direction === 'bottom' && !scrollDisabled.value) {
        void loadMore()
    }
}

watch(showHiddenFolders, async (show, _previous, onCleanup) => {
    let current = true
    onCleanup(() => {
        current = false
    })
    if (!show) {
        queryWhere.include_hidden = undefined
        folderTree.value = []
    }
    void refreshScope()
    await loadFolderTree()
    if (current && !show && selectedFolderId.value !== null && folderPath.value.length === 0) {
        handleBreadcrumbClick(null)
    }
})

// 监听视图模式切换，重置参数并重新加载
watch(viewMode, (newMode) => {
    queryWhere.page = 1
    pagination.page = 1
    queryWhere.per_page = newMode === 'grid' ? 40 : 10
    pagination.pageSize = newMode === 'grid' ? 40 : 10

    void refreshScope()
})

const fileTypeOptions = computed(() => [
    { label: t('system.file.fileTypes.image'), value: FileKind.image },
    { label: t('system.file.fileTypes.pdf'), value: FileKind.pdf },
    { label: t('system.file.fileTypes.word'), value: FileKind.word },
    { label: t('system.file.fileTypes.excel'), value: FileKind.excel },
    { label: t('system.file.fileTypes.ppt'), value: FileKind.ppt },
    { label: t('system.file.fileTypes.archive'), value: FileKind.archive },
    { label: t('system.file.fileTypes.text'), value: FileKind.text },
    { label: t('system.file.fileTypes.audio'), value: FileKind.audio },
    { label: t('system.file.fileTypes.video'), value: FileKind.video },
    { label: t('system.file.fileTypes.other'), value: FileKind.other },
])

const storageDriverOptions = computed(() => [
    { label: t('system.file.storageDrivers.local'), value: 'local' },
    { label: t('system.file.storageDrivers.aliyunOss'), value: 'aliyun_oss' },
])

const storageStatusOptions = computed(() => [
    { label: t('system.file.storageStatuses.stored'), value: FileState.stored },
    { label: t('system.file.storageStatuses.deleteFailed'), value: FileState.delete_failed },
])

const storageStatusLabelOptions = computed(() => [
    ...storageStatusOptions.value,
    { label: t('system.file.storageStatuses.uploading'), value: FileState.uploading },
    { label: t('system.file.storageStatuses.missing'), value: FileState.missing },
])

const getFileTypeLabel = (value?: number) => fileTypeOptions.value.find((item) => item.value === value)?.label || value || '-'

const getListSizeLabel = (row: FileListRow) => {
    if (!isFolderListRow(row)) return formatFileSize(row.size)
    return row.total_size == null ? '-' : formatFileSize(row.total_size)
}

const isImageFile = (row?: FileListRow | SystemFile) => {
    if (!row) return false
    if ('item_type' in row && row.item_type === 'folder') return false
    return row.file_type === FileKind.image || String(row.mime_type || '').startsWith('image/')
}

const getFileThumbnailUrl = (row?: FileListRow | SystemFile) => {
    if (!row) return ''
    if ('item_type' in row && row.item_type === 'folder') return ''
    return row.thumbnail_url || row.url || (row.uuid ? getImageUrl(row.uuid) : '')
}

const getStorageDriverLabel = (value?: string) => storageDriverOptions.value.find((item) => item.value === value)?.label || value || '-'

const getStorageDriverTagType = (value?: string) => {
    const typeMap: Record<string, TagProps['type']> = { local: 'info', aliyun_oss: 'success' }
    return typeMap[value || ''] || 'info'
}

const getStorageStatusLabel = (value?: number) => storageStatusLabelOptions.value.find((item) => item.value === value)?.label || value || '-'

const getStorageStatusTagType = (value?: number) => {
    const typeMap: Record<string, TagProps['type']> = {
        [FileState.stored]: 'success',
        [FileState.uploading]: 'warning',
        [FileState.delete_failed]: 'danger',
        [FileState.missing]: 'danger',
    }
    return typeMap[value || ''] || 'info'
}

const actionButtons = (scope: TableScope<FileListRow> | FileListRow): ActionButtonConfig<FileListRow>[] => {
    const row = 'row' in scope ? scope.row : scope
    const isFolder = isFolderListRow(row)
    return [
        {
            permission: 'file:list',
            text: t('common.actions.detail'),
            showIcon: false,
            click: (targetRow: FileListRow) => openDetailDrawer(targetRow),
        },
        {
            key: 'rename',
            permission: 'file:update',
            text: isFolder ? t('system.file.renameFolder') : t('system.file.renameFile'),
            showIcon: false,
            click: (targetRow: FileListRow) => openRenameDialog(targetRow),
        },
        {
            key: 'move',
            permission: 'file:update',
            text: isFolder ? t('system.file.moveFolder') : t('system.file.moveFile'),
            showIcon: false,
            click: openSingleMoveDialog,
        },
        {
            permission: 'file:delete',
            text: t('common.actions.delete'),
            type: 'danger',
            showIcon: false,
            disabled: isFileOperationPending,
            click: (targetRow: FileListRow) => {
                handleDelete(targetRow)
            },
        },
    ]
}

const trashBatchDisabled = computed(() => selectedTrashFiles.value.length === 0 || selectedTrashFiles.value.some(isFileOperationPending))
const trashActionButtons = computed<ActionButtonConfig<SystemFile>[]>(() => [
    {
        key: 'restore',
        permission: 'file:restore',
        text: t('system.file.restore'),
        type: 'primary',
        showIcon: false,
        disabled: isFileOperationPending,
        click: (row: SystemFile) => handleRestore(row),
    },
    {
        key: 'destroy',
        permission: 'file:destroy',
        text: t('system.file.destroy'),
        type: 'danger',
        showIcon: false,
        disabled: isFileOperationPending,
        click: (row: SystemFile) => handleDestroy(row),
    },
])

const columns = computed(
    () =>
        [
            { prop: 'origin_name', label: t('system.file.originName'), h_label: t('system.file.originName'), minWidth: 260, overflow: true, type: 'custom' },
            {
                prop: 'file_type',
                label: t('system.file.fileType'),
                h_label: t('system.file.fileType'),
                width: 100,
                align: 'center',
                formatter: (row) => (isFolderListRow(row) ? t('system.file.folderType') : getFileTypeLabel(row.file_type)),
            },
            { prop: 'size', label: t('system.file.size'), h_label: t('system.file.size'), width: 100, align: 'right', formatter: getListSizeLabel },
            { prop: 'mime_type', label: t('system.file.mimeType'), h_label: t('system.file.mimeType'), minWidth: 140, overflow: true },
            {
                prop: 'is_public',
                label: t('system.file.publicStatus'),
                h_label: t('system.file.publicStatus'),
                h_tip: t('system.file.publicStatusTip'),
                width: 120,
                align: 'center',
                type: 'tag',
                tag: {
                    1: { type: 'success', text: t('common.yes') },
                    0: { type: 'info', text: t('common.no') },
                },
            },
            { prop: 'storage_driver', label: t('system.file.storageDriver'), h_label: t('system.file.storageDriver'), width: 130, align: 'center', type: 'custom' },
            { prop: 'storage_status', label: t('system.file.storageStatus'), h_label: t('system.file.storageStatus'), width: 130, align: 'center', type: 'custom' },
            { prop: 'reference_count', label: t('system.file.referenceCount'), h_label: t('system.file.referenceCount'), width: 110, align: 'center', type: 'custom' },
            { prop: 'uploader_name', label: t('system.file.uploaderName'), h_label: t('system.file.uploaderName'), width: 120, align: 'center', formatter: (row) => row.uploader_name || row.uploader_username || '-' },
            { prop: 'uuid', label: t('system.file.uuid'), h_label: t('system.file.uuid'), minWidth: 260, overflow: true },
            { prop: 'created_at', label: t('common.labels.createdAt'), h_label: t('common.labels.createdAt'), width: 180, align: 'center' },
        ] satisfies ProTableColumns<FileListRow>
)

const trashColumns = computed(
    () =>
        [
            { prop: 'origin_name', label: t('system.file.originName'), h_label: t('system.file.originName'), minWidth: 260, overflow: true, type: 'custom' },
            { prop: 'file_type', label: t('system.file.fileType'), h_label: t('system.file.fileType'), width: 100, align: 'center', formatter: (row) => getFileTypeLabel(row.file_type) },
            { prop: 'storage_driver', label: t('system.file.storageDriver'), h_label: t('system.file.storageDriver'), width: 130, align: 'center', type: 'custom' },
            { prop: 'storage_status', label: t('system.file.storageStatus'), h_label: t('system.file.storageStatus'), width: 130, align: 'center', type: 'custom' },
            { prop: 'reference_count', label: t('system.file.referenceCount'), h_label: t('system.file.referenceCount'), width: 110, align: 'center' },
            { prop: 'deleted_at', label: t('system.file.deletedAt'), h_label: t('system.file.deletedAt'), width: 180, align: 'center' },
            { prop: 'deleted_by', label: t('system.file.deletedBy'), h_label: t('system.file.deletedBy'), width: 120, align: 'center' },
            { prop: 'deleted_reason', label: t('system.file.deletedReason'), h_label: t('system.file.deletedReason'), minWidth: 180, overflow: true },
        ] satisfies ProTableColumns<SystemFile>
)

onMounted(() => {
    loadFolderTree()
    getList()
})
</script>

<style scoped lang="scss">
.file-content-wrapper {
    flex: 1 0 220px;
    box-sizing: border-box;
    overflow: hidden;
    padding: var(--xl-space-5);
    position: relative;
    min-width: 0;
    min-height: 0;
}

.file-list-view {
    height: 100%;
    overflow: auto;
}

@container (max-width: 720px) {
    .file-content-wrapper {
        padding: var(--xl-space-3);
    }

    .file-list-view :deep(.xl-pro-table__table-only) {
        padding: 0;
        border: none;
        box-shadow: none;
    }
}

.file-name-cell {
    display: flex;
    align-items: center;
    gap: var(--xl-space-3);
    &.clickable {
        cursor: pointer;
    }

    &.clickable:hover .file-name-text {
        color: var(--el-color-primary);
    }
}

.file-thumbnail,
.file-thumbnail-placeholder {
    width: 32px;
    height: 32px;
    border-radius: var(--xl-radius-sm);
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--el-fill-color-light);
    position: relative;
}

.file-ext {
    position: absolute;
    bottom: -2px;
    font-size: 8px;
    font-weight: 700;
    color: var(--el-text-color-placeholder);
    background: var(--el-fill-color-light);
    padding: 0 2px;
    border-radius: 2px;
}

button.file-name-text {
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: inherit;
    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: -2px;
    }
}

.file-name-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.2s;
    &[draggable="true"] {
        cursor: grab;
    }

    &.is-dragging {
        opacity: 0.5;
    }

    &.is-drop-target {
        color: var(--el-color-primary);
        font-weight: 600;
        text-decoration: underline;
        text-underline-offset: 3px;
    }
}

.upload-drag-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(var(--el-color-primary-rgb), 0.1);
    border: 2px dashed var(--el-color-primary);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;

    .drag-message {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--xl-space-3);
        color: var(--el-color-primary);
        font-weight: 600;

        .drag-icon {
            font-size: 48px;
        }
    }
}

.file-upload-input {
    display: none;
}

.reference-dialog-table {
    margin-top: 10px;
}

:deep(.trash-drawer) {
    .el-drawer__body {
        padding: 16px 20px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }
}
</style>
