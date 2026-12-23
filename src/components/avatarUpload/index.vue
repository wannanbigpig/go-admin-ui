<template>
    <el-upload class="avatar-uploader" action="" :disabled="disabled || loading" :aria-busy="loading" :show-file-list="false" :http-request="handleUpload" accept="image/jpeg,image/png,image/webp" :before-upload="beforeUpload">
        <el-icon v-if="loading" class="avatar-uploader-icon is-loading"><Loading /></el-icon>
        <el-image v-else-if="modelValue" :src="getImageUrl(String(modelValue))" class="avatar" fit="cover" v-bind="imageAttrs" />
        <el-icon v-else class="avatar-uploader-icon"><Plus /></el-icon>
    </el-upload>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, type ImgHTMLAttributes } from 'vue'
import { Loading, Plus } from '@element-plus/icons-vue'
import { ElMessage, type UploadRequestOptions, type UploadRawFile } from 'element-plus'
import { uploadAvatar } from '@/api/auth'
import { getImageUrl } from '@/utils/helper'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
    defineProps<{
        modelValue?: string | null
        disabled?: boolean
        maxSize?: number // 最大体积（字节）
        alt?: string
    }>(),
    {
        modelValue: '',
        maxSize: 2 * 1024 * 1024,
        alt: '',
    }
)

const emit = defineEmits<{
    (event: 'update:modelValue', value: string): void
    (event: 'change', value: string): void
}>()

const { t } = useI18n()
const imageAttrs = computed<Pick<ImgHTMLAttributes, 'alt'>>(() => ({ alt: props.alt }))
const loading = ref(false)
defineExpose({ loading })
let disposed = false
onBeforeUnmount(() => {
    disposed = true
})
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

const beforeUpload = (file: UploadRawFile) => {
    if (props.disabled || loading.value) return false
    if (!allowedMimeTypes.has(file.type)) {
        ElMessage.error(t('common.messages.invalidImageType'))
        return false
    }
    const maxSize = props.maxSize
    if (file.size > maxSize) {
        ElMessage.error(t('common.messages.imageTooLarge', { size: Number((maxSize / 1024 / 1024).toFixed(2)) }))
        return false
    }
    return true
}

const handleUpload = async (options: UploadRequestOptions) => {
    if (disposed || props.disabled || loading.value) return
    try {
        loading.value = true
        const formData = new FormData()
        formData.append('file', options.file)
        const res = await uploadAvatar(formData)
        if (disposed) return res
        emit('update:modelValue', res.url)
        emit('change', res.url)
        return res
    } finally {
        loading.value = false
    }
}
</script>

<style lang="scss" scoped>
.avatar-uploader .avatar {
    width: 98px;
    height: 98px;
    display: block;
}
.avatar-uploader :deep(.el-upload) {
    border: 1px dashed var(--el-border-color);
    border-radius: var(--xl-radius-md);
    cursor: pointer;
    position: relative;
    overflow: hidden;
    &:hover {
        border-color: var(--el-color-primary);
    }
}
.avatar-uploader-icon {
    font-size: 28px;
    color: var(--el-text-color-secondary);
    width: 98px;
    height: 98px;
    text-align: center;
    line-height: 98px;
}
</style>
