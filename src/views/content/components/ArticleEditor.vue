<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, type RouteLocationNormalized } from 'vue-router'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules, type InputInstance, type RadioGroupProps } from 'element-plus'
import { ArrowLeft, Close, Expand, Fold, MagicStick, Tickets } from '@element-plus/icons-vue'
import {
    ArticleEditorMode,
    getArticle,
    getArticleAttachment,
    getArticleDepartments,
    getArticleTaxonomy,
    createArticle,
    updateArticle,
    transitionArticle,
    type ArticleAttachment,
    type ArticleDepartments,
    type ArticleDetail,
    type ArticleEditorType,
    type ArticleFields,
    type ArticleTaxonomy,
    type ArticleVisibility,
} from '@/api/article'
import { ArticleActionPermission, ArticleOperation, ArticleScope, ArticleState, enumKey } from '@/constants/businessEnums'
import { ErrorCode } from '@/constants/errorCodes'
import { usePermission } from '@/composables/usePermission'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { extractArticleSummary, getArticleHeadings } from '@/modules/article/markdown'
import { draftCategory, normalizeArticleTags, withRetainedOptions, type CategoryChoice, type TagChoice } from '@/modules/article/taxonomy'
import { panelSelectProps, validateFormSafely } from '@/modules/shared/form'
import { fetchSystemFileBlob } from '@/modules/system/service'
import { useRefreshStore } from '@/stores/refresh'
import ArticleAssist from './ArticleAssist.vue'
import ArticleComposerBody from './ArticleComposerBody.vue'
import ArticleDocument from './ArticleDocument.vue'
import ArticleFiles from './ArticleFiles.vue'

