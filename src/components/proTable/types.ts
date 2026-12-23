import type { DeclaredStringKey, TableColumn } from '@/types/common'

/**
 * 搜索字段控件类型。
 */
export type ProTableSearchType = 'input' | 'select' | 'daterange'

type SearchOptionValue = string | number | boolean

export interface ProTableSearchOption<Value extends SearchOptionValue = SearchOptionValue> {
    label: string
    value: Value
}

/**
 * 单项搜索字段 schema。
 *
 * - input：普通文本输入
 * - select：下拉选择
 * - daterange：日期范围
 */
export interface ProTableSearchField<Key extends string = string, Value extends SearchOptionValue = SearchOptionValue> {
    /** 字段名，对应 query 的 key */
    prop: Key
    /** 表单 label，默认从 column.label 推导 */
    label?: string
    /** 控件类型，默认 input */
    type?: ProTableSearchType
    /** 占位符 */
    placeholder?: string
    /** select 的可选项 */
    options?: ProTableSearchOption<Value>[]
    /** el-col span，默认 6 */
    span?: number
    /** 自定义渲染（高级用法，留扩展位） */
    customRender?: boolean
}

type SearchControl<Value> = Omit<ProTableSearchField, 'prop' | 'type' | 'options'> &
    (
        | (string extends Value ? { type?: 'input'; options?: never } : never)
        | ([Extract<Value, SearchOptionValue>] extends [never] ? never : { type: 'select'; options?: ProTableSearchOption<Extract<Value, SearchOptionValue>>[] })
        | ([] | [string, string] extends Value ? { type: 'daterange'; options?: never } : never)
    )

/** 显式与列内搜索共用控件约束，输入框写回字符串，日期选择器写回空数组或时间对。 */
export type ProTableSearchSchema<Query extends object> = {
    [Key in DeclaredStringKey<Query>]: { prop: Key } & SearchControl<Query[Key]>
}[DeclaredStringKey<Query>][]

type ColumnSearch<Query extends object> =
    | { search?: never }
    | { [Key in DeclaredStringKey<Query>]: { prop: Key; search: SearchControl<Query[Key]> } }[DeclaredStringKey<Query>]

/**
 * 单元格内置渲染类型。
 *
 * - tag：渲染 el-tag，依赖列 tag map
 * - avatar：渲染 el-avatar
 * - eye：渲染 eye 切换显隐
 * - custom：交给 default slot 自行处理（保留向后兼容）
 */
export type ProTableCellType = 'tag' | 'avatar' | 'eye' | 'custom'

/**
 * ProTable 列定义。继承自 TableColumn，附加内置渲染类型与列内嵌搜索配置。
 */
export type ProTableColumn<T extends object, Query extends object = T> = TableColumn<T> & ColumnSearch<Query> & {
    type?: ProTableCellType
    label?: string
}

export type ProTableColumns<T extends object, Query extends object = T> = ProTableColumn<T, Query>[]
