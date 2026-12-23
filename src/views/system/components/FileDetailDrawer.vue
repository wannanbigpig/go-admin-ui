<template>
    <el-drawer v-model="visible" class="xl-detail-drawer" :title="t('system.file.detailTitle')" direction="rtl" size="var(--xl-drawer-md)" destroy-on-close @close="emit('update:modelValue', false)">
        <div v-loading="loading" :element-loading-text="t('system.file.loadingText')" class="detail-container">
            <template v-if="file">
                <DetailHero :title="file.origin_name || '-'" :subtitle="isFolderDetail(file) ? t('system.file.folders') : `${String(file.ext || file.mime_type || '-').toUpperCase()} · ${formatFileSize(file.size)}`">
                    <template #icon>
                        <AuthenticatedFileImage v-if="isImageFile(file) && file.url" :file="file" class="detail-thumbnail" preview />
                        <el-icon v-else-if="isFolderDetail(file)"><FolderOpened /></el-icon>
                        <el-icon v-else><Document /></el-icon>
                    </template>
                    <template #status>
                        <template v-if="!isFolderDetail(file)">
                            <el-tag size="small" :type="Number(file.is_public) === 1 ? 'success' : 'info'" effect="plain">{{
                                Number(file.is_public) === 1 ? t('system.file.publicLabel') : t('system.file.privateLabel')
                            }}</el-tag>
                            <el-tag size="small" :type="getStorageStatusTagType(file.storage_status)">{{ getStorageStatusLabel(file.storage_status) }}</el-tag>
                        </template>
                    </template>
                </DetailHero>
                <el-link
                    v-if="!isFolderDetail(file) && file.url"
                    :href="Number(file.is_public) === 1 && isSafeUrl(file.url) ? file.url : undefined"
                    v-bind="originalLinkAttrs"
                    type="primary"
                    class="detail-link"
                    :disabled="loading"
                    @click.prevent="!loading && handleOpenFileUrl(file.url)"
                >
                    {{ t('system.file.openOriginal') }}<el-icon class="original-link-icon"><TopRight /></el-icon>
                </el-link>
                <DetailMetrics
                    v-if="isFolderDetail(file)"
                    :items="[
                        { label: t('system.file.fileCount'), value: file.file_count ?? 0 },
                        { label: t('system.file.childFolderCount'), value: file.child_folder_count ?? 0 },
                        { label: t('system.file.size'), value: formatFileSize(file.size) },
                    ]"
                />
                <DetailGrid variant="plain" :columns="1" :title="t('common.labels.basicInfo')" class="drawer-section">
                    <DetailItem v-if="!isFolderDetail(file)" :label="t('system.file.mimeType')">{{ file.mime_type || '-' }}</DetailItem>
                    <DetailItem :label="t('system.file.logicalPath')">{{ file.logical_path || '-' }}</DetailItem>
                    <DetailItem :label="t('system.file.folderId')">{{ file.folder_id ?? '-' }}</DetailItem>
                    <DetailItem v-if="!isFolderDetail(file)" :label="t('system.file.storageDriver')">{{ getStorageDriverLabel(file.storage_driver) }}</DetailItem>
                    <DetailItem v-if="!isFolderDetail(file)" :label="t('system.file.uploadSource')">{{ uploadSourceLabel }}</DetailItem>
                    <DetailItem v-if="!isFolderDetail(file)" :label="t('system.file.uploaderName')">{{ file.uploader_name || file.uploader_username || '-' }}</DetailItem>
                    <DetailItem v-if="!isFolderDetail(file)" :label="t('system.file.uploadStatus')">{{ uploadStatusLabel }}</DetailItem>
                    <DetailItem :label="t('common.labels.createdAt')">{{ file.created_at || '-' }}</DetailItem>
                    <DetailItem :label="t('common.labels.updatedAt')">{{ file.updated_at || '-' }}</DetailItem>
                    <DetailItem v-if="file.deleted_at" :label="t('system.file.deletedAt')">{{ file.deleted_at }}</DetailItem>
                </DetailGrid>
                <section class="drawer-section">
                    <h3 class="drawer-section-title">
                        {{ t('system.file.references') }} <span class="reference-count">{{ references.length }}</span>
                    </h3>
                    <ul v-if="references.length" class="reference-list">
                        <li v-for="reference in references" :key="reference.id">
                            <div class="reference-heading">
                                <el-icon><Link /></el-icon><strong>{{ reference.source_name || '-' }}</strong>
                            </div>
                            <p>
                                {{ reference.owner_type || '-' }} · {{ reference.owner_field || '-' }}<span v-if="reference.field_name"> ({{ reference.field_name }})</span>
                            </p>
                            <p>{{ reference.created_at || '-' }}</p>
                        </li>
                    </ul>
                    <el-empty v-else :description="t('common.noData')" :image-size="64" />
                </section>
                <el-collapse v-if="!isFolderDetail(file)" class="drawer-disclosures">
                    <el-collapse-item name="technical" :title="t('system.file.technicalInfo')">
                        <DetailGrid variant="plain" :columns="1">
                            <DetailItem :label="t('system.file.uuid')"><CodeValue :value="file.uuid" :label="t('system.file.uuid')" /></DetailItem>
                            <DetailItem :label="t('system.file.hash')"><CodeValue :value="file.hash" :label="t('system.file.hash')" collapsible /></DetailItem>
                            <DetailItem :label="t('system.file.url')"><CodeValue :value="file.url" :label="t('system.file.url')" /></DetailItem>
                            <DetailItem :label="t('system.file.storageDriver')">
                                <el-tag size="small" :type="getStorageDriverTagType(file.storage_driver)" effect="plain">{{ getStorageDriverLabel(file.storage_driver) }}</el-tag>
                            </DetailItem>
                            <DetailItem :label="t('system.file.storageStatus')">{{ file.storage_status_name || file.storage_status || '-' }}</DetailItem>
                            <DetailItem v-if="isLocalStorageFile(file)" :label="t('system.file.actualPath')"><CodeValue :value="buildActualLocalPath(file)" :label="t('system.file.actualPath')" /></DetailItem>
                            <template v-else>
                                <DetailItem :label="t('system.file.bucket')">{{ file.bucket || '-' }}</DetailItem>
                                <DetailItem :label="t('system.file.objectKey')"><CodeValue :value="file.object_key" :label="t('system.file.objectKey')" /></DetailItem>
                            </template>
                        </DetailGrid>
                    </el-collapse-item>
                </el-collapse>
            </template>
        </div>
        <template #footer>
            <div class="drawer-footer-actions">
                <el-button @click="visible = false">{{ t('common.actions.close') }}</el-button>
                <template v-if="file && !isFolderDetail(file)">
                    <el-button :icon="Download" :loading="downloading" :disabled="loading || !file.uuid" @click="handleDownloadFile">{{ t('system.task.download') }}</el-button>
                    <el-button type="primary" :disabled="loading || !isSafeUrl(file.url)" @click="handleOpenFileUrl(file.url)">{{ t('system.file.preview') }}</el-button>
                </template>
            </div>
        </template>
    </el-drawer>
