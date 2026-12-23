<template>
    <button
        v-if="text.trim() && text !== '-'"
        type="button"
        class="copy-cell xl-label-with-icon xl-cursor-hover"
        :aria-label="`${t('common.detail.copyValue', { label })} ${text}`"
        :aria-busy="copying"
        :aria-disabled="copying"
        @click.stop="handleCopy"
    >
        <span>{{ text }}</span>
        <el-icon aria-hidden="true"><CopyDocument /></el-icon>
    </button>
    <span v-else>-</span>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'

const props = defineProps<{ text: string; label: string }>()
const { t } = useI18n()
const { copyText } = useClipboard()
const copying = ref(false)

const handleCopy = async () => {
    if (copying.value) return
    copying.value = true
    const copied = await copyText(props.text).catch(() => false)
    copying.value = false
    if (copied) ElMessage.success(t('common.actions.copySuccess'))
    else ElMessage.error(t('common.detail.copyFailed'))
}
</script>

<style scoped lang="scss">
.copy-cell {
    max-width: 100%;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    outline-offset: -2px;

    span {
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .el-icon {
        flex-shrink: 0;
    }
}
</style>
