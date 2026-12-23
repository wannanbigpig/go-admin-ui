import { expectTypeOf, it } from 'vitest'
import type { PageParams } from '@/types/common'
import type ProTable from './index.vue'
import type { ProTableColumns, ProTableSearchField, ProTableSearchSchema } from './types'

interface Query extends PageParams {
    keyword: string
    status?: 0 | 1 | null
    enabled: boolean
    dateRange: string[]
}

it('搜索字段只允许查询模型声明的键，选项值跟随对应字段', () => {
    type Field = ProTableSearchSchema<Query>[number]
    expectTypeOf<Field['prop']>().toEqualTypeOf<'page' | 'per_page' | 'keyword' | 'status' | 'enabled' | 'dateRange'>()
    expectTypeOf<{ prop: 'statsu' }>().not.toExtend<Field>()
    expectTypeOf<{ prop: 'status'; options: [{ label: string; value: '0' }] }>().not.toExtend<Field>()
    expectTypeOf<{ prop: 'status'; options: [{ label: string; value: 2 }] }>().not.toExtend<Field>()

    const fields = [
        { prop: 'keyword', type: 'input' },
        { prop: 'status', type: 'select', options: [{ label: '停用', value: 0 }] },
        { prop: 'enabled', type: 'select', options: [{ label: '否', value: false }] },
        { prop: 'dateRange', type: 'daterange' },
    ] satisfies ProTableSearchSchema<Query>
    expectTypeOf(fields).toExtend<ProTableSearchField[]>()
})

it('组件与列内搜索均校验查询字段、控件和选项值，展示列不要求查询字段', () => {
    type Row = { name: string; status: number }
    type Props = Parameters<typeof ProTable<Row, Query>>[0]
    type Schema = NonNullable<Props['searchSchema']>
    type Columns = NonNullable<Props['columns']>
    expectTypeOf<[{ prop: 'statsu' }]>().not.toExtend<Schema>()
    expectTypeOf<[{ prop: 'status'; type: 'daterange' }]>().not.toExtend<Schema>()
    expectTypeOf<[{ prop: 'dateRange'; type: 'input' }]>().not.toExtend<Schema>()
    expectTypeOf<[{ prop: 'name'; h_label: string }]>().toExtend<Columns>()
    expectTypeOf<[{ prop: 'name'; h_label: string; search: { type: 'input' } }]>().not.toExtend<Columns>()
    type StatusColumn<Value> = [{ prop: 'status'; h_label: string; search: { type: 'select'; options: [{ label: string; value: Value }] } }]
    expectTypeOf<StatusColumn<0>>().toExtend<Columns>()
    expectTypeOf<StatusColumn<2>>().not.toExtend<Columns>()
    expectTypeOf<StatusColumn<false>>().not.toExtend<ProTableColumns<Row>>()
    expectTypeOf<Parameters<NonNullable<Props['onSearch']>>[0]>().toEqualTypeOf<Partial<Query>>()
})