</template>

<script setup lang="ts">
import { FileKind, FileSource, FileState, FileUploadState, enumKey } from '@/constants/businessEnums'
import DetailHero from '@/components/detailDrawer/DetailHero.vue'
import DetailMetrics from '@/components/detailDrawer/DetailMetrics.vue'
import CodeValue from '@/components/detailDrawer/CodeValue.vue'
import DetailGrid from '@/components/detailGrid/index.vue'
import DetailItem from '@/components/detailGrid/DetailItem.vue'
import { Document, FolderOpened, Link, TopRight, Download } from '@element-plus/icons-vue'
import { computed, ref, watch, type AnchorHTMLAttributes } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type TagProps } from 'element-plus'
import { downloadFileBlob, fetchSystemFileBlob } from '@/modules/system/service'
import { formatFileSize } from '@/utils/helper'
import type { SystemFile, SystemFileReference } from '@/types/system'
import AuthenticatedFileImage from './AuthenticatedFileImage.vue'

const { t } = useI18n()

interface Props {
    modelValue: boolean
    file: SystemFile | null
    references: SystemFileReference[]
    loading: boolean
}

const props = defineProps<Props>()
const originalLinkAttrs = { target: '_blank', rel: 'noopener noreferrer' } satisfies Pick<AnchorHTMLAttributes, 'target' | 'rel'>
const emit = defineEmits<{
    (e: 'update:modelValue', value: boolean): void
}>()

const visible = ref(props.modelValue)
watch(
    () => props.modelValue,
    (val) => {
        visible.value = val
    }
)
watch(visible, (val) => {
    emit('update:modelValue', val)
})

const uploadSourceLabel = computed(() => {
    const key = enumKey(FileSource, props.file?.upload_source)
    return key ? t(`system.file.uploadSources.${key}`) : props.file?.upload_source_name || props.file?.upload_source || '-'
})

const uploadStatusLabel = computed(() => {
    const key = enumKey(FileUploadState, props.file?.upload_status)
    return key ? t(`system.file.uploadStatuses.${key}`) : props.file?.upload_status_name || props.file?.upload_status || '-'
})

