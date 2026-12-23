import { describe, expect, it } from 'vitest'
import type { FlowDefinition, FlowNode } from '@/api/workflow'
import { approvalPath, graphIssue, graphView, rejectionLabel } from './flowGraph'

const step: FlowNode = { name: '一审', dept_mode: 'applicant', dept_id: 0, assignee_mode: 'department', position_id: 0, user_id: 0 }
const draft: FlowDefinition = { fields: [], department_ids: [], nodes: [step, { ...step, name: '二审' }] }

describe('审批图', () => {
    it('只读打开旧流程时推导通过线，不修改原始草稿', () => {
        const graph = graphView(draft)
        expect(graph.edges.map((e) => e.target)).toEqual(['n1', 'n2', 'end'])
        expect(approvalPath(graph.edges, 2)).toEqual(['apply', 'n1', 'n2'])
        expect(draft.graph).toBeUndefined()
        expect(step.key).toBeUndefined()
    })

    it('按通过线判断拒绝去向，阻止跳步、成环或断线', () => {
        const graph = graphView(draft)
        const form = { ...draft, graph, nodes: [{ ...step, key: 'n2' }, { ...step, key: 'n1' }] }
        graph.edges.push({ source: 'n2', target: 'n1', action: 'reject' })
        expect(graphIssue(form)).toBeUndefined()
        expect(rejectionLabel(form, 0, (key) => key)).toBe('work.rejectNode')
        graph.edges[3].target = 'end'
        expect(graphIssue(form)).toBeUndefined()
        expect(rejectionLabel(form, 0, (key) => key)).toBe('work.rejectEnd')
        graph.edges[3].target = 'apply'
        expect(rejectionLabel(form, 0, (key) => key)).toBe('work.rejectApply')
        graph.edges[3].source = 'n1'
        graph.edges[3].target = 'n2'
        expect(graphIssue(form)).toBe('rejectError')
        graph.edges[2].target = 'n1'
        expect(graphIssue(form)).toBe('routeError')
        graph.edges.splice(1, 1)
        expect(graphIssue(form)).toBe('routeError')
    })
})
