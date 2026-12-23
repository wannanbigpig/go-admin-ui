<template>
    <div class="xl-pro-table">
        <!-- 内建搜索区（columns/search-schema 驱动）；若未配置则保留 search slot 入口 -->
        <div v-if="hasBuiltinSearch || $slots.search" class="xl-container xl-m-bottom-16">
            <slot v-if="$slots.search" name="search" />
            <el-form v-else ref="searchFormRef" class="xl-search-form" size="default" :model="localModel" @submit.prevent="handleSearch">
                <el-row :gutter="20">
                    <el-col v-for="(field, idx) in searchFields" :key="String(field.prop)" :span="field.span ?? 6" :class="{ 'xl-search-range': field.type === 'daterange' }" v-show="isFieldVisible(idx)">
                        <el-form-item :label="field.label" :prop="String(field.prop)">
                            <template v-if="field.type === 'select'">
                                <el-select :model-value="getSelectValue(localModel[field.prop])" @update:model-value="(value) => (localModel[field.prop] = value)" :placeholder="field.placeholder" clearable>
                                    <el-option v-for="opt in field.options || []" :key="String(opt.value)" :label="opt.label" :value="opt.value" />
                                </el-select>
                            </template>
                            <template v-else-if="field.type === 'daterange'">
                                <xl-date-range-picker :model-value="getDateRangeValue(localModel[field.prop])" @update:model-value="(value) => (localModel[field.prop] = value)" />
                            </template>
                            <template v-else>
                                <el-input :model-value="getInputValue(localModel[field.prop])" :model-modifiers="{ trim: true }" @update:model-value="(value) => (localModel[field.prop] = value)" :placeholder="field.placeholder" clearable />
                            </template>
                        </el-form-item>
                    </el-col>

                    <xl-collapsible-search-btn
                        ref="searchButtons"
                        v-model:expanded="isExpanded"
                        class="xl-pro-table__search-btn"
                        :collapsible="canCollapse"
                        :loading="loading"
                        @reset="handleReset"
                    />
                </el-row>
            </el-form>
        </div>

        <div class="xl-container" :class="{ 'xl-pro-table__table-only': !$slots.actions && !$slots.toolbar && !$slots['list-header'] }">
            <div v-if="$slots.actions || $slots.toolbar" class="xl-pro-table__toolbar">
                <div v-if="$slots.actions" class="xl-table-actions xl-pro-table__toolbar-actions">
                    <slot name="actions" />
                </div>
                <div v-if="$slots.toolbar" class="xl-pro-table__toolbar-main">
                    <slot name="toolbar" />
                </div>
            </div>

            <div v-if="$slots['list-header']" class="xl-pro-table__list-header">
                <slot name="list-header" />
            </div>

            <xl-table-list
                :loading="loading"
                :skeleton="skeleton"
                :data="data"
                :table-title="resolvedTableTitle"
                :border="border"
                :row-key="rowKey"
                :lazy="lazy"
                :load="load"
                :tree-props="treeProps"
                :selectable="selectable"
                :height="height"
                :pagination="pagination"
                @size-change="handleSizeChange"
                @current-change="handleCurrentChange"
                @selection-change="(selection) => emit('selection-change', selection)"
                @sort-change="(payload) => emit('sort-change', payload)"
            >
                <template #td="scope">
                    <!-- 内置渲染：tag / avatar / eye，未匹配则交给 default slot -->
                    <template v-if="getCellType(scope.item) === 'tag' && scope.item.tag">
                        <el-tag :type="resolveTagType(scope.item, scope.row, scope.val)">
                            {{ resolveTagText(scope.item, scope.row, scope.val) }}
                        </el-tag>
                    </template>
                    <template v-else-if="getCellType(scope.item) === 'avatar'">
                        <el-avatar :src="String(scope.val ?? '')" :size="28" :alt="String(scope.val ?? '')" />
                    </template>
                    <template v-else-if="getCellType(scope.item) === 'eye'">
                        <span class="xl-pro-table__eye">
                            <span>{{ revealed.get(scope.row)?.has(scope.item.prop) ? scope.val : '••••••' }}</span>
                            <el-icon
                                class="xl-cursor-pointer xl-m-left-10"
                                role="button"
                                tabindex="0"
                                :aria-label="t('common.actions.toggleField', { field: scope.item.h_label })"
                                :aria-pressed="!!revealed.get(scope.row)?.has(scope.item.prop)"
                                @click="toggleReveal(scope.row, scope.item)"
                                @keydown.enter="toggleReveal(scope.row, scope.item)"
                                @keydown.space.prevent="toggleReveal(scope.row, scope.item)"
                            >
                                <i-ep-view />
                            </el-icon>
                        </span>
                    </template>
                    <slot v-else name="td" v-bind="scope" />
                </template>
                <template #operation>
                    <slot name="operation" />
                </template>
                <template #empty>
                    <slot name="empty" />
                </template>
            </xl-table-list>
        </div>
    </div>
</template>

