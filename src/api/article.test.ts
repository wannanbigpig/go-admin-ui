import { expect, it, vi } from 'vitest'
import { post } from '@/utils/request'
import { createArticle, transitionArticle, updateArticle } from './article'

vi.mock('@/utils/request', () => ({ get: vi.fn(), post: vi.fn(), request: vi.fn() }))

it('preserves omitted scope and reader fields for server-side defaults and revision updates', () => {
    const fields = { title: '通知', summary: '', content: '正文', attachment_uuids: [] }
    createArticle({ dept_id: 1, ...fields })
    expect(post).toHaveBeenLastCalledWith('/v1/article/create', { dept_id: 1, ...fields })

    const revision = { id: 17, version: 2, ...fields }
    updateArticle({ ...revision, reader_dept_ids: [5] })
    expect(post).toHaveBeenLastCalledWith('/v1/article/update', { ...revision, reader_dept_ids: [5] })
    updateArticle({ ...revision, visibility: 3 })
    expect(post).toHaveBeenLastCalledWith('/v1/article/update', { ...revision, visibility: 3 })
})

it.each([
    [3, 'submit'],
    [4, 'approve'],
    [5, 'reject'],
    [6, 'publish'],
    [7, 'publish-public'],
    [8, 'unpublish'],
    [9, 'publish-immediately'],
] as const)('posts action %i to its %s route', (action, route) => {
    const reason = action === 5 ? '补充说明' : undefined
    transitionArticle(action, 17, 2, reason)
    expect(post).toHaveBeenLastCalledWith('/v1/article/' + route, { id: 17, version: 2, reason })
})
