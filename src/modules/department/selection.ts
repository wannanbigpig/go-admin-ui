import type { Department } from '@/types/department'

// 仅数字表单使用。部门管理和查询仍允许原始字符串 ID。
export function numericDepartmentId(value: unknown): number | undefined {
    const id = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value
    return typeof id === 'number' && Number.isSafeInteger(id) && id >= 0 ? id : undefined
}

export function numericDepartmentIds(values: unknown): number[] {
    return Array.isArray(values) ? values.map(numericDepartmentId).filter((id) => id !== undefined) : []
}

// 0 可表示根节点或未指定部门，但不能用作角色、管理员的部门绑定。
export function hasInvalidDepartmentBindings(ids: number[] | undefined): boolean {
    return ids !== undefined && (!Array.isArray(ids) || ids.some((id) => !Number.isSafeInteger(id) || id <= 0))
}

export interface DepartmentSelectionNode {
    id: number
    name: string
    children?: DepartmentSelectionNode[]
}

export function departmentSelectionTree(departments: Department[], positiveOnly = false): DepartmentSelectionNode[] {
    return departments.flatMap((department) => {
        const id = numericDepartmentId(department.id)
        const children = Array.isArray(department.children) ? departmentSelectionTree(department.children, positiveOnly) : undefined
        // 不可绑定的分组仍保留其下可选的部门。
        if (id === undefined || (positiveOnly && id === 0)) return children ?? []
        return [{ ...department, id, children }]
    })
}
