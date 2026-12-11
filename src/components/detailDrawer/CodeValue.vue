<template>
    <div class="code-value">
        <div class="code-value__row">
            <code>{{ displayValue || '-' }}</code>
            <el-button v-if="text" class="code-value__copy" link :icon="CopyDocument" :aria-label="t('common.detail.copyValue', { label })" @click="handleCopy" />
            <el-button v-if="canExpand" class="code-value__toggle" link type="primary" :aria-expanded="expanded" @click="expanded = !expanded">
                {{ t(expanded ? 'common.actions.collapse' : 'common.actions.expand') }}
            </el-button>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'

const props = withDefaults(
    defineProps<{
        value?: string | number | null
        label?: string
        collapsible?: boolean
    }>(),
    {
        label: '',
        collapsible: false,
    }
)
const { t } = useI18n()
const { copyText } = useClipboard()
const expanded = ref(false)
const text = computed(() => String(props.value ?? ''))
const canExpand = computed(() => props.collapsible && text.value.length > 32)
const displayValue = computed(() => (canExpand.value && !expanded.value ? `${text.value.slice(0, 14)}…${text.value.slice(-8)}` : text.value))

watch(
    () => props.value,
    () => {
        expanded.value = false
    }
)

const handleCopy = async () => {
    if (await copyText(text.value)) {
        ElMessage.success(t('common.actions.copySuccess'))
    } else {
        ElMessage.error(t('common.detail.copyFailed'))
    }
}
</script>

<style scoped lang="scss">
.code-value {
    min-width: 0;

    &__row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 9px 12px;
        border: 1px solid var(--el-border-color-lighter);
        border-radius: 6px;
        background: var(--el-fill-color-extra-light);
    }

    code {
        flex: 1;
        min-width: 0;
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
        font-size: 12px;
        line-height: 1.8;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }

    &__copy,
    &__toggle {
        flex-shrink: 0;
        height: 22px;
        margin: 0;
    }
}
</style>
