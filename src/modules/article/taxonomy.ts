import type { TaxonomyOption } from '@/api/article'

export type CategoryChoice = number | 'legacy' | undefined
export type TagChoice = number | string

// 选择项用 ID，新输入保留名称；命中已有标签时直接使用其 ID。
export function normalizeArticleTags(choices: TagChoice[], options: TaxonomyOption[]): TagChoice[] {
    const known = new Map(options.map(({ id, name }) => [name.trim(), id]))
    const seen = new Set<number | string>()
    const result: TagChoice[] = []
    for (const choice of choices) {
        const value = typeof choice === 'string' ? choice.trim() : choice
        if (!value) continue
        const resolved = typeof value === 'string' ? known.get(value) ?? value : value
        if (seen.has(resolved)) continue
        seen.add(resolved)
        result.push(resolved)
    }
    return result
}

export function draftCategory(choice: CategoryChoice, previousName: string) {
    return choice === 'legacy' ? { category: previousName } : { category_id: choice ?? 0 }
}

// 已停用的选择仍可随修订保留；编辑者将其移除后便不再是候选项。
export function withRetainedOptions(active: TaxonomyOption[], previous: TaxonomyOption[], selected: number[]) {
    const ids = new Set(active.map((item) => item.id))
    const retained = previous.filter((item) => selected.includes(item.id) && !ids.has(item.id))
    return [...active.map((item) => ({ ...item, retained: false })), ...retained.map((item) => ({ ...item, retained: true }))]
}
