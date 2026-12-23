<template>
    <header class="file-header">
        <div class="header-left">
            <div class="breadcrumb-nav" v-if="selectedCategory === 'all'">
                <el-breadcrumb separator="/">
                    <el-breadcrumb-item>
                        <button type="button" class="breadcrumb-button" @click="emit('breadcrumb-click', null)">
                            <el-icon><HomeFilled /></el-icon>
                            {{ t('system.file.rootFolder') }}
                        </button>
                    </el-breadcrumb-item>
                    <el-breadcrumb-item v-for="item in folderPath" :key="item.id">
                        <button type="button" class="breadcrumb-button" :title="item.name" @click="emit('breadcrumb-click', item.id)">{{ item.name }}</button>
                    </el-breadcrumb-item>
                </el-breadcrumb>
            </div>
            <div class="category-title" v-else>
                <span class="title-text">{{ categoryTitle }}</span>
            </div>
        </div>
        <div class="header-right">
            <div class="file-search">
                <el-button-group class="view-toggle">
                    <el-button :type="viewMode === 'grid' ? 'primary' : ''" :aria-label="t('filePicker.gridView')" :aria-pressed="viewMode === 'grid'" @click="emit('update:viewMode', 'grid')">
                        <el-icon><Menu /></el-icon>
                    </el-button>
                    <el-button :type="viewMode === 'list' ? 'primary' : ''" :aria-label="t('filePicker.listView')" :aria-pressed="viewMode === 'list'" @click="emit('update:viewMode', 'list')">
                        <el-icon><List /></el-icon>
                    </el-button>
                </el-button-group>
                <el-input
                    :model-value="searchName || ''"
                    class="search-input"
                    :placeholder="t('system.file.searchFile')"
                    :aria-label="t('system.file.searchFile')"
                    :prefix-icon="Search"
                    clearable
                    @update:model-value="(val: string) => emit('update:searchName', val)"
                    @input="emit('search')"
                />
            </div>
            <div class="file-actions">
                <xl-action-button v-if="canDetail" :text="t('system.file.exportList')" :tooltip-content="t('system.file.exportLimitHint')" :loading="exporting" @click="emit('export')" />
                <xl-action-button v-if="canUploadDirectory" :text="t('system.file.selectUploadFolder')" @click="emit('upload-directory')" />
                <xl-action-button v-if="canUpload" type="primary" :text="t('system.file.selectUploadFiles')" @click="emit('upload-files')" />
            </div>
        </div>
    </header>

    <div v-if="selectedCount > 0 && (canUpdate || canDelete)" class="batch-action-bar">
        <div class="batch-left">
            <el-checkbox v-if="viewMode === 'grid'" :aria-label="t('system.file.selectAll')" :model-value="isAllSelected" :indeterminate="isIndeterminate" @change="emit('toggle-select-all', $event === true)" />
            <span class="batch-selection-text">{{ t('system.file.batchSelected', { count: selectedCount }) }}</span>
        </div>
        <div class="batch-actions">
            <xl-action-button v-if="canUpdate" :text="t('system.file.batchMove')" @click="emit('batch-move')" />
            <xl-action-button v-if="canDelete" type="danger" :loading="batchDeleting" :text="t('system.file.batchDelete')" @click="emit('batch-delete')" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { HomeFilled, Menu, List, Search } from '@element-plus/icons-vue'
import { computed } from 'vue'
import { useFilePermissions } from '../composables/useFilePermissions'
import { useI18n } from 'vue-i18n'
import xlActionButton from '@/components/actionButton/index.vue'

const { t } = useI18n()
const { canDetail, canUpload, canUploadDirectory, canDelete, canUpdate } = useFilePermissions()

