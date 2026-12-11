import { describe, expect, it } from 'vitest'
import { buildTaskRunDrilldownQuery, parseTaskRunDrilldownQuery } from './taskRunDrilldown'

describe('task run stats drilldown contract', () => {
    it('carries echoed filters and the backend-provided finished-at detail range', () => {
        expect(
            buildTaskRunDrilldownQuery(
                {
                    task_code: 'report:export',
                    kind: 1,
                    source: 1,
                    detail_time_basis: 2,
                    detail_start_time: '2026-09-10 09:00:00',
                    detail_end_time: '2026-09-10 10:59:59',
                },
                4
            )
        ).toEqual({
            tab: 'run',
            task_code: 'report:export',
            kind: '1',
            source: '1',
            status: '4',
            time_basis: '2',
            detail_start_time: '2026-09-10 09:00:00',
            detail_end_time: '2026-09-10 10:59:59',
        })
    })

    it('parses only supported run filters and maps detail dates to the list query range', () => {
        expect(
            parseTaskRunDrilldownQuery({
                task_code: 'report:export',
                kind: '1',
                source: '1',
                status: '7',
                time_basis: '2',
                detail_start_time: '2026-09-10 09:00:00',
                detail_end_time: '2026-09-10 10:59:59',
                ignored: 'value',
            })
        ).toEqual({
            filters: {
                task_code: 'report:export',
                kind: 1,
                source: 1,
                status: 7,
                time_basis: 2,
            },
            dateRange: ['2026-09-10 09:00:00', '2026-09-10 10:59:59'],
        })
    })

    it('rejects unsupported values and incomplete detail ranges', () => {
        expect(
            parseTaskRunDrilldownQuery({
                kind: 'other',
                source: 'other',
                status: '3',
                time_basis: 'updated_at',
                detail_start_time: '2026-09-10 09:00:00',
            })
        ).toEqual({ filters: { status: 3 }, dateRange: null })
    })

    it('优先传递独立的绝对时间边界并原样用于后续明细查询', () => {
        const query = buildTaskRunDrilldownQuery(
            {
                detail_time_basis: 2,
                detail_start_time: '2026-09-10 09:00:00',
                detail_end_time: '2026-09-10 10:59:59',
                detail_start_at: '2026-09-10T09:00:00+08:00',
                detail_end_at: '2026-09-10T10:59:59+08:00',
            },
            4
        )

        expect(query).toEqual({
            tab: 'run',
            status: '4',
            time_basis: '2',
            detail_start_at: '2026-09-10T09:00:00+08:00',
            detail_end_at: '2026-09-10T10:59:59+08:00',
        })
        expect(parseTaskRunDrilldownQuery(query).dateRange).toEqual(['2026-09-10T09:00:00+08:00', '2026-09-10T10:59:59+08:00'])
    })
})
