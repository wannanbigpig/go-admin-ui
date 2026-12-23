<template>
    <div ref="imageContainer" class="authenticated-file-image">
        <el-image
            :src="imageUrl"
            :fit="fit"
            :lazy="lazy && (!isPrivate || supportsThumbnailObservation)"
            v-bind="imageAttrs"
            :preview-src-list="preview && !isPrivate && file.url ? [file.url] : []"
            preview-teleported
            @click="handleClick"
        >
            <template #placeholder>
                <slot name="placeholder"><el-icon><Picture /></el-icon></slot>
            </template>
            <template #error>
                <slot name="error"><el-icon><Picture /></el-icon></slot>
            </template>
        </el-image>
        <teleport to="body">
            <el-image-viewer v-if="viewerUrl" :url-list="[viewerUrl]" @close="closeViewer" />
        </teleport>
    </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch, type ImgHTMLAttributes } from 'vue'
import { ElImageViewer } from 'element-plus'
import { Picture } from '@element-plus/icons-vue'
import { fetchSystemFileBlob } from '@/modules/system/service'
import { Logger } from '@/utils/logger'
import type { SystemFile } from '@/types/system'

const props = withDefaults(
    defineProps<{
        file: Partial<Pick<SystemFile, 'uuid' | 'is_public' | 'origin_name' | 'url' | 'thumbnail_url'>>
        fit?: 'fill' | 'contain' | 'cover' | 'none' | 'scale-down'
        lazy?: boolean
        preview?: boolean
    }>(),
    {
        fit: 'cover',
        lazy: false,
        preview: false,
    }
)

const fileUuid = computed(() => props.file.uuid || /\/v1\/file\/([^/?#]+)/.exec(props.file.url || props.file.thumbnail_url || '')?.[1] || '')
const imageAttrs = computed<Pick<ImgHTMLAttributes, 'alt'>>(() => ({ alt: props.file.origin_name || '' }))
const isPrivate = computed(() => Boolean(fileUuid.value) && Number(props.file.is_public) !== 1)
const imageContainer = useTemplateRef<HTMLDivElement>('imageContainer')
const supportsThumbnailObservation = typeof IntersectionObserver === 'function'
const privateThumbnailUrl = ref('')
const viewerUrl = ref('')
let previewController: AbortController | null = null

const closeViewer = () => {
    if (viewerUrl.value) URL.revokeObjectURL(viewerUrl.value)
    viewerUrl.value = ''
}

watch(
    [fileUuid, () => props.file.is_public],
    ([uuid], _previous, onCleanup) => {
        previewController?.abort()
        closeViewer()
        privateThumbnailUrl.value = ''
        if (!isPrivate.value || !uuid) return
        const controller = new AbortController()
        let objectUrl = ''
        let requested = false
        onCleanup(() => {
            controller.abort()
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        })
        const requestThumbnail = () => {
            if (requested || controller.signal.aborted) return
            requested = true
            void fetchSystemFileBlob(uuid, 'thumb', controller.signal)
                .then((blob) => {
                    if (controller.signal.aborted) return
                    objectUrl = URL.createObjectURL(blob)
                    privateThumbnailUrl.value = objectUrl
                })
                .catch((error) => {
                    if (!controller.signal.aborted) Logger.warn('加载私有文件缩略图失败:', error)
                })
        }

        if (!props.lazy || !supportsThumbnailObservation) {
            requestThumbnail()
            return
        }

        // ElImage 的 lazy 只控制图片渲染，私有缩略图的授权下载要等容器进入视口。
        const stopWaiting = watch(
            [imageContainer, () => props.lazy],
            ([element, lazy], _previous, onVisibilityCleanup) => {
                if (requested) return
                if (!lazy) {
                    requestThumbnail()
                    return
                }
                if (!element) return
                const observer = new IntersectionObserver((entries) => {
                    if (!entries.some((entry) => entry.isIntersecting)) return
                    observer.disconnect()
                    requestThumbnail()
                })
                observer.observe(element)
                onVisibilityCleanup(() => observer.disconnect())
            },
            { immediate: true, flush: 'post' }
        )
        onCleanup(stopWaiting)
    },
    { immediate: true }
)

const imageUrl = computed(() => (isPrivate.value ? privateThumbnailUrl.value : props.file.thumbnail_url || props.file.url || ''))

const handleClick = async (event: MouseEvent) => {
    if (!props.preview) return
    event.stopPropagation()
    if (!isPrivate.value || !fileUuid.value) return
    previewController?.abort()
    const controller = new AbortController()
    previewController = controller
    try {
        const blob = await fetchSystemFileBlob(fileUuid.value, undefined, controller.signal)
        if (controller.signal.aborted) return
        closeViewer()
        viewerUrl.value = URL.createObjectURL(blob)
    } catch (error) {
        if (!controller.signal.aborted) Logger.warn('预览私有文件失败:', error)
    }
}

onBeforeUnmount(() => {
    previewController?.abort()
    closeViewer()
})
</script>

<style scoped>
.authenticated-file-image {
    overflow: hidden;
}

.authenticated-file-image :deep(.el-image) {
    width: 100%;
    height: 100%;
}
</style>