interface Props {
    selectedCategory: string
    folderPath: { id: number | string; name: string }[]
    viewMode: 'grid' | 'list'
    searchName: string | null | undefined
    exporting: boolean
    selectedCount?: number
    batchDeleting?: boolean
    filesLength?: number
    isAllSelected?: boolean
    isIndeterminate?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    selectedCount: 0,
    batchDeleting: false,
    filesLength: 0,
    isAllSelected: false,
    isIndeterminate: false,
})

const emit = defineEmits<{
    (e: 'breadcrumb-click', folderId: number | string | null): void
    (e: 'update:viewMode', mode: 'grid' | 'list'): void
    (e: 'update:searchName', val: string | null | undefined): void
    (e: 'search'): void
    (e: 'export'): void
    (e: 'upload-files'): void
    (e: 'upload-directory'): void
    (e: 'batch-move'): void
    (e: 'batch-delete'): void
    (e: 'toggle-select-all', val: boolean): void
}>()

const categoryTitle = computed(() => {
    if (props.selectedCategory === 'all') return ''
    return t(`system.file.categoryLabels.${props.selectedCategory}`)
})
</script>

<style scoped lang="scss">
.file-header {
    box-sizing: border-box;
    min-height: 64px;
    padding: var(--xl-space-3) var(--xl-space-5);
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--xl-space-4);
    border-bottom: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-bg-color);
}

.header-left {
    flex: 1;
    min-width: 0;
}

.header-right,
.file-search,
.file-actions,
.batch-actions {
    display: flex;
    align-items: center;
    gap: var(--xl-space-3);
}

.header-right,
.file-actions,
.batch-actions {
    flex-wrap: wrap;
}

.file-search {
    min-width: 0;
}

.view-toggle {
    flex-shrink: 0;
}

.search-input {
    width: 240px;
    min-width: 0;
}

.breadcrumb-nav {
    max-height: 80px;
    overflow: auto;

    :deep(.el-breadcrumb) {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        row-gap: var(--xl-space-1);
    }

    :deep(.el-breadcrumb__item) {
        display: flex;
        align-items: center;
        min-width: 0;
    }

    :deep(.el-breadcrumb__inner) {
        min-width: 0;
    }
}

.breadcrumb-button {
    display: block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 24px;
    font-size: 14px;
    padding: 0;
    background: none;
    border: none;
    color: var(--el-text-color-regular);
    cursor: pointer;

    &:hover,
    &:focus-visible {
        color: var(--el-color-primary);
        outline-offset: -2px;
    }
}

.category-title {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.batch-action-bar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: var(--xl-space-2);
    align-items: center;
    justify-content: space-between;
    padding: var(--xl-space-3) var(--xl-space-5);
    background: var(--el-color-primary-light-9);
    border-bottom: 1px solid var(--el-color-primary-light-7);

    .batch-left {
        display: flex;
        align-items: center;
        gap: var(--xl-space-3);

        .el-checkbox {
            margin-right: 0;
        }
    }

    .batch-selection-text {
        font-size: 14px;
        color: var(--el-color-primary);
        font-weight: 600;
    }
}

@container (max-width: 840px) {
    .file-header,
    .batch-action-bar {
        padding: var(--xl-space-3);
    }

    .file-header {
        flex-direction: column;
        align-items: stretch;
        gap: var(--xl-space-2);
    }

    .header-left {
        flex: none;
    }

    .file-search {
        flex: 1 1 260px;
    }

    .search-input {
        flex: 1;
    }

    .header-right,
    .file-actions,
    .batch-actions {
        gap: var(--xl-space-2);
    }

    .file-actions:empty {
        display: none;
    }
}

@container (max-width: 640px) {
    .file-actions {
        flex: 1 1 100%;

        :deep(.xl-action-button-wrapper) {
            flex: 1 0 auto;
        }

        :deep(.xl-action-button-tooltip-trigger),
        :deep(.el-button) {
            width: 100%;
        }
    }

    .file-actions,
    .batch-actions {
        :deep(.el-button) {
            padding-inline: var(--xl-space-2);
        }
    }
}
</style>
