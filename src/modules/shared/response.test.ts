import { describe, expect, expectTypeOf, it } from 'vitest'
import { extractListData, normalizeArrayData, normalizeDetailData, normalizeListData, unwrapResponseData } from '@/modules/shared/response'

describe('modules/shared/response.ts', () => {
    it('unwrapResponseData 应返回 result 载荷', () => {
        const result = unwrapResponseData({ result: { id: 1 } })
        expectTypeOf(result).toEqualTypeOf<{ id: number }>()
        expect(result).toEqual({ id: 1 })
    })

    it('unwrapResponseData 对带额外字段的响应只解包一层，保留空值和 0', () => {
        const payload = { result: 0 }
        const result = unwrapResponseData({ code: 0, result: payload })
        expectTypeOf(result).toEqualTypeOf<typeof payload>()
        expect(result).toBe(payload)
        expect(unwrapResponseData(payload)).toBe(0)
        expect(unwrapResponseData({ result: null })).toBeNull()
        expect(unwrapResponseData({ result: undefined })).toBeUndefined()
    })

    it('unwrapResponseData 兼容显式泛型和两种响应格式的联合类型', () => {
        type Row = { id: number }
        const row = { id: 1 }
        const unwrap = (response: Row | { result: Row }) => unwrapResponseData(response)
        expectTypeOf(unwrap).returns.toEqualTypeOf<Row>()
        expect(unwrap(row)).toBe(row)
        expect(unwrap({ result: row })).toBe(row)
        expect(unwrapResponseData<Row>(row)).toBe(row)
        expect(unwrapResponseData<Row>({ result: row })).toBe(row)
    })

    it('unwrapResponseData 原样返回数组，即使它有 result 属性', () => {
        const rows = Object.assign([1, 2], { result: 0 })
        const result = unwrapResponseData(rows)
        expectTypeOf(result).toEqualTypeOf<typeof rows>()
        expect(result).toBe(rows)
    })

    it('normalizeDetailData 应处理 fallback、数组和嵌套 data', () => {
        expect(normalizeDetailData(null, { id: 0 })).toEqual({ id: 0 })
        expect(normalizeDetailData([{ id: 2 }], { id: 0 })).toEqual({ id: 2 })
        expect(normalizeDetailData({ data: { id: 3 } }, { id: 0 })).toEqual({ id: 3 })
        expect(normalizeDetailData({ code: 0, msg: 'OK', data: { id: 4 } }, { id: 0 })).toEqual({ id: 4 })
        // 业务实体自身包含 data 属性时不应被解包掉
        expect(normalizeDetailData({ id: 5, name: 'report', data: { foo: 'bar' } }, { id: 0, name: '', data: {} })).toEqual({
            id: 5,
            name: 'report',
            data: { foo: 'bar' },
        })
    })

    it('normalizeArrayData 应处理数组和 data 数组结构', () => {
        expect(normalizeArrayData<number>([1, 2, 3])).toEqual([1, 2, 3])
        expect(normalizeArrayData<number>({ data: [4, 5] })).toEqual([4, 5])
        expect(normalizeArrayData<number>({})).toEqual([])
    })

    it('normalizeListData 应处理 list 分页结构', () => {
        const result = normalizeListData<{ id: number }>({
            list: [{ id: 1 }],
            total: 10,
            page: 2,
            pageSize: 20,
        })

        expect(result).toEqual({
            list: [{ id: 1 }],
            total: 10,
            page: 2,
            pageSize: 20,
        })
    })

    it('normalizeListData 应处理 Laravel 风格分页结构', () => {
        const result = normalizeListData<{ id: number }>({
            data: [{ id: 7 }],
            total: 1,
            current_page: 3,
            per_page: 50,
        })

        expect(result).toEqual({
            list: [{ id: 7 }],
            total: 1,
            page: 3,
            pageSize: 50,
        })
    })

    it('normalizeListData 应处理 data.list 嵌套分页结构', () => {
        const result = normalizeListData<{ id: number }>({
            data: {
                list: [{ id: 9 }],
                total: 8,
                current_page: 4,
                per_page: 30,
            },
        })

        expect(result).toEqual({
            list: [{ id: 9 }],
            total: 8,
            page: 4,
            pageSize: 30,
        })
    })

    it('extractListData 应兼容 list / data / data.list', () => {
        expect(extractListData<number>({ list: [1, 2] })).toEqual([1, 2])
        expect(extractListData<number>({ data: [3, 4] })).toEqual([3, 4])
        expect(
            extractListData<number>({
                data: {
                    list: [5, 6],
                },
            })
        ).toEqual([5, 6])
    })

    it('空列表保留原数组和字段优先级，无效响应的兜底数组相互独立', () => {
        const rows: number[] = []
        for (const payload of [rows, { list: rows, data: [1] }, { data: rows }, { data: { list: rows } }]) {
            expect(extractListData<number>({ result: payload })).toBe(rows)
        }
        const fallback = extractListData<number>(null)
        fallback.push(1)
        expect(extractListData<number>(undefined)).toEqual([])
    })

    it('normalizeListData 在无效输入时应返回空结果', () => {
        const result = normalizeListData<{ id: number }>('invalid')
        expect(result).toEqual({
            list: [],
            total: 0,
            page: 1,
            pageSize: 10,
        })
    })
})