<script setup lang="ts" generic="T extends object, Query extends object = T">
import { computed, ref, watch, reactive, shallowReactive } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance } from 'element-plus'
import xlCollapsibleSearchBtn from '@/components/collapsibleSearchBtn/index.vue'
import { usePaginationEvents, type PaginationOptions } from '@/components/pagination/usePaginationEvents'
import xlTableList from '@/components/tableList/index.vue'
import xlDateRangePicker from '@/components/dateRangePicker/index.vue'
import type { SortChangePayload, TableCellScope, TableColumn } from '@/types/common'
import type { ProTableColumns, ProTableSearchSchema, ProTableSearchField, ProTableCellType, ProTableColumn } from './types'

interface Props {
    loading?: boolean
    skeleton?: boolean
    data: T[]
    /** 兼容旧用法：直接传 TableColumn[]；推荐使用 columns */
    tableTitle?: TableColumn<T>[]
    /** 新用法：列定义（含 search 推导与单元格 type） */
    columns?: ProTableColumns<T, NoInfer<Query>>
    /** 新用法：显式声明搜索 schema；未提供则从 columns.search 推导 */
    searchSchema?: ProTableSearchSchema<NoInfer<Query>>
    /** 内建搜索模型；若启用内建搜索必须传入（v-model:search-model） */
    searchModel?: Query
    /** 默认折叠后保留显示的搜索字段数，超过则出现展开按钮 */
    searchMaxShow?: number
    border?: boolean
    rowKey?: string
    lazy?: boolean
    load?: (row: T, treeNode: unknown, resolve: (data: T[]) => void) => void
    treeProps?: { children?: string; hasChildren?: string }
    selectable?: boolean | ((row: T, index: number) => boolean)
    height?: string | number
    pagination?: PaginationOptions
}

const props = withDefaults(defineProps<Props>(), {
    loading: false,
    skeleton: true,
    data: () => [],
    tableTitle: undefined,
    columns: undefined,
    searchSchema: undefined,
    searchModel: undefined,
    searchMaxShow: 3,
    border: false,
    rowKey: 'id',
    lazy: false,
    treeProps: () => ({ children: 'children', hasChildren: 'hasChildren' }),
    selectable: false,
})

defineSlots<{
    td?(scope: TableCellScope<T>): unknown
    operation?(): unknown
    empty?(): unknown
    search?(): unknown
    actions?(): unknown
    toolbar?(): unknown
    'list-header'?(): unknown
}>()

const emit = defineEmits<{
    'size-change': [size: number]
    'current-change': [page: number]
    'selection-change': [selection: T[]]
    'sort-change': [payload: SortChangePayload]
    search: [model: Partial<NoInfer<Query>>]
    reset: []
    'update:searchModel': [model: Partial<NoInfer<Query>>]
}>()

const { t } = useI18n()

// ==================== 列定义解析 ====================
/**
 * 将 ProTableColumn 转换为 TableColumn（沿用 tableList 现有渲染管线）。
 * 仅做字段映射，不破坏 customRow 行为。
 */
const toTableColumn = (col: ProTableColumn<T, Query>): TableColumn<T> => {
    if (col.virtual) return col
    const cellType = col.type
    const needsCustomTd = cellType === 'tag' || cellType === 'avatar' || cellType === 'eye' || cellType === 'custom'
    return {
        ...col,
        h_label: col.h_label ?? col.label ?? '',
        customRow: col.customRow || needsCustomTd,
    }
}

const resolvedTableTitle = computed<TableColumn<T>[]>(() => {
    if (props.tableTitle && props.tableTitle.length > 0) return props.tableTitle
    if (props.columns && props.columns.length > 0) {
        return props.columns.map((c) => toTableColumn(c))
    }
    return []
})

const getCellType = (item: TableColumn<T> & { type?: ProTableCellType }): ProTableCellType | undefined => item.type

const resolveTagType = (item: TableColumn<T>, row: T, val: unknown) => {
    if (!item.tag) return 'info'
    const key = item.tagKey ? row[item.tagKey] : val
    return item.tag[key as string | number]?.type || 'info'
}

const resolveTagText = (item: TableColumn<T>, row: T, val: unknown) => {
    if (!item.tag) return val
    const key = item.tagKey ? row[item.tagKey] : val
    return item.tag[key as string | number]?.text ?? val
}

// ==================== eye 切换 ====================
const revealed = shallowReactive(new WeakMap<T, Set<TableColumn<T>['prop']>>())
const toggleReveal = (row: T, item: TableColumn<T>) => {
    const fields = new Set(revealed.get(row))
    if (fields.has(item.prop)) fields.delete(item.prop)
    else fields.add(item.prop)
    revealed.set(row, fields)
}

// ==================== 内建搜索 ====================
const searchFields = computed<ProTableSearchField[]>(() => {
    if (props.searchSchema && props.searchSchema.length > 0) return props.searchSchema
    if (!props.columns) return []
    return props.columns
        .filter((c) => !!c.search)
        .map((c) => ({
            prop: String(c.prop),
            label: c.search?.label ?? c.label ?? c.h_label ?? '',
            type: c.search?.type,
            placeholder: c.search?.placeholder,
            options: c.search?.options,
            span: c.search?.span,
        }))
})

