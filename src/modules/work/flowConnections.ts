import { getSmoothStepPath, Position, type GraphNode } from '@vue-flow/core'
import type { FlowAnchor, FlowEdge, FlowPoint } from '@/api/workflow'

const directions = { top: Position.Top, bottom: Position.Bottom, left: Position.Left, right: Position.Right }
type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>

// 端点使用边长比例，节点移动、缩放和内容高度变化时仍贴在同一位置。
export function anchorAt(box: Box, point: FlowPoint, side?: FlowAnchor['side']): FlowAnchor {
    const x = point.x - box.x,
        y = point.y - box.y
    if (!side) {
        const dx = Math.min(x, box.width - x),
            dy = Math.min(y, box.height - y)
        side = dx < dy ? (x < box.width / 2 ? 'left' : 'right') : y < box.height / 2 ? 'top' : 'bottom'
    }
    const fraction = side === 'left' || side === 'right' ? y / box.height : x / box.width
    return { side, offset: Math.min(1, Math.max(0, fraction)) }
}

export function anchorPoint(box: Box, anchor: FlowAnchor) {
    const { side, offset } = anchor
    return {
        x: box.x + box.width * (side === 'left' ? 0 : side === 'right' ? 1 : offset),
        y: box.y + box.height * (side === 'top' ? 0 : side === 'bottom' ? 1 : offset),
    }
}

function nodeBox(node: GraphNode) {
    return { ...node.computedPosition, ...node.dimensions }
}

export function connectionPath(source: GraphNode, target: GraphNode, edge: FlowEdge) {
    const reject = edge.action === 'reject'
    const start: FlowAnchor = edge.source_anchor ?? (reject ? { side: 'right', offset: 0.75 } : { side: 'bottom', offset: 0.5 })
    const end: FlowAnchor = edge.target_anchor ?? (reject ? { side: 'right', offset: 0.25 } : { side: 'top', offset: 0.5 })
    const a = anchorPoint(nodeBox(source), start)
    const b = anchorPoint(nodeBox(target), end)
    return getSmoothStepPath({
        sourceX: a.x,
        sourceY: a.y,
        sourcePosition: directions[start.side],
        targetX: b.x,
        targetY: b.y,
        targetPosition: directions[end.side],
        borderRadius: 8,
        offset: 26,
    })[0]
}