const props = defineProps<{ id?: number; listPath: string }>()
const router = useRouter()
const { t } = useI18n()
const { checkPermission } = usePermission()
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const detail = ref<ArticleDetail>()
const files = ref<ArticleAttachment[]>([])
const departments = ref<ArticleDepartments>()
const taxonomy = ref<ArticleTaxonomy>({ categories: [], tags: [] })
const settingsForm = ref<FormInstance>()
const summaryInput = ref<InputInstance>()
const titleInput = ref<HTMLInputElement>()
const bodyEditor = ref<InstanceType<typeof ArticleComposerBody>>()
const editorType = ref<ArticleEditorType>(ArticleEditorMode.markdown)
const composingTag = ref(false)
const form = reactive({
    dept_id: undefined as number | undefined,
    title: '',
    category: undefined as CategoryChoice,
    tags: [] as TagChoice[],
    summary: '',
    content: '',
    visibility: ArticleScope.public as ArticleVisibility,
    reader_dept_ids: [] as number[],
})
function setVisibility(value: RadioGroupProps['modelValue']) {
    const scope = Object.values(ArticleScope).find((scope) => scope === value)
    if (scope !== undefined) form.visibility = scope
}
const loading = ref(true)
const conflict = ref(false)
const pastingImages = ref(false)
const preview = ref(false)
type WriterPanel = 'outline' | 'assist'
const panel = shallowRef<WriterPanel>()
const wide = shallowRef(false)
let toolsTrigger: HTMLElement | undefined
const settingsOpen = ref(false)
const publicationMessages = {
    submit: { hint: 'article.submitReviewHint', confirm: 'article.confirmSubmit', failed: 'article.savedBeforeSubmit', success: 'article.submitted' },
    'publish-immediately': { hint: 'article.immediatePublicationHint', confirm: 'article.confirmImmediatePublication', failed: 'article.savedBeforeImmediatePublication', success: 'article.published' },
} as const
type PublicationIntent = keyof typeof publicationMessages
type WriterIntent = 'save' | PublicationIntent
const intent = ref<WriterIntent>('save')
const failedTransition = ref<PublicationIntent>()
const publication = computed(() => (intent.value === 'save' ? undefined : publicationMessages[intent.value]))
let focusAfterSettings: 'title' | 'content' | undefined
// 保留已通过保存的草稿，发布动作失败后可复用同一版本重试。
const savedDraft = ref<{ id: number; version: number; editor_type: ArticleEditorType; fields: string }>()
const loadedDraftSignature = ref('')
const hasUnsavedDraft = computed(() => loadedDraftSignature.value !== '' && (bodyEditor.value?.hasPendingMarkdownBlock || draftSignature() !== loadedDraftSignature.value))
const articleId = computed(() => savedDraft.value?.id ?? detail.value?.id ?? props.id)
const heading = computed(() => t(articleId.value ? 'article.edit' : 'article.create'))
const canSubmit = computed(() => canTransition('submit'))
const canPublishImmediately = computed(() => canTransition('publish-immediately'))
const rejectionReason = computed(() => {
    const row = detail.value
    if (row?.status !== ArticleState.rejected) return undefined
    return row.history.find((event) => event.action === ArticleOperation.reject && event.revision_id === row.current_revision_id)?.reason
})
const canAssist = computed(() => checkPermission('article:aiAssist', true) && checkPermission(articleId.value ? 'article:update' : 'article:create', true))
const panelOpen = computed(() => panel.value === 'outline' || (panel.value === 'assist' && canAssist.value))
const outline = computed(() => (panel.value === 'outline' ? getArticleHeadings(form.content) : []))
const outlineLines = computed(() => outline.value.map(({ line }) => line))
const currentHeading = ref<number>()
const outlineList = ref<HTMLOListElement>()
const outlineLevel = computed(() => outline.value.reduce((min, { level }) => Math.min(min, level), 6))
const actionsDisabled = computed(() => !departments.value || loading.value || conflict.value || pastingImages.value || isSubmitting.value)
const ownerName = computed(() =>
    form.dept_id === 0 ? t('article.unboundDepartment') : detail.value?.dept_name || departments.value?.owner_departments.find((dept) => dept.id === form.dept_id)?.name || ''
)
const retainsEmptyReaders = computed(
    () => detail.value?.visibility === ArticleScope.selected && detail.value.reader_dept_ids.length === 0 && form.visibility === ArticleScope.selected && form.reader_dept_ids.length === 0
)
const categories = computed(() => {
    const saved = detail.value
    const previous = saved?.category_id ? [{ id: saved.category_id, name: saved.category }] : []
    return withRetainedOptions(taxonomy.value.categories, previous, typeof form.category === 'number' ? [form.category] : [])
})
const tags = computed(() =>
    withRetainedOptions(
        taxonomy.value.tags,
        detail.value?.tags ?? [],
        form.tags.filter((tag): tag is number => typeof tag === 'number')
    )
)
const previewCategory = computed(() => (form.category === 'legacy' ? (detail.value?.category ?? '') : (categories.value.find((item) => item.id === form.category)?.name ?? '')))
const previewTags = computed(() => form.tags.flatMap((tag, index) => (typeof tag === 'string' ? [{ id: -(index + 1), name: tag }] : tags.value.filter((option) => option.id === tag))))
const rules = computed<FormRules>(() => ({
    dept_id: articleId.value ? [] : [{ required: true, message: t('article.requiredDept'), trigger: 'change' }],
    tags: [
        {
            validator: (_rule, choices: TagChoice[], done) => {
                const tooLong = choices.some((choice) => typeof choice === 'string' && Array.from(choice).length > 100)
                done(tooLong ? new Error(t('article.tagNameTooLong')) : undefined)
            },
            trigger: 'change',
        },
    ],
    reader_dept_ids: retainsEmptyReaders.value ? [] : [{ required: true, type: 'array', min: 1, message: t('article.requiredReaders'), trigger: 'change' }],
}))

let active = true
let bypassLeaveConfirmation = false
onBeforeUnmount(() => {
    active = false
    window.removeEventListener('beforeunload', preventUnsavedUnload)
})

function leaveWriter(forced = false) {
    if (!active) return
    bypassLeaveConfirmation = forced
    void router.replace(props.listPath).finally(() => {
        bypassLeaveConfirmation = false
    })
}

function preventUnsavedUnload(event: BeforeUnloadEvent) {
    if (!hasUnsavedDraft.value) return
    event.preventDefault()
    event.returnValue = true
}

watch(hasUnsavedDraft, (dirty) => {
    if (dirty) window.addEventListener('beforeunload', preventUnsavedUnload)
    else window.removeEventListener('beforeunload', preventUnsavedUnload)
})