const hasBuiltinSearch = computed(() => searchFields.value.length > 0)

const localModel = reactive<Record<string, unknown>>({})
const searchSnapshot = (): Partial<Query> => ({ ...props.searchModel, ...localModel })
const getInputValue = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? value : null)
const getSelectValue = (value: unknown) => (typeof value === 'boolean' ? value : getInputValue(value))
const getDateRangeValue = (value: unknown) => {
    if (!Array.isArray(value)) return null
    if (value.every((entry) => typeof entry === 'string')) return value
    return value.every((entry) => entry instanceof Date) ? value : null
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const isModelValueEqual = (left: unknown, right: unknown): boolean => {
    if (Object.is(left, right)) return true
    if (Array.isArray(left) && Array.isArray(right)) {
        if (left.length !== right.length) return false
        return left.every((item, index) => isModelValueEqual(item, right[index]))
    }
    if (isPlainRecord(left) && isPlainRecord(right)) {
        const keys = Object.keys({ ...left, ...right })
        return keys.every((key) => isModelValueEqual(left[key], right[key]))
    }
    return false
}

// 监听 props.searchModel 的改变（浅层监听其第一层属性变化及对象引用替换）
watch(
    () => (props.searchModel ? { ...props.searchModel } : null),
    (newVal, previous) => {
        if (newVal) {
            // 翻页只同步分页参数。输入框的草稿要保留到用户主动查询或重置。
            if (isPlainRecord(newVal) && isPlainRecord(previous) && Object.keys({ ...previous, ...newVal }).every((key) => key === 'page' || key === 'per_page' || isModelValueEqual(newVal[key], previous[key]))) {
                for (const key of ['page', 'per_page']) {
                    if (key in newVal) localModel[key] = newVal[key]
                    else delete localModel[key]
                }
                return
            }
            // 移除 localModel 中 newVal 不存在的 key
            Object.keys(localModel).forEach((key) => {
                if (!(key in newVal)) {
                    delete localModel[key]
                }
            })
            // 同步最新的值
            Object.assign(localModel, newVal)
        }
    },
    { immediate: true }
)

// 浅层监听 localModel 属性的改变（第一层结构改变），再同步 emit 给外层
watch(
    () => ({ ...localModel }),
    (newVal) => {
        if (props.searchModel && !isModelValueEqual(newVal, props.searchModel)) {
            emit('update:searchModel', searchSnapshot())
        }
    }
)

const isExpanded = ref(false)
const searchFormRef = ref<FormInstance | null>(null)
const searchButtons = ref<InstanceType<typeof xlCollapsibleSearchBtn> | null>(null)
const searchBtnRef = computed(() => searchButtons.value?.btnRef ?? null)

const canCollapse = computed(() => props.searchMaxShow > 0 && searchFields.value.length > props.searchMaxShow)
const isFieldVisible = (idx: number) => {
    if (!canCollapse.value) return true
    return isExpanded.value || idx < props.searchMaxShow
}
const { handleSizeChange, handleCurrentChange } = usePaginationEvents(() => props.pagination, emit)

const handleSearch = () => {
    emit('search', searchSnapshot())
}

const handleReset = () => {
    // 只重置表单注册的字段。分页、数据范围等查询参数由页面管理。
    searchFormRef.value?.resetFields()
    emit('update:searchModel', searchSnapshot())
    emit('reset')
}

// 未提供的下拉字段保持缺省，避免把空字符串传给数字或布尔查询。
watch(
    () => searchFields.value,
    (fields) => {
        fields.forEach((f) => {
            if (f.type !== 'select' && !(f.prop in localModel)) {
                localModel[f.prop] = f.type === 'daterange' ? [] : ''
            }
        })
    },
    { immediate: true }
)

defineExpose({
    searchFormRef,
    searchBtnRef,
})
</script>

<style scoped lang="scss">
.xl-pro-table__table-only {
    padding-top: var(--xl-space-3);
}

.xl-pro-table__list-header {
    margin-bottom: var(--xl-space-2);
}

.xl-pro-table__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: var(--xl-space-2);
    padding-bottom: var(--xl-space-2);
    border-bottom: 1px dashed var(--el-border-color-lighter);
}

.xl-pro-table__toolbar-actions {
    flex: 1;
    min-width: 0;
    margin-bottom: 0 !important;
    padding-bottom: 0 !important;
    border-bottom: none !important;
}

.xl-pro-table__toolbar-main {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
}

.xl-pro-table__eye {
    display: inline-flex;
    align-items: center;
}

@media (max-width: 960px) {
    .xl-pro-table__toolbar {
        flex-direction: column;
        align-items: stretch;
    }

    .xl-pro-table__toolbar-actions {
        width: 100%;
    }
}
</style>
