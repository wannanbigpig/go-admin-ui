<template>
    <div class="article-files">
        <file-picker v-if="checkPermission('file:list', true)" :model-value="[]" multiple article-attachable @change="addExisting">
            <template #trigger="{ open }">
                <el-button :icon="FolderOpened" @click="open">{{ t('article.chooseFiles') }}</el-button>
            </template>
        </file-picker>
        <div v-for="file in model" :key="file.uuid" class="file">
            <span>{{ file.name }}</span>
            <el-button v-if="isArticleImage(file.mime_type)" link type="primary" @click="emit('insert', file)">{{ t('article.insert') }}</el-button>
            <el-button link type="danger" :aria-label="t('common.actions.delete') + ' ' + file.name" @click="model = model.filter((f) => f.uuid !== file.uuid)">{{ t('common.actions.delete') }}</el-button>
        </div>
    </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { FolderOpened } from '@element-plus/icons-vue'
import FilePicker, { type FilePickerValue } from '@/components/filePicker/index.vue'
import { usePermission } from '@/composables/usePermission'
import { isArticleImage } from '@/modules/article/markdown'
import { ARTICLE_ATTACHMENT_LIMIT, type ArticleAttachment } from '@/api/article'
const model = defineModel<ArticleAttachment[]>({ required: true })
const emit = defineEmits<{ insert: [ArticleAttachment] }>()
const { t } = useI18n()
const { checkPermission } = usePermission()
function addExisting(value: FilePickerValue | FilePickerValue[] | null) {
    const attachments = new Map(model.value.map((file) => [file.uuid, file]))
    for (const item of Array.isArray(value) ? value : []) {
        if (item.uuid && !attachments.has(item.uuid)) {
            attachments.set(item.uuid, { uuid: item.uuid, name: item.origin_name || item.uuid, size: item.size || 0, mime_type: item.mime_type || '' })
        }
    }
    if (attachments.size > ARTICLE_ATTACHMENT_LIMIT) {
        ElMessage.warning(t('article.attachmentLimit', { max: ARTICLE_ATTACHMENT_LIMIT }))
        return
    }
    model.value = [...attachments.values()]
}
</script>
<style scoped>
.article-files {
    width: 100%;
}
.file {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--el-border-color-lighter);
    padding: 4px 0;
}
.file span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
