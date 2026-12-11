import { get, post } from '@/utils/request'
import type { PageData, PageParams } from '@/types/common'

export type TaxonomyKind = 'tag' | 'article-tag' | 'article-category'
export interface TaxonomyEntry {
    id: number
    name: string
    business_type?: string
    status: 0 | 1
    sort: number
    created_at: string
    updated_at: string
}
export interface TaxonomyFields {
    name: string
    status: 0 | 1
    sort: number
    business_type?: string
}
export const listTaxonomy = (kind: TaxonomyKind, params: PageParams) => get<PageData<TaxonomyEntry>>(`/v1/${kind}/list`, params)
export const getTagBusinessTypes = () => get<{ types: string[] }>('/v1/tag/business-types')
export const createTaxonomy = (kind: TaxonomyKind, fields: TaxonomyFields) => post(`/v1/${kind}/create`, fields)
export const updateTaxonomy = (kind: TaxonomyKind, id: number, fields: TaxonomyFields) => post(`/v1/${kind}/update`, { id, ...fields })
export const deleteTaxonomy = (kind: TaxonomyKind, id: number) => post(`/v1/${kind}/delete`, { id })