function confirmDiscardDraft() {
    if (!hasUnsavedDraft.value) return true
    return ElMessageBox.confirm(t('article.leaveDraftMessage'), t('article.leaveDraftTitle'), {
        type: 'warning',
        confirmButtonText: t('article.discardDraftChanges'),
        cancelButtonText: t('common.actions.cancel'),
    }).then(() => true, () => false)
}

function confirmWriterLeave(to: RouteLocationNormalized, from: RouteLocationNormalized) {
    if (to.path === from.path || bypassLeaveConfirmation || to.name === 'Login') return true
    return confirmDiscardDraft()
}

onBeforeUnmount(useRefreshStore().registerGuard(confirmDiscardDraft))
onBeforeRouteLeave(confirmWriterLeave)
// 切换稿件 ID 也会重挂载写作页，查询串或锚点变化无需提示。
onBeforeRouteUpdate(confirmWriterLeave)

function isArticleUnavailable(error: unknown) {
    const code = (error as { code?: number } | null)?.code
    return code === ErrorCode.AuthorizationErr || code === ErrorCode.NotFound
}

function togglePanel(next: WriterPanel, event: MouseEvent) {
    if (event.currentTarget instanceof HTMLElement) toolsTrigger = event.currentTarget
    panel.value = panel.value === next ? undefined : next
}

function closePanel() {
    panel.value = undefined
    toolsTrigger?.focus()
}

function revealCurrentOutlineItem() {
    const scroller = outlineList.value
    if (panel.value !== 'outline' || !scroller?.clientHeight) return
    const current = scroller.querySelector('[aria-current="location"]')
    if (!current) return
    const viewportTop = scroller.getBoundingClientRect().top + scroller.clientTop
    const viewportBottom = viewportTop + scroller.clientHeight
    const { top, bottom } = current.getBoundingClientRect()
    if (top < viewportTop) scroller.scrollTop += Math.floor(top - viewportTop)
    else if (bottom > viewportBottom) scroller.scrollTop += Math.ceil(bottom - viewportBottom)
}

function canTransition(action: PublicationIntent) {
    const operation = ArticleOperation[action]
    if (!checkPermission(ArticleActionPermission[operation], true)) return false
    const row = detail.value
    if (!row) return true
    if (row.status === ArticleState.draft) return row.allowed_actions.includes(operation)
    // 编辑其他状态的工作稿会生成新草稿，转场权限由服务端按新版本判断。
    return row.allowed_actions.includes(ArticleOperation.update)
}

watch([currentHeading, outline], revealCurrentOutlineItem, { flush: 'post' })
watch(
    [outlineList, panel],
    ([scroller, open], _, onCleanup) => {
        if (!scroller || open !== 'outline') return
        const observer = new ResizeObserver(revealCurrentOutlineItem)
        observer.observe(scroller)
        onCleanup(() => observer.disconnect())
    },
    { flush: 'post' }
)

async function load() {
    const id = articleId.value
    if (!checkPermission(id ? 'article:update' : 'article:create', true)) {
        ElMessage.warning(t('article.lost'))
        leaveWriter(true)
        return
    }
    loading.value = true
    try {
        const [deptOptions, options, data] = await Promise.all([getArticleDepartments(), getArticleTaxonomy(), id ? getArticle(id) : undefined])
        if (!active) return
        if (data && !data.allowed_actions.includes(ArticleOperation.update)) {
            ElMessage.warning(t('article.lost'))
            leaveWriter(true)
            return
        }
        departments.value = deptOptions
        taxonomy.value = options
        if (data) {
            detail.value = data
            editorType.value = data.editor_type ?? ArticleEditorMode.markdown
            Object.assign(form, {
                dept_id: data.dept_id,
                title: data.title,
                category: data.category_id || (data.category ? 'legacy' : undefined),
                tags: data.tags.map((item) => item.id),
                summary: data.summary,
                content: data.content,
                visibility: data.visibility,
                reader_dept_ids: [...data.reader_dept_ids],
            })
            files.value = [...data.attachments]
        } else if (deptOptions.owner_departments.length === 1) form.dept_id = deptOptions.owner_departments[0].id
        if (data) savedDraft.value = undefined
        failedTransition.value = undefined
        conflict.value = false
        loadedDraftSignature.value = draftSignature()
    } catch (error) {
        if (!departments.value || isArticleUnavailable(error)) leaveWriter(true)
    } finally {
        loading.value = false
    }
}

