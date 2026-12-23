<template>
    <el-skeleton :loading="skeleton && loading && data.length === 0 && !hasActiveSort" animated>
        <template #template>
            <div style="padding: 15px">
                <el-skeleton-item variant="rect" style="width: 100%; height: 40px; margin-bottom: 20px" />
                <el-skeleton-item variant="rect" style="width: 100%; height: 45px; margin-bottom: 10px" v-for="i in 10" :key="i" />
            </div>
        </template>

        <template #default>
            <el-table
                ref="tableRef"
                v-loading="loading"
                :data="data"
                class="xl-table"
                style="width: 100%"
                :border="border"
                :row-key="rowKey"
                :lazy="lazy"
                :load="load"
                :tree-props="treeProps"
                :default-expand-all="defaultExpandAll"
                :height="height"
                @selection-change="handleSelectionChange"
                @sort-change="handleSortChange"
            >
                <el-table-column v-if="selectable" type="selection" width="48" align="center" :selectable="rowSelectable" />
                <template v-if="hasTableTitle">
                    <!-- @vue-generic {T} -->
                    <el-table-column
                        v-for="(item, index) in displayColumns"
                        :key="String(item.prop) || `column-${index}`"
                        :prop="String(item.prop)"
                        :label="item.h_label"
                        :align="item.align || 'left'"
                        :width="getColumnWidth(item)"
                        :min-width="getColumnMinWidth(item)"
                        :sortable="item.sortable"
                        :show-overflow-tooltip="item.copy && item.overflow ? copyTooltipOptions : item.overflow"
                    >
                        <template v-if="item.h_tip" #header>
                            <span class="xl-label-with-icon">
                                {{ item.h_label }}
                                <el-tooltip effect="dark" :content="item.h_tip" placement="top">
                                    <el-icon class="xl-cursor-pointer xl-tooltip-icon">
                                        <i-ep-warning />
                                    </el-icon>
                                </el-tooltip>
                            </span>
                        </template>

                        <template #default="scope">
                            <slot v-if="item.customRow" name="td" :item="item" :val="getCellValue(item, scope.row, scope.$index)" :row="scope.row" />
                            <template v-else-if="item.tag">
                                <el-tag :type="getTagType(item, scope.row, scope.$index)">
                                    {{ getTagText(item, scope.row, scope.$index) }}
                                </el-tag>
                            </template>
                            <CopyCell v-else-if="item.copy" :text="String(getCellValue(item, scope.row, scope.$index) ?? '')" :label="item.h_label" />
                            <span v-else>{{ getCellValue(item, scope.row, scope.$index) }}</span>
                        </template>
                    </el-table-column>
                </template>
                <slot name="operation"></slot>
                <template #empty>
                    <div class="xl-table__empty">
                        <slot name="empty">
                            <el-empty :image-size="80" :description="emptyText || t('common.noData')" />
                        </slot>
                    </div>
                </template>
            </el-table>

            <xl-pagination
                v-if="pagination && typeof pagination.total === 'number'"
                :current-page="pagination.currentPage ?? pagination.page ?? 1"
                :page-size="pagination.pageSize ?? 10"
                :total="pagination.total"
                @size-change="handleSizeChange"
                @current-change="handleCurrentChange"
            />
        </template>
    </el-skeleton>
</template>

<script setup lang="ts" generic="T extends object">
import { computed, provide, ref } from 'vue'
import { useCompactWidth } from '@/composables/useCompactWidth'
import { useI18n } from 'vue-i18n'
import type { TableInstance } from 'element-plus'
import { compactTableKey } from './layout'
import CopyCell from './CopyCell.vue'
import xlPagination from '@/components/pagination/index.vue'
import { usePaginationEvents, type PaginationOptions } from '@/components/pagination/usePaginationEvents'
import type { SortChangePayload, TableCellScope, TableColumn } from '@/types/common'

// 溢出提示绑定在 td 上，悬停后不应拦截复制按钮的 Enter 和空格键。
const copyTooltipOptions = { triggerKeys: [] }

// ==================== Props 定义 ====================
interface Props {
    loading?: boolean
    skeleton?: boolean
    data: T[]
    tableTitle: TableColumn<T>[]
    border?: boolean
    rowKey?: string
    lazy?: boolean
    load?: (row: T, treeNode: unknown, resolve: (data: T[]) => void) => void
    treeProps?: { children?: string; hasChildren?: string }
    defaultExpandAll?: boolean
    selectable?: boolean | ((row: T, index: number) => boolean)
    height?: string | number
    emptyText?: string
    pagination?: PaginationOptions
}

