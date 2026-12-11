<template>
    <article class="article-document">
        <header>
            <div v-if="category || publishedAt" class="publication">
                <span>{{ category }}</span
                ><time v-if="publishedAt">{{ publishedAt }}</time>
            </div>
            <h2>{{ title }}</h2>
            <div v-if="tags?.length" class="tags" :aria-label="t('article.tags')">
                <el-tag v-for="tag in tags" :key="tag.id" size="small" effect="plain">{{ tag.name }}</el-tag>
            </div>
            <p v-if="summary" class="summary">{{ summary }}</p>
        </header>
        <ArticleBody :content="content" :attachments="attachments" :load-file="loadFile" />
        <section v-if="attachments.length" class="attachments">
            <h3>{{ t('article.attachments') }}</h3>
            <ul>
                <li v-for="file in attachments" :key="file.uuid">
                    <el-button link type="primary" @click="download(file)">{{ file.name }}</el-button>
                </li>
            </ul>
        </section>
    </article>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onUnmounted } from 'vue'
import ArticleBody from './ArticleBody.vue'
import type { ArticleAttachment, TaxonomyOption } from '@/api/article'
import { downloadFileBlob } from '@/modules/system/service'
const props = defineProps<{
    title: string
    content: string
    category: string
    tags: TaxonomyOption[]
    summary: string
    publishedAt?: string
    attachments: ArticleAttachment[]
    loadFile: (uuid: string, signal: AbortSignal) => Promise<Blob>
}>()
const { t } = useI18n()
const controller = new AbortController()
onUnmounted(() => controller.abort())
async function download(file: ArticleAttachment) {
    try {
        const blob = await props.loadFile(file.uuid, controller.signal)
        if (!controller.signal.aborted) downloadFileBlob(blob, file.name)
    } catch {
        // 文件权限可能随发布状态变化，统一请求层已展示失败原因。
    }
}
</script>
<style scoped lang="scss">
.article-document {
    max-width: 76ch;
    margin: 0 auto;
    color: var(--el-text-color-primary);
}
.article-document header {
    border-bottom: 1px solid var(--el-border-color-lighter);
    padding-bottom: 15px;
    margin-bottom: 20px;
}
.article-document h2 {
    margin: 8px 0;
    line-height: 1.35;
    font-size: clamp(22px, 3vw, 32px);
    overflow-wrap: anywhere;
}
.publication {
    display: flex;
    gap: 12px;
    justify-content: space-between;
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
}
.tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}
.summary {
    color: var(--el-text-color-regular);
    line-height: 1.7;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
.attachments {
    border-top: 1px solid var(--el-border-color-lighter);
    margin-top: 24px;
}
.attachments ul {
    padding: 0;
    list-style: none;
}
.attachments li {
    margin-bottom: 6px;
}
.attachments button {
    white-space: normal;
    overflow-wrap: anywhere;
}
</style>
