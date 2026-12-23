import type { PageData } from '@/types/common'

export function mockParams(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function positiveInteger(value: unknown, fallback: number) {
    const number = Number(value)
    return Number.isSafeInteger(number) && number > 0 ? number : fallback
}

// Mock 响应直接交给调用方，返回已解包的分页数据，并避免后续写操作修改旧响应。
export function mockPage<T>(rows: readonly T[], params?: unknown) {
    const query = mockParams(params)
    const page = positiveInteger(query.page, 1)
    const pageSize = positiveInteger(query.per_page, 10)
    const start = (page - 1) * pageSize
    return { list: structuredClone(rows.slice(start, start + pageSize)), total: rows.length, page, pageSize } satisfies PageData<T>
}