const props = withDefaults(defineProps<Props>(), {
    loading: false,
    skeleton: true,
    data: () => [],
    tableTitle: () => [],
    border: false,
    rowKey: 'id',
    lazy: false,
    treeProps: () => ({ children: 'children', hasChildren: 'hasChildren' }),
    defaultExpandAll: false,
    selectable: false,
    emptyText: '',
})

const { t } = useI18n()
defineSlots<{
    td?(scope: TableCellScope<T>): unknown
    operation?(): unknown
    empty?(): unknown
}>()

const emit = defineEmits<{
    'size-change': [size: number]
    'current-change': [page: number]
    'selection-change': [selection: T[]]
    'sort-change': [payload: SortChangePayload]
}>()
const tableRef = ref<TableInstance>()
// 切入骨架屏会卸载 ElTable，已排序的空表改用原有的 v-loading 保留表头状态。
const hasActiveSort = ref(false)

const compact = useCompactWidth(() => tableRef.value?.$el, 560)
provide(compactTableKey, compact)

const displayColumns = computed(() => {
    if (!compact.value || !props.tableTitle.some((column) => column.compactFirst)) return props.tableTitle
    return [...props.tableTitle.filter((column) => column.compactFirst), ...props.tableTitle.filter((column) => !column.compactFirst)]
})

const { handleSizeChange, handleCurrentChange } = usePaginationEvents(() => props.pagination, emit)
const hasTableTitle = computed(() => props.tableTitle.length > 0)
// 按表格的 14px 字号保守预留标题、单元格内边距及图标宽度，避免固定窄列挤换行。
const getHeaderMinWidth = (item: TableColumn<T>) => {
    const labelWidth = Array.from(item.h_label).reduce((width, char) => width + ((char.codePointAt(0) ?? 0) > 255 ? 14 : 8), 0)
    return labelWidth + 32 + (item.sortable ? 24 : 0) + (item.h_tip ? 20 : 0)
}
const getColumnWidth = (item: TableColumn<T>) => (item.width === undefined ? undefined : Math.max(Number.parseInt(String(item.width), 10) || 0, getHeaderMinWidth(item)))
const getColumnMinWidth = (item: TableColumn<T>) => Math.max(Number.parseInt(String(item.minWidth ?? 0), 10) || 0, getHeaderMinWidth(item))

const rowSelectable = (row: T, index: number) => {
    return typeof props.selectable === 'function' ? props.selectable(row, index) : true
}

const getCellValue = (item: TableColumn<T>, row: T, index?: number) => {
    const propStr = item.prop
    let rawValue: unknown
    if (propStr) {
        if (propStr.includes('.')) {
            rawValue = propStr.split('.').reduce((acc: unknown, part: string) => {
                if (acc && typeof acc === 'object') {
                    return (acc as Record<string, unknown>)[part]
                }
                return undefined
            }, row)
        } else {
            rawValue = (row as Record<string, unknown>)[propStr]
        }
    }
    if (typeof item.formatter === 'function') {
        return item.formatter(row, item, rawValue, index)
    }
    return rawValue ?? '-'
}

const getTagType = (item: TableColumn<T>, row: T, index?: number) => {
    if (!item.tag) return 'info'
    const tagValue = item.tagKey ? row[item.tagKey] : getCellValue(item, row, index)
    const tagConfig = item.tag[tagValue as string | number]
    return tagConfig?.type || 'info'
}

const getTagText = (item: TableColumn<T>, row: T, index?: number) => {
    const cellValue = getCellValue(item, row, index)
    if (!item.tag) return cellValue
    const tagValue = item.tagKey ? row[item.tagKey] : cellValue
    const tagConfig = item.tag[tagValue as string | number]
    return tagConfig?.text ?? cellValue
}

const handleSelectionChange = (selection: T[]) => {
    emit('selection-change', selection)
}

const handleSortChange = (payload: SortChangePayload) => {
    hasActiveSort.value = Boolean(payload.prop && payload.order)
    emit('sort-change', payload)
}

const toggleRowExpansion = (row: T, expanded?: boolean) => {
    tableRef.value?.toggleRowExpansion(row, expanded)
}

defineExpose({
    tableRef,
    toggleRowExpansion,
})
</script>

<style scoped lang="scss">
.xl-table__empty {
    padding: 36px 0;
    display: flex;
    justify-content: center;
    align-items: center;
}
</style>
