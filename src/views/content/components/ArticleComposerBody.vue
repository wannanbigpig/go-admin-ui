<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Back, Picture, View } from '@element-plus/icons-vue'
import FilePicker, { type FilePickerValue } from '@/components/filePicker/index.vue'
import { usePermission } from '@/composables/usePermission'
import { ARTICLE_ATTACHMENT_LIMIT, ArticleEditorMode, type ArticleAttachment, type ArticleEditorType } from '@/api/article'
import { imageReference, isArticleImage } from '@/modules/article/markdown'
import type { ArticleTextStyle, RichFormat, RichToolbarState, mountRichArticle } from '@/modules/article/richText'
import { createArticleImagePaste } from '@/modules/article/pasteImages'
import { measureSourceOffsets, sourceHeadingOffsets } from '@/modules/article/outlineSource'
import ArticleBody from './ArticleBody.vue'
import ArticleMarkdownToolbar from './ArticleMarkdownToolbar.vue'
import ArticleRichToolbar from './ArticleRichToolbar.vue'

const model = defineModel<string>({ required: true })
const preview = defineModel<boolean>('preview', { default: false })
const pastingImages = defineModel<boolean>('pastingImages', { default: false })
const attachments = defineModel<ArticleAttachment[]>('attachments', { required: true })
const editorType = defineModel<ArticleEditorType>('editorType', { required: true })
const currentHeading = defineModel<number>('currentHeading')
const props = defineProps<{ typeChangeDisabled: boolean; outlineLines: readonly number[]; loadFile: (uuid: string, signal: AbortSignal) => Promise<Blob> }>()
const { t } = useI18n()
const { checkPermission } = usePermission()
const canPickImage = computed(() => checkPermission('file:list', true))
const composerHost = ref<HTMLElement>()
const toolbarHost = ref<HTMLElement>()
const sourceInput = ref<HTMLTextAreaElement>()
const livePreview = ref<HTMLElement>()
const previewPage = ref<HTMLElement>()
const richHost = ref<HTMLElement>()
type EditorView = 'markdown' | 'source' | 'compare' | 'rich'
const isRich = computed(() => editorType.value === ArticleEditorMode.rich)
const view = ref<EditorView>(isRich.value ? 'rich' : 'markdown')
const isSource = computed(() => view.value === 'source' || view.value === 'compare')
const editorLoading = ref(true)
const switchingType = ref(false)
const typeControlKey = ref(0)
const blockHost = shallowRef<HTMLElement>()
const blockInput = ref<HTMLTextAreaElement>()
const blockSource = ref('')
const blockError = ref('')
const editorBusy = computed(() => editorLoading.value || Boolean(blockHost.value) || pastingImages.value)
const richToolbar = ref<RichToolbarState>()
const hasBody = computed(() => Boolean(model.value.trim()))
const bodyLength = computed(() => Array.from(model.value).length.toLocaleString())
let rich: ReturnType<typeof mountRichArticle> | undefined
let paste: ReturnType<typeof createArticleImagePaste> | undefined
let currentMarkdown = ''
let applyingBlock = false
let generation = 0
let mounted = true
let outlineFrame = 0
let followsLivePreview = false
let clickedScrollPositions: Map<Element, number> | undefined
let sourceLayout: { input: HTMLTextAreaElement; width: number; value: string; lines: readonly number[]; offsets: number[]; tops: number[] } | undefined
const outlineHeadingSelector = 'h1,h2,h3,h4,h5,h6'

async function editLink() {
    const target = rich
    if (!target) return
    const current = target.getLink()
    try {
        const { value } = await ElMessageBox.prompt(t('articleComposer.linkHint'), t('articleComposer.link'), {
            inputValue: current.href,
            inputPlaceholder: 'https://',
            confirmButtonText: t('common.actions.confirm'),
        })
        if (rich !== target) return
        const url = value.trim()
        if (!url && current.href) {
            target.unsetLink()
        } else if (!target.setLink(url)) {
            ElMessage.warning(t('articleComposer.linkInvalid'))
        }
    } catch {
        // Closing the dialog preserves the edit selection and link.
    }
}