const isImageFile = (file: SystemFile) => {
    if (isFolderDetail(file)) return false
    return file.file_type === FileKind.image || String(file.mime_type || '').startsWith('image/')
}

const isFolderDetail = (file: SystemFile) => file.item_type === 'folder'

const isLocalStorageFile = (file: SystemFile) => {
    if (isFolderDetail(file)) return false
    return String(file.storage_driver || 'local') === 'local'
}

const buildActualLocalPath = (file: SystemFile) => {
    return String(file.storage_path || file.path || '').replace(/^\/+/, '')
}

const isSafeUrl = (url?: string) => /^https?:\/\//.test(url || '') || /^\/(?!\/)/.test(url || '')

// Blob URLs inherit the application origin; active documents must only be downloaded.
const previewMimeTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/avif', 'application/pdf', 'text/plain'])

const handleOpenFileUrl = async (url?: string) => {
    if (!props.file || !isSafeUrl(url)) {
        ElMessage.error(t('common.result.operationFailed'))
        return
    }
    if (Number(props.file.is_public) === 1) {
        window.open(url, '_blank', 'noopener,noreferrer')
        return
    }
    const tab = window.open('about:blank', '_blank')
    if (!tab) {
        ElMessage.error(t('common.result.operationFailed'))
        return
    }
    tab.opener = null
    const file = props.file
    try {
        const blob = await fetchSystemFileBlob(file.uuid)
        const mimeType = blob.type.split(';')[0]?.trim().toLowerCase() || ''
        if (!previewMimeTypes.has(mimeType)) {
            tab.close()
            downloadFileBlob(blob, file.origin_name || file.uuid)
            return
        }
        const objectUrl = URL.createObjectURL(blob)
        tab.location.replace(objectUrl)
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 5 * 60_000)
    } catch {
        tab.close()
    }
}

const downloading = ref(false)
const handleDownloadFile = async () => {
    const file = props.file
    if (!file?.uuid || props.loading || downloading.value || isFolderDetail(file)) return
    downloading.value = true
    try {
        const blob = await fetchSystemFileBlob(file.uuid)
        downloadFileBlob(blob, file.origin_name || file.uuid)
    } catch {
        // 请求层统一提示下载失败。
    } finally {
        downloading.value = false
    }
}

const getStorageDriverLabel = (value?: string) => {
    const options = [
        { label: t('system.file.storageDrivers.local'), value: 'local' },
        { label: t('system.file.storageDrivers.aliyunOss'), value: 'aliyun_oss' },
    ]
    return options.find((item) => item.value === value)?.label || value || '-'
}

const getStorageDriverTagType = (value?: string) => {
    const typeMap: Record<string, TagProps['type']> = {
        local: 'info',
        aliyun_oss: 'success',
    }
    return typeMap[value || ''] || 'info'
}

const getStorageStatusLabel = (value?: number) => {
    const options = [
        { label: t('system.file.storageStatuses.stored'), value: FileState.stored },
        { label: t('system.file.storageStatuses.uploading'), value: FileState.uploading },
        { label: t('system.file.storageStatuses.deleteFailed'), value: FileState.delete_failed },
        { label: t('system.file.storageStatuses.missing'), value: FileState.missing },
    ]
    return options.find((item) => item.value === value)?.label || value || '-'
}

const getStorageStatusTagType = (value?: number) => {
    const typeMap: Record<string, TagProps['type']> = {
        [FileState.stored]: 'success',
        [FileState.uploading]: 'warning',
        [FileState.delete_failed]: 'danger',
        [FileState.missing]: 'danger',
    }
    return typeMap[value || ''] || 'info'
}
</script>

<style scoped lang="scss">
.detail-container {
    min-width: 0;
}
.detail-thumbnail {
    width: 52px;
    height: 52px;
    border-radius: 12px;
    overflow: hidden;
}
.detail-link {
    margin: 14px 0 0 68px;
    font-size: 13px;
}
.original-link-icon {
    margin-left: 4px;
}
.reference-count {
    margin-left: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    font-weight: 400;
}
.reference-list {
    list-style: none;
    padding: 0;
    margin: 0;
    li + li {
        border-top: 1px solid var(--el-border-color-lighter);
        margin-top: 16px;
        padding-top: 16px;
    }
    p {
        margin: 7px 0 0 28px;
        font-size: 12px;
        color: var(--el-text-color-secondary);
        overflow-wrap: anywhere;
    }
}
.reference-heading {
    display: flex;
    gap: 12px;
    align-items: baseline;
    .el-icon {
        color: var(--el-color-primary);
        flex-shrink: 0;
    }
    strong {
        min-width: 0;
        font-size: 13px;
        font-weight: 500;
        overflow-wrap: anywhere;
    }
}
</style>
