<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CheckboxGroupValueType } from 'element-plus'
import { requestArticleSuggestion, type ArticleAIAction, type ArticleAIInput, type ArticleAIResult } from '@/api/aiProvider'
import { panelSelectProps } from '@/modules/shared/form'

const props = defineProps<{
    articleId?: number
    deptId?: number
    title: string
    content: string
    summary: string
    applyTags: (tags: string[]) => boolean
}>()
const emit = defineEmits<{ body: [string]; summary: [string] }>()
const { t } = useI18n()
const action = ref<ArticleAIAction>(1)
const busy = ref(false)
const failed = ref(false)
const suggestion = ref<{ input: ArticleAIInput; result: ArticleAIResult; summary: string }>()
const selected = ref<string[]>([])
const hasRequiredInputs = computed(() => Boolean((props.articleId || props.deptId) && props.content.trim()))
let controller: AbortController | undefined

function selectTags(values: CheckboxGroupValueType) {
    selected.value = values.filter((value) => typeof value === 'string')
}

function cancel() {
    controller?.abort()
    controller = undefined
    busy.value = false
}
onBeforeUnmount(cancel)

function clearSuggestion() {
    suggestion.value = undefined
    failed.value = false
}

const stale = computed(() => {
    const saved = suggestion.value
    return (
        !!saved &&
        (saved.input.title !== props.title ||
            saved.input.content !== props.content ||
            saved.input.id !== props.articleId ||
            saved.input.dept_id !== (props.deptId ?? 0) ||
            (saved.input.action === 2 && saved.summary !== props.summary))
    )
})
async function generate() {
    if (busy.value || !hasRequiredInputs.value) return
    const input: ArticleAIInput = { action: action.value, ...(props.articleId ? { id: props.articleId } : {}), dept_id: props.deptId ?? 0, title: props.title, content: props.content }
    const previousSummary = props.summary
    controller = new AbortController()
    const signal = controller.signal
    busy.value = true
    failed.value = false
    suggestion.value = undefined
    try {
        const result = await requestArticleSuggestion(input, signal)
        if (signal.aborted) return
        suggestion.value = { input, result, summary: previousSummary }
        selected.value = [...result.tags]
    } catch {
        if (!signal.aborted) failed.value = true
    } finally {
        if (!signal.aborted) busy.value = false
    }
}
function apply() {
    const saved = suggestion.value
    if (!saved || stale.value) return
    if (saved.input.action === 1) emit('body', saved.result.text)
    else if (saved.input.action === 2) emit('summary', saved.result.text)
    else if (!selected.value.length || !props.applyTags(selected.value)) return
    suggestion.value = undefined
}
</script>

<template>
    <div class="assist">
        <p class="scope">{{ t('ai.disclosure') }}</p>
        <div class="assist-setup">
            <slot name="department" />
            <el-select v-bind="panelSelectProps" v-model="action" :aria-label="t('ai.action')" :disabled="busy" @change="clearSuggestion">
                <el-option v-for="value in [1, 2, 3]" :key="value" :label="t(`ai.actions.${value}`)" :value="value" />
            </el-select>
            <div class="buttons">
                <el-button type="primary" plain :loading="busy" :disabled="!hasRequiredInputs" @click="generate">{{ t('ai.generate') }}</el-button>
                <el-button v-if="busy" link @click="cancel">{{ t('common.actions.cancel') }}</el-button>
            </div>
        </div>
        <p v-if="!hasRequiredInputs" class="scope">{{ t(articleId ? 'article.requiredContent' : 'ai.inputRequired') }}</p>
        <p v-if="failed" role="alert" class="scope">{{ t('ai.failed') }}</p>
        <section v-if="suggestion" :aria-label="t('ai.result')" class="result">
            <h3>{{ t('ai.result') }}</h3>
            <el-checkbox-group v-if="suggestion.input.action === 3" :model-value="selected" :aria-label="t('ai.actions.3')" @update:model-value="selectTags">
                <el-checkbox v-for="tag in suggestion.result.tags" :key="tag" :value="tag">{{ tag }}</el-checkbox>
            </el-checkbox-group>
            <pre v-else>{{ suggestion.result.text }}</pre>
            <p v-if="stale" role="status" class="scope">{{ t('ai.stale') }}</p>
            <el-button type="primary" size="small" :disabled="stale || (suggestion.input.action === 3 && !selected.length)" @click="apply">{{ t('ai.apply') }}</el-button>
        </section>
    </div>
</template>

<style scoped>
.assist {
    display: grid;
    gap: var(--xl-space-3);
    min-width: 0;
    padding: 14px;
}
.assist-setup {
    display: grid;
    gap: var(--xl-space-2);
}
.assist-setup :deep(.el-select) {
    width: 100%;
}
.scope {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    line-height: 1.6;
}
.buttons {
    display: flex;
    align-items: center;
}
.buttons .el-button:first-child {
    flex: 1;
}
.result {
    border-top: 1px solid var(--el-border-color-lighter);
    padding-top: var(--xl-space-3);
}
.result h3 {
    font-size: var(--xl-font-md);
    margin: 0 0 var(--xl-space-2);
}
.result pre {
    max-height: 22rem;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font: inherit;
    line-height: 1.6;
}
.result .scope {
    margin-bottom: var(--xl-space-2);
}
.result .el-checkbox-group {
    margin-bottom: var(--xl-space-2);
}
</style>
