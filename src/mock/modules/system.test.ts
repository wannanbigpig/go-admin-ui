import { ExportState } from '@/constants/businessEnums'
import { describe, expect, it } from 'vitest'
import { systemMock } from './system'
import type { ExportRecord, ExportSummary } from '@/types/exportCenter'

const handle = (path: string, params?: Record<string, unknown>) => systemMock.find((route) => route.method === 'GET' && route.pattern.test(path))!.handler(params)

describe('development export contract', () => {
    it('返回真实形状的分页和全量汇总，八种状态均可精确筛选', async () => {
        const all = (await handle('/v1/system/export/list')) as { data: ExportRecord[]; total: number; summary: ExportSummary }
        expect(all.summary.total).toBe(all.total)
        expect(await handle('/v1/system/export/summary')).toEqual(all.summary)
        for (const [key, status] of Object.entries(ExportState)) {
            const filtered = (await handle('/v1/system/export/list', { status })) as typeof all
            expect(filtered.total).toBeGreaterThan(0)
            expect(filtered.total).toBe(all.summary[key as keyof typeof ExportState])
            expect(filtered.data.every((row) => row.status === status)).toBe(true)
            expect(filtered.summary).toEqual(all.summary)
        }
        const page = (await handle('/v1/system/export/list', { page: 2, per_page: 1 })) as typeof all
        expect(page.data).toHaveLength(1)
        expect(page.total).toBe(all.total)
        expect(await handle('/v1/system/export/detail', { public_id: page.data[0].public_id })).toEqual(page.data[0])
    })
})

describe('development file filters', () => {
    it('uses numeric categories and storage states for active and deleted files', async () => {
        for (const path of ['/v1/system/file/list', '/v1/system/file/trash/list']) {
            const result = (await handle(path, { file_type: '2,3', storage_status: 3 })) as { list: { file_type: number; storage_status: number }[] }
            expect(result.list.length).toBeGreaterThan(0)
            expect(result.list.every((row) => [2, 3].includes(row.file_type) && row.storage_status === 3)).toBe(true)
            expect(await handle(path, { file_type: '2,3', storage_status: 4 })).toMatchObject({ list: [], total: 0 })
        }
    })
})
