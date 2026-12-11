<script setup lang="ts">
/// <reference types="unplugin-icons/types/vue" />
import { useI18n } from 'vue-i18n'
import BoldIcon from '~icons/lucide/bold'
import ItalicIcon from '~icons/lucide/italic'
import HeadingIcon from '~icons/lucide/heading'
import StrikeIcon from '~icons/lucide/strikethrough'
import ListIcon from '~icons/lucide/list'
import CodeIcon from '~icons/lucide/code-xml'
import QuoteIcon from '~icons/lucide/quote'
import DividerIcon from '~icons/lucide/minus'
import LinkIcon from '~icons/lucide/link'
import TableIcon from '~icons/lucide/grid-2x2'
import ChevronIcon from '~icons/lucide/chevron-down'
import type { ArticleTextStyle, RichFormat, RichToolbarState } from '@/modules/article/richText'

const props = defineProps<{ state?: RichToolbarState; loading: boolean; source?: boolean }>()
const emit = defineEmits<{
    format: [action: RichFormat]
    textStyle: [style: ArticleTextStyle]
    link: []
    insertTable: []
}>()
const { t } = useI18n()
const headingLevels = [1, 2, 3, 4, 5, 6] as const
const inlineStyles = [
    { action: 'bold', icon: BoldIcon },
    { action: 'italic', icon: ItalicIcon },
    { action: 'strike', icon: StrikeIcon },
] as const

function active(action: RichFormat | 'link') {
    return props.source ? undefined : (props.state?.formats.includes(action) ?? false)
}
</script>

<template>
    <div class="markdown-tools">
        <div class="markdown-tool-group">
            <button
                v-for="tool in inlineStyles"
                :key="tool.action"
                type="button"
                class="markdown-tool"
                :aria-label="t(`articleComposer.${tool.action}`)"
                :title="t(`articleComposer.${tool.action}`)"
                :aria-pressed="active(tool.action)"
                :disabled="loading"
                @mousedown.prevent
                @click="emit('format', tool.action)"
            >
                <component :is="tool.icon" aria-hidden="true" />
            </button>
            <el-dropdown trigger="click" :disabled="loading" @command="emit('textStyle', $event)">
                <button type="button" class="markdown-tool markdown-menu" :aria-label="t('articleComposer.textStyle')" :title="t('articleComposer.textStyle')" :disabled="loading" @mousedown.prevent>
                    <HeadingIcon aria-hidden="true" />
                    <ChevronIcon class="menu-chevron" aria-hidden="true" />
                </button>
                <template #dropdown>
                    <el-dropdown-menu>
                        <el-dropdown-item command="paragraph">{{ t('articleComposer.paragraph') }}</el-dropdown-item>
                        <el-dropdown-item v-for="level in headingLevels" :key="level" :command="level">{{ t('articleComposer.headingLevel', { level }) }}</el-dropdown-item>
                    </el-dropdown-menu>
                </template>
            </el-dropdown>
        </div>
        <div class="markdown-tool-group">
            <el-dropdown trigger="click" :disabled="loading" @command="emit('format', $event)">
                <button type="button" class="markdown-tool markdown-menu" :disabled="loading" @mousedown.prevent>
                    <ListIcon aria-hidden="true" />
                    <span>{{ t('articleComposer.listMenu') }}</span>
                    <ChevronIcon class="menu-chevron" aria-hidden="true" />
                </button>
                <template #dropdown>
                    <el-dropdown-menu>
                        <el-dropdown-item command="list">{{ t('articleComposer.list') }}</el-dropdown-item>
                        <el-dropdown-item command="orderedList">{{ t('articleComposer.orderedList') }}</el-dropdown-item>
                    </el-dropdown-menu>
                </template>
            </el-dropdown>
            <el-dropdown trigger="click" :disabled="loading" @command="emit('format', $event)">
                <button type="button" class="markdown-tool markdown-menu" :disabled="loading" @mousedown.prevent>
                    <CodeIcon aria-hidden="true" />
                    <span>{{ t('articleComposer.codeMenu') }}</span>
                    <ChevronIcon class="menu-chevron" aria-hidden="true" />
                </button>
                <template #dropdown>
                    <el-dropdown-menu>
                        <el-dropdown-item command="code">{{ t('articleComposer.code') }}</el-dropdown-item>
                        <el-dropdown-item command="codeBlock">{{ t('articleComposer.codeBlock') }}</el-dropdown-item>
                    </el-dropdown-menu>
                </template>
            </el-dropdown>
            <button
                type="button"
                class="markdown-tool"
                :aria-label="t('articleComposer.quote')"
                :title="t('articleComposer.quote')"
                :aria-pressed="active('quote')"
                :disabled="loading"
                @mousedown.prevent
                @click="emit('format', 'quote')"
            >
                <QuoteIcon aria-hidden="true" />
            </button>
            <button
                type="button"
                class="markdown-tool"
                :aria-label="t('articleComposer.horizontalRule')"
                :title="t('articleComposer.horizontalRule')"
                :disabled="loading || (!source && state?.inTable)"
                @mousedown.prevent
                @click="emit('format', 'horizontalRule')"
            >
                <DividerIcon aria-hidden="true" />
            </button>
        </div>
        <div v-if="!source" class="markdown-tool-group">
            <button
                type="button"
                class="markdown-tool"
                :aria-label="t('articleComposer.link')"
                :title="t('articleComposer.link')"
                :aria-pressed="active('link')"
                :disabled="loading"
                @mousedown.prevent
                @click="emit('link')"
            >
                <LinkIcon aria-hidden="true" />
            </button>
            <button type="button" class="markdown-tool" :aria-label="t('articleComposer.table')" :title="t('articleComposer.table')" :disabled="loading || state?.inTable" @mousedown.prevent @click="emit('insertTable')">
                <TableIcon aria-hidden="true" />
            </button>
        </div>
    </div>
</template>

<style scoped>
.markdown-tools,
.markdown-tool-group {
    display: flex;
    align-items: center;
    gap: 3px;
}
.markdown-tools {
    flex: none;
}
.markdown-tool-group:not(:first-child) {
    padding-inline-start: 8px;
    margin-inline-start: 5px;
    border-inline-start: 1px solid var(--el-border-color);
}
.markdown-tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 4px;
    min-width: 32px;
    min-height: 34px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: var(--el-border-radius-base);
    color: var(--el-text-color-regular);
    background: transparent;
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
}
.markdown-tool svg {
    width: 16px;
    height: 16px;
}
.markdown-tool .menu-chevron {
    width: 12px;
    height: 12px;
}
.markdown-tool:hover:not(:disabled) {
    color: var(--el-text-color-primary);
    background: var(--el-fill-color);
}
.markdown-tool:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
}
.markdown-tool[aria-pressed='true'],
.markdown-tool[aria-expanded='true'] {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}
.markdown-tool:disabled {
    color: var(--el-text-color-disabled);
    cursor: not-allowed;
}
@media (max-width: 620px) {
    .markdown-tools {
        gap: 4px;
    }
    .markdown-tool-group:not(:first-child) {
        padding-inline-start: 4px;
        margin-inline-start: 0;
    }
    .markdown-tool {
        min-height: 36px;
    }
}
</style>
