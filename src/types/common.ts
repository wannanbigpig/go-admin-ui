import type { TagProps } from 'element-plus'

/**
 * 通用 API 响应接口
 */
export interface ApiResponse<T = unknown> {
    code: number
    msg: string
    data: T
    cost?: string
    request_id?: string
}

/**
 * 分页请求参数
 */
export interface PageParams {
    page?: number
    per_page?: number
    [key: string]: unknown
}

/**
 * 分页响应数据
 */
export interface PageData<T> {
    list: T[]
    total: number
    page?: number
    pageSize?: number
    last_page?: number
}

/**
 * 通用 ID 属性
 */
export interface WithId {
    id: number | string
}

/**
 * 通用时间戳属性
 */
export interface WithTimestamp {
    created_at?: string
    updated_at?: string
}

// 排除索引签名，保留模型显式声明的字符串字段。
export type DeclaredStringKey<T> = keyof {
    [K in keyof T as K extends string ? (string extends K ? never : K) : never]: T[K]
} &
    string

// 文件列表等联合行类型允许使用任意分支的字段。
type ColumnPath<T> = T extends object
    ? | DeclaredStringKey<T>
      | {
            [K in DeclaredStringKey<T>]: NonNullable<T[K]> extends object ? `${K}.${Extract<keyof NonNullable<T[K]>, string>}` : never
        }[DeclaredStringKey<T>]
    : never

export interface TableCellScope<T> {
    row: T
    item: TableColumn<T>
    val: unknown
}

export type TableColumn<T> = ({ prop: ColumnPath<T>; virtual?: false } | { prop: string; virtual: true; customRow: true }) & {
    h_label: string
    align?: 'left' | 'center' | 'right'
    width?: string | number
    minWidth?: string | number
    sortable?: boolean | 'custom'
    overflow?: boolean
    h_tip?: string
    /** 窄表格将标识记录的列移到前面，保留其他列的相对顺序。 */
    compactFirst?: boolean
    customRow?: boolean
    tag?: Partial<Record<string | number, { type: NonNullable<TagProps['type']>; text?: string }>>
    tagKey?: DeclaredStringKey<T>
    icon?: Record<string | number, { color: string; text: string }>
    eye?: boolean
    avatar?: boolean
    copy?: boolean
    hidden?: boolean
    getFullInfo?: (row: T, item: TableColumn<T>) => void
    formatter?: (row: T, column?: TableColumn<T>, cellValue?: unknown, index?: number) => unknown
}

export interface SortChangePayload {
    column: unknown
    prop: string | null
    order: 'ascending' | 'descending' | null
}

declare global {
    const __APP_VERSION__: string
}
