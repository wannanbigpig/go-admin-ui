<script setup lang="ts">
/// <reference types="unplugin-icons/types/vue" />
import { useI18n } from 'vue-i18n'
import UndoIcon from '~icons/lucide/undo-2'
import RedoIcon from '~icons/lucide/redo-2'
import BoldIcon from '~icons/lucide/bold'
import ItalicIcon from '~icons/lucide/italic'
import StrikeIcon from '~icons/lucide/strikethrough'
import EraserIcon from '~icons/lucide/eraser'
import ListIcon from '~icons/lucide/list'
import OrderedListIcon from '~icons/lucide/list-ordered'
import IndentIcon from '~icons/lucide/indent-increase'
import OutdentIcon from '~icons/lucide/indent-decrease'
import QuoteIcon from '~icons/lucide/quote'
import DividerIcon from '~icons/lucide/minus'
import InlineCodeIcon from '~icons/lucide/code-xml'
import CodeBlockIcon from '~icons/lucide/square-code'
import LinkIcon from '~icons/lucide/link'
import TableIcon from '~icons/lucide/grid-2x2'
import TableEditIcon from '~icons/lucide/table-properties'
import type { Component } from 'vue'
import type { ArticleTableAction, ArticleTextStyle, RichFormat, RichToolbarState } from '@/modules/article/richText'

type EditorCommand = 'undo' | 'redo' | 'clearFormatting' | 'indentList' | 'outdentList'

type Tool = { action: EditorCommand; icon: Component; command: true } | { action: RichFormat; icon: Component; command?: false }

const props = defineProps<{ state?: RichToolbarState; loading: boolean }>()
const emit = defineEmits<{
    command: [action: EditorCommand]
    format: [action: RichFormat]
    textStyle: [style: ArticleTextStyle]
    link: []
    insertTable: []
    table: [action: ArticleTableAction]
}>()
const { t } = useI18n()
const headingLevels = [1, 2, 3, 4, 5, 6] as const
const groups: { id: string; tools: Tool[] }[] = [
    {
        id: 'history',
        tools: [
            { action: 'undo', icon: UndoIcon, command: true },
            { action: 'redo', icon: RedoIcon, command: true },
        ],
    },
    {
        id: 'format',
        tools: [
            { action: 'bold', icon: BoldIcon },
            { action: 'italic', icon: ItalicIcon },
            { action: 'strike', icon: StrikeIcon },
            { action: 'code', icon: InlineCodeIcon },
            { action: 'clearFormatting', icon: EraserIcon, command: true },
        ],
    },
    {
        id: 'list',
        tools: [
            { action: 'list', icon: ListIcon },
            { action: 'orderedList', icon: OrderedListIcon },
            { action: 'outdentList', icon: OutdentIcon, command: true },
            { action: 'indentList', icon: IndentIcon, command: true },
        ],
    },
    {
        id: 'block',
        tools: [
            { action: 'quote', icon: QuoteIcon },
            { action: 'codeBlock', icon: CodeBlockIcon },
            { action: 'horizontalRule', icon: DividerIcon },
        ],
    },
]
const tableActions: ArticleTableAction[] = ['addRowBefore', 'addRow', 'addColumnBefore', 'addColumn', 'deleteRow', 'deleteColumn', 'deleteTable']
const commandAvailability = {
    undo: 'canUndo',
    redo: 'canRedo',
    clearFormatting: 'canClearFormatting',
    indentList: 'canIndentList',
    outdentList: 'canOutdentList',
} as const
function disabled(tool: Tool) {
    if (props.loading) return true
    if (tool.command) return !props.state?.[commandAvailability[tool.action]]
    return tool.action === 'horizontalRule' && props.state?.inTable
}
function pressed(action: RichFormat | 'link') {
    return props.state?.formats.includes(action) ?? false
}
function run(tool: Tool) {
    if (tool.command) emit('command', tool.action)
    else emit('format', tool.action)
}
</script>

<template>
    <div v-for="group in groups" :key="group.id" class="tool-group">
        <div v-if="group.id === 'format'" class="paragraph-format">
            <el-select :model-value="state?.style" :aria-label="t('articleComposer.textStyle')" :placeholder="t('articleComposer.textStyle')" :disabled="loading" size="small" @change="emit('textStyle', $event)">
                <el-option value="paragraph" :label="t('articleComposer.paragraph')" />
                <el-option v-for="level in headingLevels" :key="level" :value="level" :label="t('articleComposer.headingLevel', { level })" />
            </el-select>
            <span aria-hidden="true">{{ t('articleComposer.textStyle') }}</span>
        </div>
        <button
            v-for="tool in group.tools"
            :key="tool.action"
            type="button"
            class="article-toolbar-button"
            :title="t(`articleComposer.${tool.action}`)"
            :aria-pressed="tool.command || tool.action === 'horizontalRule' ? undefined : pressed(tool.action)"
            :disabled="disabled(tool)"
            @mousedown.prevent
            @click="run(tool)"
        >
            <component :is="tool.icon" aria-hidden="true" />
            <span>{{ t(`articleComposer.${tool.action}`) }}</span>
        </button>
    </div>
    <div class="tool-group media-group">
        <button type="button" class="article-toolbar-button" :title="t('articleComposer.link')" :aria-pressed="pressed('link')" :disabled="loading" @mousedown.prevent @click="emit('link')">
            <LinkIcon aria-hidden="true" />
            <span>{{ t('articleComposer.link') }}</span>
        </button>
        <el-dropdown v-if="state?.inTable" trigger="click" :disabled="loading" @command="emit('table', $event)">
            <button type="button" class="article-toolbar-button" :title="t('articleComposer.tableEdit')" :disabled="loading" @mousedown.prevent>
                <TableEditIcon aria-hidden="true" />
                <span>{{ t('articleComposer.tableEdit') }}</span>
            </button>
            <template #dropdown>
                <el-dropdown-menu>
                    <el-dropdown-item v-for="action in tableActions" :key="action" :command="action">{{ t(`articleComposer.${action}`) }}</el-dropdown-item>
                </el-dropdown-menu>
            </template>
        </el-dropdown>
        <button v-else type="button" class="article-toolbar-button" :title="t('articleComposer.table')" :disabled="loading" @mousedown.prevent @click="emit('insertTable')">
            <TableIcon aria-hidden="true" />
            <span>{{ t('articleComposer.table') }}</span>
        </button>
    </div>
</template>

<style scoped>
.tool-group {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
    padding-inline: 5px;
    border-inline-end: 1px solid var(--el-border-color);
}
.tool-group:first-child {
    padding-inline-start: 0;
}
.media-group {
    padding-inline-end: 0;
    border-inline-end: none;
}
.paragraph-format {
    display: grid;
    flex: none;
    justify-items: center;
    gap: 2px;
    width: 84px;
    margin-inline-end: 4px;
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 1.35;
}
.paragraph-format :deep(.el-select) {
    width: 100%;
}
</style>
