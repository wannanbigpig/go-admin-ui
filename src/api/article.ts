import { ArticleOperation, ArticleScope, ArticleState, enumKey } from '@/constants/businessEnums'
import { get, post, request } from '@/utils/request'

export const ARTICLE_ATTACHMENT_LIMIT = 50
import type { PageData, PageParams } from '@/types/common'

export type ArticleStatus = (typeof ArticleState)[keyof typeof ArticleState]
export type ArticleVisibility = (typeof ArticleScope)[keyof typeof ArticleScope]
export type ArticleEventAction = (typeof ArticleOperation)[keyof typeof ArticleOperation]
export type ArticleAction = Exclude<ArticleEventAction, typeof ArticleOperation.create>
export const ArticleEditorMode = { markdown: 1, rich: 2 } as const
export type ArticleEditorType = (typeof ArticleEditorMode)[keyof typeof ArticleEditorMode]

export interface ArticleAttachment {
    uuid: string
    name: string
    mime_type: string
    size: number
}
export interface TaxonomyOption {
    id: number
    name: string
}
export interface ArticleTaxonomy {
    categories: TaxonomyOption[]
    tags: TaxonomyOption[]
}
export interface ArticleFields {
    /** 1=Markdown，2=富文本。新建时省略使用 Markdown，编辑时省略沿用当前类型。 */
    editor_type?: ArticleEditorType
    title: string
    category?: string
    category_id?: number
    tag_ids?: number[]
    tag_names?: string[]
    summary: string
    content: string
    /** 新建时省略使用公开范围，编辑时省略沿用当前修订。 */
    visibility?: ArticleVisibility
    /** 编辑指定部门可见的修订时，省略此项沿用现有阅读部门。 */
    reader_dept_ids?: number[]
    attachment_uuids: string[]
}
export interface ArticleRow {
    id: number
    editor_type: ArticleEditorType
    dept_id: number
    dept_name: string
    title: string
    summary: string
    category: string
    category_id: number
    tags: TaxonomyOption[]
    visibility: ArticleVisibility
    status: ArticleStatus
    version: number
    current_revision_id: number
    published_revision_id: number
    allowed_actions: ArticleAction[]
    updated_at: string
}
export interface ArticleEvent {
    id: number
    revision_id: number
    action: ArticleEventAction
    actor_name: string
    actor_id: number
    reason: string
    created_at: string
}
export interface ArticleDetail extends ArticleRow {
    content: string
    reader_dept_ids: number[]
    attachments: ArticleAttachment[]
    history: ArticleEvent[]
}
export interface PublishedArticle {
    id: number
    title: string
    summary: string
    category: string
    category_id: number
    tags: TaxonomyOption[]
    published_at: string
}
export interface PublishedDetail extends PublishedArticle {
    content: string
    attachments: ArticleAttachment[]
}
export interface ArticleDepartment {
    id: number
    name: string
}
export interface ArticleDepartments {
    owner_departments: ArticleDepartment[]
    reader_departments: ArticleDepartment[]
}
type WriteResult = { id: number; version: number; editor_type: ArticleEditorType }

export const getArticleTaxonomy = () => get<ArticleTaxonomy>('/v1/article/taxonomy-options')
export const getArticleDepartments = () => get<ArticleDepartments>('/v1/article/department-options')
export const getArticles = (params: PageParams & { status?: ArticleStatus | '' }) => get<PageData<ArticleRow>>('/v1/article/list', params)
export const getArticle = (id: number, revision_id?: number) => get<ArticleDetail>('/v1/article/detail', { id, revision_id })
export const createArticle = (data: ArticleFields & { dept_id: number }) => post<WriteResult>('/v1/article/create', data)
export const updateArticle = (data: ArticleFields & { id: number; version: number }) => post<WriteResult>('/v1/article/update', data)
export const transitionArticle = (action: Exclude<ArticleAction, typeof ArticleOperation.update>, id: number, version: number, reason?: string) => {
    // 动作编号来自接口；路由名称仍用于后端逐个鉴权。
    const route = enumKey(ArticleOperation, action)
    if (!route) throw new RangeError('Unknown article action')
    return post<WriteResult>(`/v1/article/${route}`, { id, version, reason })
}
export const getPublishedArticles = (params: PageParams) => get<PageData<PublishedArticle>>('/v1/article-center/list', params)
export const getPublishedArticle = (id: number) => get<PublishedDetail>('/v1/article-center/detail', { id })
export function getArticleAttachment(id: number, uuid: string, published: boolean, revision_id?: number, signal?: AbortSignal) {
    return request<Blob>(`/v1/${published ? 'article-center' : 'article'}/attachment`, 'GET', {
        params: { id, uuid, revision_id },
        responseType: 'blob',
        rawBlob: true,
        signal,
    })
}

export function uploadArticleFile(file: File, signal?: AbortSignal) {
    const data = new FormData()
    data.set('file', file)
    return request<ArticleAttachment>('/v1/article/upload', 'POST', { data, signal })
}
