import type { AdminUser } from '@/types/adminUser'
import type { Department } from '@/types/department'
import { parseBindingId } from './bindingIds'

// [] 表示明确清空，任一 ID 无效则整个角色集合不可提交。
export function parseRoleIds(value: unknown): number[] | null {
    if (!Array.isArray(value)) return null
    const roles: readonly unknown[] = value
    const ids: number[] = []
    for (const item of roles) {
        let key: unknown = item
        if (typeof item === 'object' && item !== null) {
            key = 'id' in item ? item.id : undefined
            if (key == null && 'role_id' in item) key = item.role_id
        }
        const id = parseBindingId(key)
        if (id === null) return null
        ids.push(id)
    }
    return ids
}

export function readDirectRoleIds(detail: AdminUser | Department, target: string | number): number[] | null {
    // 部分旧响应只含角色列表，有身份字段时必须和当前授权对象一致。
    const id = parseBindingId(target)
    if (id === null || (detail.id !== undefined && parseBindingId(detail.id) !== id)) return null
    if (detail.role_list !== undefined) return parseRoleIds(detail.role_list)
    if (detail.role_ids !== undefined) return parseRoleIds(detail.role_ids)
    return 'roles' in detail ? parseRoleIds(detail.roles) : null
}
