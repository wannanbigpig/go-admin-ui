<template>
    <div class="article-body" v-html="html"></div>
</template>
<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import type { ArticleAttachment } from '@/api/article'
import { isArticleImage, prepareArticleMarkdown } from '@/modules/article/markdown'
const props = defineProps<{
    content: string
    attachments: ArticleAttachment[]
    loadFile: (uuid: string, signal: AbortSignal) => Promise<Blob>
}>()
const images = shallowRef<Map<string, string>>(new Map())
const render = computed(() => prepareArticleMarkdown(props.content))
const html = computed(() => render.value(images.value))
const referenced = computed(() =>
    props.attachments
        .filter((file) => isArticleImage(file.mime_type) && props.content.includes('attachment:' + file.uuid))
        .map((file) => file.uuid)
        .sort()
        .join(',')
)
watch(
    [referenced, () => props.loadFile],
    async ([uuids, load], _, onCleanup) => {
        const controller = new AbortController()
        const urls = new Map<string, string>()
        images.value = new Map()
        onCleanup(() => {
            controller.abort()
            urls.forEach((url) => URL.revokeObjectURL(url))
        })
        await Promise.all(
            (uuids ? uuids.split(',') : []).map(async (uuid) => {
                try {
                    const blob = await load(uuid, controller.signal)
                    if (controller.signal.aborted || !isArticleImage(blob.type)) return
                    urls.set(uuid, URL.createObjectURL(blob))
                    images.value = new Map(urls)
                } catch {
                    // 鉴权或文件读取失败时保留替代文本，统一请求层展示错误。
                }
            })
        )
    },
    { immediate: true }
)
</script>
<style scoped lang="scss">
.article-body {
    overflow-wrap: anywhere;
    line-height: 1.85;
    color: var(--el-text-color-primary);
}
.article-body :deep(img) {
    max-width: 100%;
    height: auto;
}
.article-body :deep(pre) {
    overflow-x: auto;
    padding: 12px 16px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
}
.article-body :deep(code) {
    font-family: monospace;
}
.article-body :deep(blockquote) {
    margin-inline: 0;
    padding-inline-start: 16px;
    border-inline-start: 3px solid var(--el-border-color);
    color: var(--el-text-color-secondary);
}
.article-body :deep(a) {
    color: var(--el-color-primary);
}
.article-body :deep(table) {
    display: block;
    overflow-x: auto;
    border-collapse: collapse;
}
.article-body :deep(td),
.article-body :deep(th) {
    border: 1px solid var(--el-border-color);
    padding: 4px 10px;
}
</style>
