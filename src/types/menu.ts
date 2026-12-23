import type { WithId, WithTimestamp } from './common'

export interface Menu extends WithId, WithTimestamp {
    pid: number | string
    parent_id?: number | string // 别名，保持兼容性
    title?: string
    title_i18n?: Record<string, string>
    code: string
    name?: string
    type: number // 1: 目录，2: 菜单，3: 按钮
    icon?: string
    path?: string
    component_key?: string
    redirect?: string
    is_show: number
    is_auth?: number
    is_new_window?: number
    is_external_links?: number
    sort: number
    status?: number
    description?: string
    animate_duration?: number
    animate_enter?: string
    animate_leave?: string
    status_name?: string
    type_name?: string
    children_num?: number
    api_list?: number[]
    /** 旧版详情字段需先校验，再作为授权列表使用。 */
    api_ids?: unknown
    permission_ids?: unknown
    permission_list?: unknown
    children?: Menu[]
    disabled?: boolean
    full_path?: string
}

type MenuFields = Partial<
    Pick<
        Menu,
        'icon' | 'path' | 'component_key' | 'redirect' | 'is_show' | 'is_auth' | 'is_new_window' | 'is_external_links' | 'status' | 'description' | 'animate_duration' | 'animate_enter' | 'animate_leave' | 'api_list'
    >
> & {
    title_i18n: Record<string, string>
    pid?: Menu['pid']
    sort?: number | null
}
export type MenuWriteFields = MenuFields & ({ type: 1; name?: string; code?: string } | { type: 2; name: string; code?: string } | { type: 3; code: string; name?: string })
export type CreateMenuPayload = MenuWriteFields & { id?: 0 }
export type UpdateMenuPayload = WithId & MenuWriteFields