function setTextStyle(value: ArticleTextStyle) {
    if (isSource.value) {
        const prefix = value === 'paragraph' ? '' : '#'.repeat(value) + ' '
        formatSourceLines((line) => prefix + line.replace(/^ {0,3}#{1,6}(?:\s+|$)/u, ''))
    } else {
        rich?.setTextStyle(value)
    }
}

async function togglePreview() {
    preview.value = !preview.value
    if (!preview.value) {
        await nextTick()
        focus()
    }
}

function imageView(src: string, alt: string) {
    const dom = document.createElement('span')
    dom.className = 'article-editor-image'
    dom.contentEditable = 'false'
    const uuid = src.startsWith('attachment:') ? src.slice('attachment:'.length) : ''
    const stop = watch(
        () => (uuid && attachments.value.some((file) => file.uuid === uuid && isArticleImage(file.mime_type)) ? props.loadFile : null),
        async (load, _, onCleanup) => {
            dom.textContent = alt
            if (!load) return
            const controller = new AbortController()
            let url: string | undefined
            onCleanup(() => {
                controller.abort()
                if (url) URL.revokeObjectURL(url)
            })
            try {
                const blob = await load(uuid, controller.signal)
                if (controller.signal.aborted || !isArticleImage(blob.type)) return
                url = URL.createObjectURL(blob)
                const image = document.createElement('img')
                image.src = url
                image.alt = alt
                dom.replaceChildren(image)
            } catch {
                // Keep the alternative text when access is revoked or the attachment is unavailable.
            }
        },
        { immediate: true }
    )
    return { dom, destroy: stop }
}

function destroyCanvas() {
    generation++
    blockHost.value = undefined
    paste?.destroy()
    paste = undefined
    rich?.destroy()
    rich = undefined
    richToolbar.value = undefined
}

function resizeMarkdownBlock() {
    const input = blockInput.value
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
}

function openMarkdownBlock(source: string, offset: number, host: HTMLElement) {
    blockSource.value = source
    blockError.value = ''
    blockHost.value = host
    void nextTick(() => {
        if (blockHost.value !== host) return
        resizeMarkdownBlock()
        blockInput.value?.focus()
        blockInput.value?.setSelectionRange(offset, offset)
    })
}

function cancelMarkdownBlock() {
    blockHost.value = undefined
    rich?.cancelMarkdownBlock()
}

function applyMarkdownBlock() {
    if (!blockHost.value || applyingBlock) return true
    applyingBlock = true
    try {
        const result = rich?.replaceMarkdownBlock(blockSource.value) ?? 'stale'
        if (result === 'applied') {
            blockHost.value = undefined
            return true
        }
        blockError.value = t(`articleComposer.blockError.${result}`)
        return false
    } finally {
        applyingBlock = false
    }
}

function updateMarkdownBlock() {
    blockError.value = ''
    resizeMarkdownBlock()
}

function handleMarkdownBlockKey(event: KeyboardEvent) {
    if (event.isComposing) return
    if (event.key === 'Escape') {
        event.preventDefault()
        cancelMarkdownBlock()
        void nextTick(focus)
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        if (applyMarkdownBlock()) void nextTick(focus)
    }
}

async function showEditor(next: EditorView, focusAfter = true) {
    if (pastingImages.value && next !== view.value) return
    if (next === 'source' || next === 'compare') {
        destroyCanvas()
        editorLoading.value = false
        view.value = next
    } else if (rich) {
        view.value = next
        rich.refreshMarkdownMarkers()
    } else {
        const token = ++generation
        view.value = next
        editorLoading.value = true
        try {
            const { mountRichArticle } = await import('@/modules/article/richText')
            if (token !== generation || !richHost.value) return
            const imagePaste = createArticleImagePaste({
                allowed: () => checkPermission('article:create', true) || checkPermission('article:update', true),
                remainingAttachments: () => ARTICLE_ATTACHMENT_LIMIT - attachments.value.length,
                hasAttachment: (uuid) => attachments.value.some((item) => item.uuid === uuid),
                onAttachment: addAttachment,
                onBusyChange: (busy) => (pastingImages.value = busy),
                onNotice: (cause) => ElMessage.warning(t(`articleComposer.pasteNotice.${cause}`)),
                pendingLabel: () => t('articleComposer.pasteUploading'),
            })
            paste = imagePaste
            currentMarkdown = model.value
            rich = mountRichArticle(richHost.value, model.value, {
                label: t('article.content'),
                editMarkdownLabel: t('articleComposer.editMarkdownBlock'),
                canEditMarkdownBlock: () => !editorBusy.value && !switchingType.value && !preview.value && !props.typeChangeDisabled,
                onEditMarkdownBlock: openMarkdownBlock,
                image: imageView,
                editorProps: imagePaste.editorProps,
                isMarkdownVisual: () => view.value === 'markdown',
                onDocumentTransaction: imagePaste.reconcile,
                tooLong: () => ElMessage.warning(t('articleComposer.tooLong')),
                toolbar(state) {
                    richToolbar.value = state
                },
                change(markdown) {
                    currentMarkdown = markdown
                    model.value = markdown
                },
            })
            if (!rich) {
                destroyCanvas()
                view.value = 'source'
                ElMessage.warning(t('articleComposer.sourceOnly'))
            }
        } catch {
            if (token !== generation) return
            destroyCanvas()
            view.value = 'source'
            ElMessage.warning(t('articleComposer.editorUnavailable'))
        } finally {
            if (token === generation || isSource.value) editorLoading.value = false
        }
    }
    if (focusAfter) {
        await nextTick()
        focus()
    }
}

async function switchType(value: unknown) {
    if ((value !== ArticleEditorMode.markdown && value !== ArticleEditorMode.rich) || value === editorType.value) return
    if (props.typeChangeDisabled || switchingType.value || pastingImages.value) return
    if (!applyMarkdownBlock()) {
        typeControlKey.value++
        return
    }
    switchingType.value = true
    try {
        const target = value === ArticleEditorMode.rich ? t('articleComposer.rich') : 'Markdown'
        await ElMessageBox.confirm(t('articleComposer.switchTypeHint', { target }), t('articleComposer.switchType'), {
            confirmButtonText: t('articleComposer.confirmSwitchType'),
            cancelButtonText: t('common.actions.cancel'),
            type: 'warning',
        })
        if (mounted) editorType.value = value
    } catch {
        // 重新同步原生按钮的选中状态。
        typeControlKey.value++
    } finally {
        switchingType.value = false
    }
}

function showMarkdownView(next: 'markdown' | 'source' | 'compare' | 'preview') {
    if (pastingImages.value || !applyMarkdownBlock()) return
    preview.value = next === 'preview'
    if (next !== 'preview') void showEditor(next)
}
watch(isRich, (selected) => {
    preview.value = false
    void showEditor(selected ? 'rich' : 'markdown')
})
watch(model, (source) => {
    // Applying a suggestion or reloading a revision replaces the in-memory visual document.
    if (rich && source !== currentMarkdown) {
        destroyCanvas()
        void showEditor(view.value, false)
    }
})
onMounted(() => {
    void showEditor(view.value, false)
    window.addEventListener('scroll', onOutlineScroll, { capture: true, passive: true })
    window.addEventListener('resize', scheduleOutlineUpdate)
})
onBeforeUnmount(() => {
    mounted = false
    window.removeEventListener('scroll', onOutlineScroll, true)
    window.removeEventListener('resize', scheduleOutlineUpdate)
    cancelAnimationFrame(outlineFrame)
    destroyCanvas()
})

function replaceSource(start: number, end: number, text: string, selectionStart: number, selectionEnd = selectionStart) {
    const next = model.value.slice(0, start) + text + model.value.slice(end)
    if (Array.from(next).length > 100000) {
        ElMessage.warning(t('articleComposer.tooLong'))
        return
    }
    model.value = next
    void nextTick(() => {
        sourceInput.value?.focus()
        sourceInput.value?.setSelectionRange(selectionStart, selectionEnd)
    })
}
function formatSourceLines(apply: (line: string, index: number) => string) {
    const input = sourceInput.value
    if (!input) return
    const { selectionStart, selectionEnd } = input
    const source = model.value
    const firstLine = selectionStart > 0 ? source.lastIndexOf('\n', selectionStart - 1) + 1 : 0
    const lastLine = source.indexOf('\n', Math.max(selectionStart, selectionEnd - 1))
    const end = lastLine < 0 ? source.length : lastLine
    const lines = source.slice(firstLine, end).split('\n')
    const replacement = lines.map((line, index) => (line || lines.length === 1 ? apply(line, index) : '')).join('\n')
    replaceSource(firstLine, end, replacement, firstLine + replacement.length)
}

function formatSource(action: RichFormat) {
    const input = sourceInput.value
    if (!input) return
    const { selectionStart: start, selectionEnd: end } = input
    const selection = model.value.slice(start, end)
    if (action === 'heading') {
        setTextStyle(2)
    } else if (action === 'list' || action === 'orderedList' || action === 'quote') {
        formatSourceLines((line, index) => (action === 'orderedList' ? index + 1 + '. ' : action === 'list' ? '- ' : '> ') + line)
    } else if (action === 'horizontalRule') {
        const divider = '\n\n---\n\n'
        replaceSource(end, end, divider, end + divider.length)
    } else if (action === 'codeBlock') {
        const fence = backtickDelimiter(selection, 3)
        const opening = '\n\n' + fence + '\n'
        replaceSource(start, end, opening + selection + '\n' + fence + '\n\n', start + opening.length, end + opening.length)
    } else {
        const marker = { bold: '**', italic: '*', strike: '~~', code: backtickDelimiter(selection, 1) }[action]
        const padding = action === 'code' && /^`|`$/u.test(selection) ? ' ' : ''
        replaceSource(start, end, marker + padding + selection + padding + marker, start + marker.length + padding.length, end + marker.length + padding.length)
    }
}

function backtickDelimiter(selection: string, minimum: number) {
    const runs = selection.match(/`+/gu) ?? []
    return '`'.repeat(runs.reduce((length, run) => Math.max(length, run.length + 1), minimum))
}

function format(action: RichFormat) {
    if (isSource.value) formatSource(action)
    else rich?.format(action)
}
function addAttachment(file: ArticleAttachment) {
    if (attachments.value.some((entry) => entry.uuid === file.uuid)) return true
    if (attachments.value.length >= ARTICLE_ATTACHMENT_LIMIT) {
        ElMessage.warning(t('article.attachmentLimit', { max: ARTICLE_ATTACHMENT_LIMIT }))
        return false
    }
    attachments.value = [...attachments.value, file]
    return true
}
function insertImage(file: ArticleAttachment) {
    if (!isArticleImage(file.mime_type)) {
        ElMessage.warning(t('articleComposer.imageType'))
        return
    }
    if (!addAttachment(file)) return
    if (rich) {
        rich.insertImage(file.uuid, file.name)
    } else {
        const input = sourceInput.value
        if (!input) return
        const reference = imageReference(file.name, file.uuid)
        const start = input.selectionStart
        replaceSource(start, input.selectionEnd, reference, start + reference.length)
    }
}
function selectImage(file: FilePickerValue | FilePickerValue[] | null) {
    if (!file || Array.isArray(file) || !file.uuid) return
    insertImage({ uuid: file.uuid, name: file.origin_name || file.uuid, size: file.size || 0, mime_type: file.mime_type || '' })
}
function focus() {
    if (rich) rich.focus()
    else sourceInput.value?.focus()
}
function sourceHeadingLayout(input: HTMLTextAreaElement) {
    const { clientWidth: width, value } = input
    const lines = props.outlineLines
    if (sourceLayout?.input === input && sourceLayout.width === width && sourceLayout.value === value && sourceLayout.lines === lines) return sourceLayout
    const offsets = sourceHeadingOffsets(value, lines)
    const tops = measureSourceOffsets(input, offsets)
    sourceLayout = { input, width, value, lines, offsets, tops }
    return sourceLayout
}

function pageScrollElement() {
    return composerHost.value?.closest('.xl-main') ?? document.scrollingElement
}

function renderedOutlineHeadings() {
    if (preview.value) return previewPage.value?.querySelector('.article-body')?.querySelectorAll(outlineHeadingSelector)
    if (view.value === 'compare') return livePreview.value?.querySelectorAll(outlineHeadingSelector)
    return richHost.value?.querySelectorAll(outlineHeadingSelector)
}

function scrollReachedEnd(element: Element) {
    return element.scrollTop > 0 && element.scrollHeight - element.clientHeight - element.scrollTop <= 1
}

function readingOffset(height: number) {
    return Math.min(96, height / 4)
}

function syncCurrentHeading() {
    if (!props.outlineLines.length) {
        currentHeading.value = undefined
        return
    }
    const input = sourceInput.value
    if (!preview.value && isSource.value && !followsLivePreview && input) {
        const { tops } = sourceHeadingLayout(input)
        const index = tops.findLastIndex((top) => top <= input.scrollTop + readingOffset(input.clientHeight))
        currentHeading.value = scrollReachedEnd(input) ? tops.length - 1 : Math.max(0, index)
        return
    }
    if (blockHost.value) return
    const headings = renderedOutlineHeadings()
    const comparePane = !preview.value && view.value === 'compare' ? livePreview.value : undefined
    const scrollElement = comparePane ?? pageScrollElement()
    if (!scrollElement || !headings?.length) return
    const viewportTop = scrollElement === document.scrollingElement ? 0 : scrollElement.getBoundingClientRect().top
    const toolbarBottom = !comparePane && !preview.value ? (toolbarHost.value?.getBoundingClientRect().bottom ?? viewportTop) : viewportTop
    const readingLine = Math.max(0, viewportTop, toolbarBottom) + readingOffset(scrollElement.clientHeight)
    const index = Array.from(headings).findLastIndex((heading) => heading.getBoundingClientRect().top <= readingLine)
    const last = Math.min(headings.length, props.outlineLines.length) - 1
    currentHeading.value = scrollReachedEnd(scrollElement) ? last : Math.min(last, Math.max(0, index))
}

function scheduleOutlineUpdate() {
    if (!props.outlineLines.length || outlineFrame) return
    outlineFrame = requestAnimationFrame(() => {
        outlineFrame = 0
        syncCurrentHeading()
    })
}

function onOutlineScroll(event: Event) {
    if (!props.outlineLines.length) return
    const scrollElement = event.target === document ? document.scrollingElement : event.target
    if (!(scrollElement instanceof Element)) return
    if (scrollElement === sourceInput.value) followsLivePreview = false
    else if (scrollElement === livePreview.value) followsLivePreview = true
    else if (scrollElement !== pageScrollElement() || (!preview.value && isSource.value)) return
    if (clickedScrollPositions?.get(scrollElement) === scrollElement.scrollTop) return
    clickedScrollPositions = undefined
    scheduleOutlineUpdate()
}

watch(
    [() => props.outlineLines, view, preview, editorLoading, blockHost],
    () => {
        followsLivePreview = false
        clickedScrollPositions = undefined
        if (!props.outlineLines.length) currentHeading.value = undefined
        else scheduleOutlineUpdate()
    },
    { flush: 'post' }
)

function focusHeading(index: number) {
    if (props.outlineLines[index] === undefined || !applyMarkdownBlock()) return
    cancelAnimationFrame(outlineFrame)
    outlineFrame = 0
    currentHeading.value = index
    const input = sourceInput.value
    if (!preview.value && isSource.value && input) {
        const { offsets, tops } = sourceHeadingLayout(input)
        input.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        input.focus({ preventScroll: true })
        input.setSelectionRange(offsets[index], offsets[index])
        input.scrollTop = Math.max(0, tops[index] - input.clientHeight / 3)
        const pane = livePreview.value
        const target = view.value === 'compare' ? renderedOutlineHeadings()?.[index] : undefined
        if (pane && target) pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - pane.clientHeight / 3
    } else {
        renderedOutlineHeadings()?.[index]?.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
    // Keep the clicked heading active through its own scroll events, including near the bottom.
    clickedScrollPositions = new Map()
    for (const element of [pageScrollElement(), input, livePreview.value]) {
        if (element) clickedScrollPositions.set(element, element.scrollTop)
    }
}
const hasPendingMarkdownBlock = computed(() => Boolean(blockHost.value && rich?.hasMarkdownBlockChange(blockSource.value)))
defineExpose({ insertImage, focus, focusHeading, applyMarkdownBlock, hasPendingMarkdownBlock })
</script>
<template>
    <section ref="composerHost" class="composer-body">
        <div class="composer-bar">
            <el-radio-group
                :key="typeControlKey"
                :disabled="typeChangeDisabled || pastingImages || switchingType"
                :model-value="editorType"
                :aria-label="t('articleComposer.mode')"
                size="small"
                @update:model-value="switchType"
            >
                <el-radio-button :value="ArticleEditorMode.markdown">Markdown</el-radio-button>
                <el-radio-button :value="ArticleEditorMode.rich">{{ t('articleComposer.rich') }}</el-radio-button>
            </el-radio-group>
            <div v-if="!isRich" class="composer-views" role="group" :aria-label="t('articleComposer.markdownViews')">
                <el-button text size="small" :aria-pressed="!preview && view === 'markdown'" :disabled="pastingImages" @click="showMarkdownView('markdown')">
                    {{ t('articleComposer.visualEdit') }}
                </el-button>
                <el-button text size="small" :aria-pressed="!preview && view === 'source'" :disabled="pastingImages" @click="showMarkdownView('source')">
                    {{ t('articleComposer.showSource') }}
                </el-button>
                <el-button text size="small" :aria-pressed="!preview && view === 'compare'" :disabled="pastingImages" @click="showMarkdownView('compare')">
                    {{ t('articleComposer.compare') }}
                </el-button>
                <el-button text size="small" :icon="View" :aria-pressed="preview" :disabled="pastingImages" @click="showMarkdownView('preview')">
                    {{ t('article.preview') }}
                </el-button>
            </div>
            <div class="composer-actions">
                <el-button v-if="isRich" text size="small" :icon="preview ? Back : View" :aria-pressed="preview" :disabled="pastingImages" @click="togglePreview">
                    {{ t(preview ? 'articleComposer.backToEditor' : 'article.preview') }}
                </el-button>
                <el-button v-if="isRich && isSource && !preview" text size="small" :disabled="pastingImages" @click="showEditor('rich')">
                    {{ t('articleComposer.visualEdit') }}
                </el-button>
                <slot name="workspace-actions" />
            </div>
        </div>
        <div v-show="!preview" class="document-edit" :aria-busy="editorLoading || pastingImages">
            <div ref="toolbarHost" class="editor-toolbar rich-toolbar" :class="{ 'markdown-toolbar': !isRich }" role="group" :aria-label="t(isRich ? 'articleComposer.tools' : 'articleComposer.markdownTools')">
                <ArticleMarkdownToolbar
                    v-if="!isRich"
                    :state="richToolbar"
                    :loading="editorBusy"
                    :source="isSource"
                    @format="format"
                    @text-style="setTextStyle"
                    @link="editLink"
                    @insert-table="rich?.insertTable()"
                />
                <ArticleRichToolbar
                    v-else
                    :state="richToolbar"
                    :loading="editorBusy || isSource"
                    @command="rich?.[$event]()"
                    @format="format"
                    @text-style="setTextStyle"
                    @link="editLink"
                    @insert-table="rich?.insertTable()"
                    @table="rich?.table($event)"
                />
                <FilePicker v-if="canPickImage" :model-value="null" article-attachable accept="image/png,image/jpeg,image/webp,image/gif,image/avif" @change="selectImage">
                    <template #trigger="{ open }">
                        <button
                            type="button"
                            class="article-toolbar-button"
                            :aria-label="t('articleComposer.image')"
                            :title="t('articleComposer.image')"
                            :disabled="editorBusy"
                            @mousedown.prevent
                            @click="open"
                        >
                            <Picture aria-hidden="true" />
                            <span v-if="isRich">{{ t('articleComposer.image') }}</span>
                        </button>
                    </template>
                </FilePicker>
                <span v-if="pastingImages" class="upload-status" role="status">{{ t('articleComposer.pasteUploading') }}</span>
            </div>
            <div class="editor-stage" :class="{ 'is-source': isSource }">
                <div class="editor-paper">
                    <div class="document-title" :class="{ 'markdown-title': isSource }">
                        <slot name="title" />
                    </div>
                    <div v-if="isSource" class="markdown-editor" :class="{ 'has-live-preview': view === 'compare' }">
                        <section class="source-pane" :aria-label="t('articleComposer.sourceLabel')">
                            <div class="pane-header">
                                <h2>{{ t('articleComposer.sourceLabel') }}</h2>
                            </div>
                            <textarea ref="sourceInput" v-model="model" maxlength="100000" class="source-input" :aria-label="t('article.content')" :placeholder="t('articleComposer.sourceHint')" spellcheck="false" />
                        </section>
                        <section v-if="view === 'compare' && !preview" class="live-pane" :aria-label="t('articleComposer.livePreview')">
                            <div class="pane-header">
                                <h2>{{ t('articleComposer.livePreview') }}</h2>
                            </div>
                            <div ref="livePreview" class="live-document">
                                <ArticleBody v-if="hasBody" :content="model" :attachments="attachments" :load-file="props.loadFile" />
                                <p v-else>{{ t('article.noContent') }}</p>
                            </div>
                        </section>
                    </div>
                    <div v-show="!isSource" class="rich-page">
                        <span v-if="!hasBody && !editorLoading" class="rich-placeholder" aria-hidden="true">{{ t(isRich ? 'articleComposer.richHint' : 'articleComposer.visualHint') }}</span>
                        <div ref="richHost" class="rich-input"></div>
                    </div>
                </div>
            </div>
        </div>
        <div v-if="preview" class="editor-stage">
            <div ref="previewPage" class="editor-paper preview-page"><slot name="preview" /></div>
        </div>
        <footer class="composer-footer">{{ t('article.bodyLength', { count: bodyLength }) }}</footer>
        <Teleport v-if="blockHost" :to="blockHost">
            <div class="markdown-block-editor">
                <textarea
                    ref="blockInput"
                    v-model="blockSource"
                    class="markdown-block-input"
                    rows="1"
                    maxlength="100000"
                    spellcheck="false"
                    :aria-label="t('articleComposer.editMarkdownBlock')"
                    :aria-invalid="Boolean(blockError)"
                    @input="updateMarkdownBlock"
                    @keydown.stop="handleMarkdownBlockKey"
                    @blur="applyMarkdownBlock"
                />
                <span v-if="blockError" class="markdown-block-error" role="alert">{{ blockError }}</span>
            </div>
        </Teleport>
    </section>
</template>
<style scoped lang="scss">
.composer-body {
    --composer-height: clamp(320px, 52dvh, 670px);
    --editor-page-width: var(--article-page-width, 900px);
    min-width: 0;
}
.composer-bar,
.composer-actions,
.composer-views,
.pane-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
}
.composer-bar {
    justify-content: space-between;
    gap: 8px 16px;
    padding: 10px clamp(12px, 2.5vw, 28px);
    border-bottom: 1px solid var(--el-border-color-light);
}
.composer-actions,
.composer-views {
    gap: 4px;
}
.composer-views {
    margin-inline-end: auto;
}
.composer-views .el-button[aria-pressed='true'] {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}
.composer-actions .el-button,
.composer-views .el-button {
    margin-left: 0;
}
.editor-toolbar {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: 40px;
    padding: 6px clamp(12px, 2vw, 24px);
    background: var(--el-fill-color-lighter);
    border-bottom: 1px solid var(--el-border-color-light);
}
.rich-toolbar {
    position: sticky;
    z-index: 2;
    inset-block-start: 0;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--el-border-color-darker) transparent;
}
.rich-toolbar :deep(.article-toolbar-button) {
    display: inline-grid;
    flex: none;
    justify-items: center;
    align-content: center;
    gap: 4px;
    min-width: 44px;
    min-height: 45px;
    padding: 4px 7px;
    border: 1px solid transparent;
    border-radius: 6px;
    color: var(--el-text-color-regular);
    background: transparent;
    font: inherit;
    font-size: 11px;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
}
.rich-toolbar :deep(.article-toolbar-button svg) {
    width: 16px;
    height: 16px;
}
.rich-toolbar :deep(.article-toolbar-button:hover:not(:disabled)) {
    background: var(--el-fill-color);
    color: var(--el-text-color-primary);
}
.rich-toolbar :deep(.article-toolbar-button[aria-pressed='true']) {
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}
.rich-toolbar :deep(.article-toolbar-button:focus-visible) {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
}
.rich-toolbar :deep(.article-toolbar-button:disabled) {
    color: var(--el-text-color-disabled);
    cursor: not-allowed;
}
.rich-toolbar:not(.markdown-toolbar) {
    padding-inline: clamp(8px, 1.2vw, 16px);
}
.rich-toolbar:not(.markdown-toolbar) :deep(.article-toolbar-button) {
    min-width: 40px;
    padding-inline: 4px;
}
.markdown-toolbar {
    background: var(--el-bg-color);
}
.markdown-toolbar :deep(.file-picker > .article-toolbar-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 32px;
    min-height: 34px;
    padding: 0 6px;
}
.upload-status {
    flex: none;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
}
.editor-stage {
    padding: 20px clamp(12px, 2.5vw, 30px);
    background: var(--el-bg-color-page);
}
.editor-paper {
    width: min(100%, var(--editor-page-width));
    margin-inline: auto;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
    background: var(--el-bg-color);
}
.editor-stage.is-source {
    padding: 0;
}
.is-source .editor-paper {
    width: 100%;
    border: 0;
    border-radius: 0;
}
.document-title,
.rich-page,
.preview-page {
    box-sizing: border-box;
    width: min(100%, var(--editor-page-width));
    margin-inline: auto;
    padding-inline: clamp(20px, 4.2vw, 56px);
}
.document-title {
    padding-top: clamp(24px, 4vw, 48px);
}
.markdown-title {
    width: 100%;
    padding: 22px clamp(16px, 2.5vw, 28px) 14px;
}
.markdown-title :slotted(.article-title-input) {
    border-bottom: 0;
    padding-bottom: 0;
    font-size: clamp(23px, 3vw, 29px);
}
.markdown-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    border-top: 1px solid var(--el-border-color-lighter);
}
.source-pane,
.live-pane {
    min-width: 0;
    display: flex;
    flex-direction: column;
}
.source-pane {
    background: var(--el-fill-color-lighter);
}
.live-pane {
    border-block-start: 1px solid var(--el-border-color-light);
}
@media (min-width: 1080px) {
    .has-live-preview {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .live-pane {
        border-block-start: 0;
        border-inline-start: 1px solid var(--el-border-color-light);
    }
}
.pane-header {
    justify-content: space-between;
    gap: 2px 8px;
    min-height: 40px;
    padding: 4px clamp(12px, 2vw, 24px);
    border-bottom: 1px solid var(--el-border-color-lighter);
}
.pane-header h2 {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
    font-weight: 600;
}
.source-input,
.live-document {
    box-sizing: border-box;
    height: var(--composer-height);
    padding: 18px clamp(12px, 2vw, 24px);
}
@media (max-width: 1079px) {
    .has-live-preview .source-input,
    .has-live-preview .live-document {
        height: clamp(180px, 36dvh, 420px);
    }
}
.source-input {
    display: block;
    width: 100%;
    resize: none;
    border: 0;
    border-radius: 0;
    outline: none;
    color: var(--el-text-color-primary);
    background: transparent;
    font:
        14px/1.8 ui-monospace,
        SFMono-Regular,
        Consolas,
        'Liberation Mono',
        monospace;
    overflow-wrap: break-word;
    tab-size: 4;
}
.source-input:focus-visible {
    box-shadow: inset 0 0 0 1px var(--el-color-primary-light-5);
}
.source-input::placeholder,
.rich-placeholder {
    color: var(--el-text-color-placeholder);
}
.live-document {
    overflow: auto;
}
.live-document :deep(.article-body > :is(pre, table, blockquote)) {
    margin-block: 0.75em;
}
.live-document :deep(.article-body > :first-child) {
    margin-top: 0;
}
.live-document > p {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
}
.rich-page {
    position: relative;
}
.rich-placeholder {
    position: absolute;
    padding-top: 22px;
    font-size: 16px;
    pointer-events: none;
}
.rich-input {
    overflow-wrap: anywhere;
}
.rich-input :deep(.ProseMirror) {
    box-sizing: border-box;
    min-height: var(--composer-height);
    padding: 20px 0 24px;
    outline: none;
    color: var(--el-text-color-primary);
    font-size: 16px;
    line-height: 1.8;
    white-space: pre-wrap;
}
.rich-input :deep(.ProseMirror > :first-child) {
    margin-top: 0;
}
.rich-input :deep(p) {
    margin: 0 0 0.9em;
}
.rich-input :deep(:is(h1, h2, h3, h4, h5, h6)) {
    margin: 1.2em 0 0.5em;
    line-height: 1.35;
}
.rich-input :deep(:is(ul, ol)) {
    padding-inline-start: 1.6em;
}
.rich-input :deep(li p) {
    margin-block: 0.2em;
}
.rich-input :deep(.tableWrapper) {
    overflow-x: auto;
}
.rich-input :deep(table) {
    border-collapse: collapse;
}
.rich-input :deep(:is(th, td)) {
    min-width: 3em;
    border: 1px solid var(--el-border-color);
    padding: 6px 10px;
}
.rich-input :deep(th) {
    background: var(--el-fill-color-light);
}
.rich-input :deep(:is(th, td) p) {
    margin: 0;
}
.rich-input :deep(blockquote) {
    margin-inline: 0;
    padding-inline-start: 16px;
    border-inline-start: 3px solid var(--el-color-primary-light-5);
    color: var(--el-text-color-secondary);
}
.rich-input :deep(img) {
    max-width: 100%;
    max-height: 360px;
    vertical-align: middle;
}
.rich-input :deep(pre) {
    margin-block: 1em;
    overflow-x: auto;
    padding: 12px 16px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-light);
}
.rich-input :deep(a) {
    color: var(--el-color-primary);
    text-decoration: underline;
}
.rich-input :deep(.markdown-syntax-marker) {
    display: inline-block;
    padding: 0 0.15em;
    border: 0;
    border-radius: 4px;
    color: var(--el-text-color-secondary);
    background: transparent;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.82em;
    font-weight: 400;
    line-height: 1.35;
    cursor: pointer;
    user-select: none;
}
.rich-input :deep(.markdown-syntax-marker::before) {
    content: attr(data-syntax);
    white-space: pre;
}
.rich-input :deep(.markdown-syntax-marker:hover) {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}
.rich-input :deep(.markdown-syntax-block) {
    margin-inline-end: 0.2em;
}
.rich-input :deep(.markdown-syntax-divider) {
    display: block;
    width: fit-content;
}
.markdown-block-editor {
    margin-block: 0 0.9em;
}
.markdown-block-input {
    box-sizing: border-box;
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    outline: none;
    color: inherit;
    background: transparent;
    font: inherit;
    overflow: hidden;
    resize: none;
}
.markdown-block-error {
    display: block;
    color: var(--el-color-danger);
    font-size: var(--el-font-size-small);
}
.preview-page {
    min-height: var(--composer-height);
    padding-block: clamp(24px, 4vw, 48px);
}
.composer-footer {
    border-top: 1px solid var(--el-border-color-lighter);
    padding: 8px clamp(12px, 2.5vw, 28px);
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
    font-variant-numeric: tabular-nums;
    text-align: right;
}
@media (max-width: 480px) {
    .composer-bar {
        gap: 4px 8px;
    }
    .composer-actions .el-button,
    .composer-views .el-button {
        padding-inline: 5px;
    }
    .editor-stage {
        padding: 10px 8px;
    }
}
</style>