function loadFile(uuid: string, signal: AbortSignal) {
    const source = detail.value
    return source?.attachments.some((file) => file.uuid === uuid) ? getArticleAttachment(source.id, uuid, false, source.current_revision_id, signal) : fetchSystemFileBlob(uuid, undefined, signal)
}

async function insert(file: ArticleAttachment) {
    focusAfterSettings = 'content'
    settingsOpen.value = false
    preview.value = false
    await nextTick()
    bodyEditor.value?.insertImage(file)
}

function applySuggestedTags(names: string[]) {
    const combined = normalizeArticleTags([...form.tags, ...names], tags.value)
    if (combined.length > 100) {
        ElMessage.warning(t('ai.tooManyTags'))
        return false
    }
    form.tags = combined
    return true
}

function confirmTypedTag(event: KeyboardEvent) {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.value.trim()) return
    if (composingTag.value || event.isComposing || event.keyCode === 229) {
        event.stopPropagation()
        return
    }
    const value = input.value.trim()
    const [choice] = normalizeArticleTags([value], tags.value)
    const highlighted = document.getElementById(input.getAttribute('aria-activedescendant') || '')
    // 方向键选中的候选项仍按下拉框的语义处理。
    if (highlighted && highlighted.textContent?.trim() !== value) return
    event.preventDefault()
    event.stopPropagation()
    if (!form.tags.includes(choice) && form.tags.length < 100) form.tags = [...form.tags, choice]
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
}

function openSettings(next: WriterIntent) {
    if (actionsDisabled.value || (next !== 'save' && !canTransition(next))) return
    if (bodyEditor.value?.applyMarkdownBlock() === false) return
    intent.value = next
    settingsOpen.value = true
}

function checkDocument() {
    if (form.title.trim() && form.content.trim()) return true
    focusAfterSettings = form.title.trim() ? 'content' : 'title'
    settingsOpen.value = false
    preview.value = false
    ElMessage.warning(t(form.title.trim() ? 'article.requiredContent' : 'article.requiredTitle'))
    return false
}

function focusDocument() {
    if (focusAfterSettings === 'title') titleInput.value?.focus()
    else if (focusAfterSettings === 'content') bodyEditor.value?.focus()
    focusAfterSettings = undefined
}

function beforeCloseSettings(close: () => void) {
    if (!isSubmitting.value) close()
}

function fillSummary() {
    if (form.summary.trim()) return
    const summary = extractArticleSummary(form.content)
    if (!summary) {
        ElMessage.info(t('article.emptySummarySource'))
        return
    }
    form.summary = summary
    summaryInput.value?.focus()
}

function draftFields(): ArticleFields {
    const tagIds = form.tags.filter((tag): tag is number => typeof tag === 'number')
    const tagNames = form.tags.filter((tag): tag is string => typeof tag === 'string')
    return {
        title: form.title.trim(),
        ...draftCategory(form.category, detail.value?.category ?? ''),
        tag_ids: tagIds,
        ...(tagNames.length ? { tag_names: tagNames } : {}),
        summary: form.summary.trim(),
        content: form.content,
        visibility: form.visibility,
        ...(retainsEmptyReaders.value ? {} : { reader_dept_ids: form.visibility === ArticleScope.selected ? [...form.reader_dept_ids] : [] }),
        attachment_uuids: files.value.map((file) => file.uuid),
    }
}

function draftSignature(fields = draftFields()) {
    return JSON.stringify({ ...fields, dept_id: form.dept_id, editor_type: editorType.value })
}

