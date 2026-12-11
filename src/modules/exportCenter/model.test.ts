import { describe, expect, it } from 'vitest'
import { applyExportProgressEvent, canDownloadExportRecord, isExportRecordExpired, resolveExportRecordSort } from './model'
import type { ExportRecord } from '@/types/exportCenter'

describe('export center realtime progress', () => {
    it('只更新 public_id 匹配的导出记录', () => {
        const records: ExportRecord[] = [
            { public_id: 'export-101', status: 2, progress: 10, processed_count: 10, total_count: 100 },
            { public_id: 'export-102', status: 1, progress: 0 },
        ]

        const updated = applyExportProgressEvent(records, {
            public_id: 'export-101',
            status: 2,
            progress: 48,
            processed_count: 48,
            total_count: 100,
            stage: 2,
            received_at: Date.now(),
        })

        expect(updated[0]).toMatchObject({ progress: 48, processed_count: 48, total_count: 100, stage: 2 })
        expect(updated[1]).toBe(records[1])
        expect(records[0].progress).toBe(10)
    })
    it('迟到的进度不能覆盖已结束的导出', () => {
        for (const status of [3, 4, 5, 7, 8] as const) {
            const record: ExportRecord = { public_id: 'export-101', status, stage: status }
            const [updated] = applyExportProgressEvent([record], { public_id: record.public_id, status: 2, stage: 2, progress: 1, received_at: Date.now() })
            expect(updated).toBe(record)
        }
    })

})

describe('export record download availability', () => {
    it('disables download after the exported file expires', () => {
        const record: ExportRecord = {
            public_id: 'export-101',
            file_uuid: 'file-uuid',
            download_ready: true,
            file_expires_at: '2026-09-18 10:00:00',
        }

        expect(isExportRecordExpired(record, new Date('2026-09-18T10:00:01').getTime())).toBe(true)
        expect(canDownloadExportRecord({ ...record, file_expired: true })).toBe(false)
    })

    it('respects an explicit backend download_ready=false result', () => {
        expect(canDownloadExportRecord({ file_uuid: 'file-uuid', download_ready: false })).toBe(false)
    })

    it('uses the backend expiration state even if the browser parses the time as expired', () => {
        const record = { file_uuid: 'file-uuid', download_ready: true, file_expired: false, file_expires_at: '2026-09-18 10:00:00' }
        expect(isExportRecordExpired(record, new Date('2026-09-19T00:00:00Z').getTime())).toBe(false)
        expect(canDownloadExportRecord({ ...record, file_expires_at: '2000-01-01 00:00:00' })).toBe(true)
    })
})

describe('export record sorting', () => {
    it('maps only supported table columns to server sorting', () => {
        expect(resolveExportRecordSort('created_at', 'ascending')).toEqual({ sort_by: 1, sort_order: 1 })
        expect(resolveExportRecordSort('finished_at', 'descending')).toEqual({ sort_by: 2, sort_order: 2 })
        expect(resolveExportRecordSort('file_size', 'ascending')).toEqual({ sort_by: 3, sort_order: 1 })
        expect(resolveExportRecordSort('file_size', null)).toEqual({ sort_by: null, sort_order: null })
        expect(resolveExportRecordSort('file_name', 'ascending')).toBeNull()
    })
})
