import type { FlowDefinition, FlowEdge, FlowGraph, FlowPoint } from '@/api/workflow'

export function nodeKeys(draft: FlowDefinition) {
    return draft.nodes.map((node, index) => (draft.graph ? node.key! : 'n' + (index + 1)))
}

export function layout(keys: string[]): Record<string, FlowPoint> {
    return Object.fromEntries(['apply', ...keys, 'end'].map((key, i) => [key, { x: 0, y: i ? i * 148 - 40 : 0 }]))
}

// 旧模板在首次调整画布前只生成视图，不把布局写进草稿。
export function graphView(draft: FlowDefinition): Required<FlowGraph> {
    const keys = nodeKeys(draft)
    const targets = [...keys, 'end']
    return {
        positions: { ...layout(keys), ...draft.graph?.positions },
        edges: draft.graph?.edges ?? ['apply', ...keys].map((source, i) => ({ source, target: targets[i], action: 'approve' })),
    }
}

export function approvalPath(edges: FlowEdge[], count: number) {
    const pass = new Map(edges.filter((e) => e.action === 'approve').map((e) => [e.source, e.target]))
    const path = ['apply']
    while (path.length <= count) {
        const next = pass.get(path[path.length - 1])
        if (!next || next === 'end' || path.includes(next)) return
        path.push(next)
    }
    if (pass.get(path[path.length - 1]) === 'end') return path
}

export function graphIssue(draft: FlowDefinition) {
    if (!draft.graph) return
    const path = approvalPath(draft.graph.edges, draft.nodes.length)
    if (!path) return 'routeError'
    if (draft.graph.edges.some((e) => e.action === 'reject' && e.target !== 'end' && path.indexOf(e.target) >= path.indexOf(e.source))) return 'rejectError'
}

export function rejectionLabel(draft: FlowDefinition, index: number, t: (key: string, args?: Record<string, string>) => string) {
    const key = draft.nodes[index]?.key
    const target = draft.graph?.edges.find((e) => e.source === key && e.action === 'reject')?.target
    if (!target || target === 'end') return t('work.rejectEnd')
    if (target === 'apply') return t('work.rejectApply')
    return t('work.rejectNode', { name: draft.nodes.find((n) => n.key === target)?.name ?? '' })
}