async function save() {
    if (actionsDisabled.value || !settingsOpen.value || !checkDocument()) return
    await runWithSubmitLock(async () => {
        if (!(await validateFormSafely(settingsForm.value, 'Article'))) return
        const deptId = form.dept_id ?? 0
        if (!articleId.value && !deptId) return
        const action = intent.value
        if (action !== 'save' && !canTransition(action)) return
        const fields = draftFields()
        const selectedType = editorType.value
        const signature = draftSignature(fields)
        let saved = savedDraft.value
        if (!saved || saved.fields !== signature) {
            try {
                const existing = saved ?? detail.value
                const result = existing
                    ? await updateArticle({
                          ...fields,
                          id: existing.id,
                          version: existing.version,
                          ...((existing.editor_type ?? ArticleEditorMode.markdown) === selectedType ? {} : { editor_type: selectedType }),
                      })
                    : await createArticle({ ...fields, dept_id: deptId, editor_type: selectedType })
                saved = { ...result, editor_type: result.editor_type ?? selectedType, fields: signature }
                savedDraft.value = saved
                editorType.value = saved.editor_type
                loadedDraftSignature.value = draftSignature(fields)
            } catch (error) {
                if (Number((error as { code?: number })?.code) === ErrorCode.ArticleVersionConflict) {
                    conflict.value = true
                    settingsOpen.value = false
                } else if (articleId.value) {
                    // 旧会话可能已离岗，重新核对工作稿权限，仍可编辑时保留输入。
                    try {
                        if (!(await getArticle(articleId.value)).allowed_actions.includes(ArticleOperation.update)) leaveWriter(true)
                    } catch (recheckError) {
                        if (isArticleUnavailable(recheckError)) leaveWriter(true)
                    }
                }
                return
            }
        }
        if (action !== 'save') {
            try {
                await transitionArticle(ArticleOperation[action], saved.id, saved.version)
            } catch (error) {
                failedTransition.value = action
                if (Number((error as { code?: number })?.code) === ErrorCode.ArticleVersionConflict) {
                    conflict.value = true
                    settingsOpen.value = false
                }
                return
            }
        }
        ElMessage.success(t(action === 'save' ? 'article.saved' : publicationMessages[action].success))
        leaveWriter(true)
    })
}
onMounted(load)
</script>

