import { describe, expect, it } from 'vitest'
import { draftCategory, normalizeArticleTags, withRetainedOptions } from './taxonomy'

describe('article taxonomy', () => {
    it('joins picked and typed tags, preserves numeric names and reuses existing IDs', () => {
        expect(normalizeArticleTags([' API ', 3, 'api', ' 检索 ', '检索', ' ', '3', 5], [{ id: 3, name: 'API' }])).toEqual([3, 'api', '检索', '3', 5])
    })
    it('sends a stable category ID or explicitly clears it, and preserves legacy text only when still selected', () => {
        expect(draftCategory(12, '旧名')).toEqual({ category_id: 12 })
        expect(draftCategory(undefined, '旧名')).toEqual({ category_id: 0 })
        expect(draftCategory('legacy', '历史类目')).toEqual({ category: '历史类目' })
    })
    it('uses current names for enabled choices and retains disabled snapshots until removed', () => {
        const choices = [{ id: 2, name: '新名' }]
        const previous = [
            { id: 2, name: '旧名' },
            { id: 5, name: '已下线' },
        ]
        expect(withRetainedOptions(choices, previous, [2, 5])).toEqual([
            { id: 2, name: '新名', retained: false },
            { id: 5, name: '已下线', retained: true },
        ])
        expect(withRetainedOptions(choices, previous, [2])).toEqual([{ id: 2, name: '新名', retained: false }])
    })
})
