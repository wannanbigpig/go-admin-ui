import { get, post, request } from '@/utils/request'
import type { PageData, PageParams } from '@/types/common'

/** 1=OpenAI 兼容 Chat Completions，2=Anthropic Messages。 */
export type AIProtocol = 1 | 2
export interface AIProviderRow {
    id: number
    name: string
    protocol: AIProtocol
    base_url: string
    model: string
    enabled: 0 | 1
    is_default: 0 | 1
    has_api_key: boolean
}
type ProviderFields = Pick<AIProviderRow, 'name' | 'protocol' | 'base_url' | 'model' | 'enabled'>
export const listAIProviders = (params: PageParams) => get<PageData<AIProviderRow>>('/v1/system/ai-provider/list', params)
export const createAIProvider = (data: ProviderFields & { api_key: string }) => post('/v1/system/ai-provider/create', data)
export const updateAIProvider = (data: ProviderFields & { id: number; api_key?: string }) => post('/v1/system/ai-provider/update', data)
export const deleteAIProvider = (id: number) => post('/v1/system/ai-provider/delete', { id })
export const setDefaultAIProvider = (id: number) => post('/v1/system/ai-provider/set-default', { id })

/** 1=润色正文，2=生成摘要，3=建议标签。 */
export type ArticleAIAction = 1 | 2 | 3
export interface ArticleAIInput {
    action: ArticleAIAction
    id?: number
    dept_id: number
    title: string
    content: string
}
export interface ArticleAIResult {
    text: string
    tags: string[]
}

export function requestArticleSuggestion(data: ArticleAIInput, signal: AbortSignal) {
    return request<ArticleAIResult>('/v1/article/ai-assist', 'POST', { data, signal, timeout: 65_000 })
}