<template>
    <section v-loading="loading" class="article-writer" :class="{ 'writer-wide': wide }" :aria-label="heading">
        <header class="writer-header">
            <div class="writer-heading">
                <el-button :icon="ArrowLeft" text circle :aria-label="t('article.backToList')" :title="t('article.backToList')" @click="leaveWriter()" />
                <h1>{{ heading }}</h1>
            </div>
            <div class="writer-actions">
                <el-button :type="canSubmit || canPublishImmediately ? 'default' : 'primary'" :disabled="actionsDisabled" @click="openSettings('save')">{{ t('article.save') }}</el-button>
                <el-button v-if="canSubmit" type="primary" :disabled="actionsDisabled" @click="openSettings('submit')">{{ t('article.action.submit') }}</el-button>
                <el-button v-if="canPublishImmediately" :type="canSubmit ? 'default' : 'primary'" :disabled="actionsDisabled" @click="openSettings('publish-immediately')">{{
                    t('article.action.publish-immediately')
                }}</el-button>
            </div>
        </header>
        <el-alert v-if="conflict" type="warning" :closable="false">
            {{ t('article.conflict') }} <el-button link type="primary" @click="load">{{ t('article.reload') }}</el-button>
        </el-alert>
        <el-alert v-if="rejectionReason" :title="t('article.reason')" :description="rejectionReason" type="warning" :closable="false" />
        <el-alert v-if="detail?.published_revision_id" :title="t('article.publishedHint')" type="info" :closable="false" />
        <template v-if="departments">
            <div class="writer-layout" :class="{ 'has-panel': panelOpen }">
                <div class="writing-surface">
                    <ArticleComposerBody
                        ref="bodyEditor"
                        v-model="form.content"
                        v-model:attachments="files"
                        v-model:preview="preview"
                        v-model:pasting-images="pastingImages"
                        v-model:editor-type="editorType"
                        v-model:current-heading="currentHeading"
                        :type-change-disabled="loading || conflict || isSubmitting || settingsOpen"
                        :outline-lines="outlineLines"
                        :load-file="loadFile"
                    >
                        <template #workspace-actions>
                            <el-button text size="small" :icon="Tickets" aria-controls="article-outline" :aria-expanded="panel === 'outline'" @click="togglePanel('outline', $event)">
                                {{ t('article.outlineButton') }}
                            </el-button>
                            <el-button v-if="canAssist" text size="small" :icon="MagicStick" aria-controls="article-assist" :aria-expanded="panel === 'assist'" @click="togglePanel('assist', $event)">
                                {{ t('ai.assist') }}
                            </el-button>
                            <el-button class="wide-toggle" text size="small" :icon="wide ? Fold : Expand" :aria-pressed="wide" @click="wide = !wide">
                                {{ t(wide ? 'article.normalWidth' : 'article.wide') }}
                            </el-button>
                        </template>
                        <template #title>
                            <input ref="titleInput" v-model="form.title" class="article-title-input" :aria-label="t('article.title')" :placeholder="t('article.titlePlaceholder')" maxlength="200" />
                        </template>
                        <template #preview>
                            <ArticleDocument
                                v-if="form.content"
                                :title="form.title"
                                :category="previewCategory"
                                :tags="previewTags"
                                :summary="form.summary"
                                :content="form.content"
                                :attachments="files"
                                :load-file="loadFile"
                            />
                            <el-empty v-else :image-size="52" :description="t('article.noContent')" />
                        </template>
                    </ArticleComposerBody>
                </div>
                <aside v-show="panelOpen" class="writer-panel" :class="{ 'has-outline': panel === 'outline' }">
                    <nav v-show="panel === 'outline'" id="article-outline" class="writer-outline" :aria-label="t('article.outline')">
                        <header class="panel-heading">
                            <h2>
                                <el-icon><Tickets /></el-icon>{{ t('article.outline') }}
                            </h2>
                            <el-button text circle :icon="Close" :aria-label="t('article.closePanel')" @click="closePanel" />
                        </header>
                        <ol v-if="outline.length" ref="outlineList" class="outline-items">
                            <li v-for="(entry, index) in outline" :key="entry.line">
                                <button
                                    type="button"
                                    :title="entry.title || t('article.outlineUntitled')"
                                    :aria-current="index === currentHeading ? 'location' : undefined"
                                    :style="{ paddingInlineStart: 12 + Math.min(3, entry.level - outlineLevel) * 12 + 'px' }"
                                    @click="bodyEditor?.focusHeading(index)"
                                >
                                    {{ entry.title || t('article.outlineUntitled') }}
                                </button>
                            </li>
                        </ol>
                        <p v-else class="outline-empty">{{ t('article.outlineEmpty') }}</p>
                    </nav>
                    <section v-if="canAssist" v-show="panel === 'assist'" id="article-assist" :aria-label="t('ai.assist')">
                        <header class="panel-heading">
                            <h2>
                                <el-icon><MagicStick /></el-icon>{{ t('ai.assist') }}
                            </h2>
                            <el-button text circle :icon="Close" :aria-label="t('article.closePanel')" @click="closePanel" />
                        </header>
                        <ArticleAssist
                            :article-id="articleId"
                            :dept-id="form.dept_id"
                            :title="form.title"
                            :content="form.content"
                            :summary="form.summary"
                            :apply-tags="applySuggestedTags"
                            @body="form.content = $event"
                            @summary="form.summary = $event"
                        >
                            <template v-if="!articleId && departments.owner_departments.length !== 1" #department>
                                <el-select v-bind="panelSelectProps" v-model="form.dept_id" filterable :aria-label="t('article.dept')" :placeholder="t('article.requiredDept')">
                                    <el-option v-for="dept in departments.owner_departments" :key="dept.id" :value="dept.id" :label="dept.name" />
                                </el-select>
                            </template>
                        </ArticleAssist>
                    </section>
                </aside>
            </div>
            <el-dialog
                v-model="settingsOpen"
                append-to-body
                align-center
                width="min(624px, calc(100vw - 24px))"
                :title="t(publication ? 'article.publicationSettings' : 'article.settings')"
                class="article-settings-dialog"
                :close-on-click-modal="false"
                :before-close="beforeCloseSettings"
                @closed="focusDocument"
            >
                <el-form ref="settingsForm" :disabled="isSubmitting" :model="form" :rules="rules" label-position="top" class="settings-form" @submit.prevent>
                    <el-alert v-if="publication && failedTransition === intent" type="warning" :closable="false" :title="t(publication.failed)" />
                    <el-alert v-else-if="publication" type="info" :closable="false" :title="t(publication.hint)" />
                    <div class="settings-row">
                        <el-form-item :label="t('article.dept')" prop="dept_id">
                            <el-input v-if="articleId" :model-value="ownerName" readonly />
                            <el-select v-else v-model="form.dept_id" filterable>
                                <el-option v-for="dept in departments.owner_departments" :key="dept.id" :value="dept.id" :label="dept.name" />
                            </el-select>
                        </el-form-item>
                        <el-form-item :label="t('article.category')">
                            <el-select v-model="form.category" clearable filterable>
                                <el-option v-if="form.category === 'legacy'" value="legacy" :label="t('article.legacyCategory', { name: detail?.category })" />
                                <el-option v-for="entry in categories" :key="entry.id" :value="entry.id" :label="entry.retained ? t('article.disabledSelection', { name: entry.name }) : entry.name" />
                            </el-select>
                        </el-form-item>
                    </div>
                    <el-form-item :label="t('article.tags')" prop="tags">
                        <el-select
                            :model-value="form.tags"
                            multiple
                            clearable
                            filterable
                            allow-create
                            default-first-option
                            :reserve-keyword="false"
                            :multiple-limit="100"
                            :placeholder="t('article.tagPlaceholder')"
                            @compositionstart.capture="composingTag = true"
                            @compositionend.capture="composingTag = false"
                            @keydown.enter.capture="confirmTypedTag"
                            @update:model-value="form.tags = normalizeArticleTags($event, tags)"
                        >
                            <el-option v-for="entry in tags" :key="entry.id" :value="entry.id" :label="entry.retained ? t('article.disabledSelection', { name: entry.name }) : entry.name" />
                        </el-select>
                    </el-form-item>
                    <el-form-item :label="t('article.summary')">
                        <el-input ref="summaryInput" v-model="form.summary" maxlength="1000" type="textarea" :rows="2" />
                        <el-button v-if="!form.summary.trim() && form.content.trim()" link type="primary" :disabled="isSubmitting" @click="fillSummary">
                            {{ t('article.extractSummary') }}
                        </el-button>
                    </el-form-item>
                    <el-form-item :label="t('article.visibility')">
                        <el-radio-group :model-value="form.visibility" @update:model-value="setVisibility">
                            <el-radio-button v-for="scope in ArticleScope" :key="scope" :value="scope">{{ t(`article.scope.${enumKey(ArticleScope, scope)}`) }}</el-radio-button>
                        </el-radio-group>
                        <p class="field-hint">
                            {{ t({ [ArticleScope.public]: 'article.readerScope', [ArticleScope.department]: 'article.departmentScope', [ArticleScope.selected]: 'article.selectedScope' }[form.visibility]) }}
                        </p>
                    </el-form-item>
                    <el-form-item v-if="form.visibility === ArticleScope.selected" :label="t('article.readers')" prop="reader_dept_ids">
                        <el-select v-model="form.reader_dept_ids" multiple filterable>
                            <el-option v-for="dept in departments.reader_departments" :key="dept.id" :value="dept.id" :label="dept.name" />
                        </el-select>
                        <p v-if="retainsEmptyReaders" class="field-hint">{{ t('article.noReaderDepartments') }}</p>
                    </el-form-item>
                    <el-form-item :label="t('article.attachments')">
                        <ArticleFiles v-model="files" @insert="insert" />
                    </el-form-item>
                </el-form>
                <template #footer>
                    <el-button :disabled="isSubmitting" @click="settingsOpen = false">{{ t('article.continueWriting') }}</el-button>
                    <el-button type="primary" :loading="isSubmitting" :disabled="pastingImages || conflict" @click="save">{{ t(publication?.confirm ?? 'article.confirmSaveDraft') }}</el-button>
                </template>
            </el-dialog>
        </template>
    </section>
</template>

<style scoped lang="scss">
.article-writer {
    width: 100%;
    max-width: 1320px;
    min-height: 320px;
    margin: 0 auto;
}
.writer-wide {
    max-width: 1580px;
    --article-page-width: 1120px;
}
.writer-header,
.writer-heading,
.writer-actions,
.panel-heading,
.panel-heading h2 {
    display: flex;
    align-items: center;
}
.writer-header {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--xl-space-3);
    margin-bottom: var(--xl-space-4);
}
.writer-heading,
.writer-actions {
    gap: var(--xl-space-2);
}
.writer-actions .el-button {
    margin: 0;
}
.writer-header h1,
.panel-heading h2 {
    margin: 0;
    font-size: var(--xl-font-xl);
    font-weight: 600;
    line-height: 1.4;
    color: var(--el-text-color-primary);
}
.writer-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: var(--xl-space-4);
}
.writer-layout.has-panel {
    grid-template-columns: minmax(0, 1fr) clamp(230px, 20vw, 296px);
}
.writing-surface,
.writer-panel {
    min-width: 0;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--xl-radius-lg);
    background: var(--el-bg-color);
}
.writing-surface {
    grid-column: 1;
    grid-row: 1;
    overflow: clip;
}
.writer-panel {
    grid-column: 2;
    grid-row: 1;
    position: sticky;
    inset-block-start: 16px;
    max-height: min(74dvh, 800px);
    overflow: auto;
}
.writer-panel.has-outline,
.writer-outline {
    display: flex;
    flex-direction: column;
}
.writer-panel.has-outline {
    overflow: hidden;
}
.writer-outline {
    min-height: 0;
}
.writer-outline .panel-heading {
    flex-shrink: 0;
}
.panel-heading {
    justify-content: space-between;
    gap: 12px;
    min-height: 50px;
    padding-inline: 14px 8px;
    border-bottom: 1px solid var(--el-border-color-lighter);
}
.panel-heading h2 {
    gap: var(--xl-space-2);
    font-size: var(--xl-font-lg);
}
.panel-heading h2 .el-icon {
    color: var(--el-color-primary);
}
.outline-items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    margin: 0;
    padding: 8px;
    list-style: none;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
}
.outline-items button {
    display: block;
    box-sizing: border-box;
    width: 100%;
    padding: 8px 12px;
    border: 0;
    border-radius: var(--el-border-radius-base);
    background: transparent;
    color: var(--el-text-color-regular);
    font: inherit;
    text-align: start;
    line-height: 1.5;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
}
.outline-items button:hover,
.outline-items button:focus-visible {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}
.outline-items button[aria-current='location'] {
    background: var(--el-color-primary-light-8);
    color: var(--el-color-primary);
    font-weight: 600;
}
.outline-empty {
    margin: 0;
    padding: 18px 16px 20px;
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
    line-height: 1.6;
}
.article-title-input {
    display: block;
    box-sizing: border-box;
    width: 100%;
    padding: 0 0 16px;
    border: 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
    border-radius: 0;
    outline: none;
    background: transparent;
    font: inherit;
    font-size: clamp(26px, 3vw, 36px);
    font-weight: 650;
    line-height: 1.4;
    color: var(--el-text-color-primary);
}
.article-title-input::placeholder {
    color: var(--el-text-color-secondary);
}
.article-title-input:focus-visible {
    border-color: var(--el-color-primary);
}
.settings-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--xl-space-4);
}
.settings-form {
    max-height: calc(100dvh - 170px);
    overflow-y: auto;
    padding: 2px 4px 2px 1px;
}
.settings-form .el-form-item:last-child {
    margin-bottom: 0;
}
.settings-row .el-form-item:last-child {
    margin-bottom: 18px;
}
.field-hint {
    margin: 6px 0 0;
    width: 100%;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    line-height: 1.6;
}
.el-alert {
    margin-bottom: var(--xl-space-3);
}
@media (min-width: 1180px) {
    .article-writer:not(.writer-wide) {
        width: calc(100% - 48px);
    }
}
@media (max-width: 1170px) {
    .writer-layout.has-panel {
        grid-template-columns: minmax(0, 1fr);
    }
    .writer-layout.has-panel .writing-surface {
        grid-row: 2;
    }
    .writer-panel {
        grid-column: 1;
        position: static;
        max-height: min(46dvh, 510px);
    }
}
@media (max-width: 620px) {
    .writer-header {
        align-items: flex-start;
        gap: 8px;
    }
    .writer-heading {
        gap: 4px;
    }
    .writer-actions {
        flex-wrap: wrap;
        gap: 6px;
        margin-left: auto;
    }
    .writer-actions .el-button {
        padding-inline: 9px;
    }
    .wide-toggle {
        display: none;
    }
    .settings-row {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
    }
}
</style>
