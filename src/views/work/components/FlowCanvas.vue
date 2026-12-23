<template>
    <div class="designer" @keydown="shortcut" @pointerdown.capture="dismissChoice">
        <div class="board">
            <div class="toolbar">
                <span v-if="editable" :draggable="!full" :title="t('work.newStep')" @dragstart="dragStart">
                    <el-button type="primary" plain :disabled="full" @click="add()"> + {{ t('work.approval') }} </el-button>
                </span>
                <el-button v-if="editable" text @click="arrange">{{ t('work.layout') }}</el-button>
                <el-button v-if="editable" text :disabled="!history.length" :icon="RefreshLeft" @click="undo">{{ t('work.undoLink') }}</el-button>
                <el-button v-if="editable && selectedEdge" text type="danger" @click="deleteEdge">{{ t('work.deleteLink') }}</el-button>
                <span class="spacer" />
                <el-button text :aria-label="t('work.zoomOut')" @click="zoomOut()">−</el-button>
                <el-button text :aria-label="t('work.zoomIn')" @click="zoomIn()">+</el-button>
                <el-button text @click="fit">{{ t('work.fit') }}</el-button>
            </div>
            <div ref="stage" class="stage" tabindex="-1" @dragover.prevent @drop.prevent="drop">
                <VueFlow
                    :nodes="nodes"
                    :edges="edges"
                    :delete-key-code="null"
                    :multi-selection-key-code="null"
                    :nodes-draggable="editable"
                    :nodes-connectable="false"
                    :edges-focusable="false"
                    :min-zoom="0.15"
                    :max-zoom="1.6"
                    :zoom-on-double-click="false"
                    @node-click="select($event.node.id)"
                    @node-drag-stop="moved"
                    @edge-click="selectEdge($event.edge.id)"
                    @pane-click="selectedEdge = ''"
                >
                    <template #edge-route="{ id, sourceNode, targetNode, data, markerEnd, style }">
                        <BaseEdge :id="id" :path="connectionPath(sourceNode, targetNode, data)" :marker-end="markerEnd" :style="style" />
                    </template>
                    <template #node-step="{ id, data }">
                        <div
                            class="step"
                            :class="{ active: !selectedEdge && id === selected, terminal: id === 'end', receiving: wire?.target === id }"
                            :data-step="id"
                            role="button"
                            tabindex="0"
                            @keydown.enter.stop="select(id)"
                            @keydown.space.prevent.stop="select(id)"
                        >
                            <div class="heading">
                                <el-icon v-if="id === 'apply'"><Document /></el-icon>
                                <el-icon v-else-if="id === 'end'"><CircleCheck /></el-icon>
                                <el-icon v-else><User /></el-icon>
                                <strong :title="data.title">{{ data.title }}</strong>
                            </div>
                            <div v-if="data.subtitle" class="subtitle">{{ data.subtitle }}</div>
                            <template v-if="editable && id !== 'end'">
                                <span
                                    v-for="side in sides"
                                    :key="side"
                                    class="rim nodrag nopan"
                                    :class="side"
                                    @pointerdown.stop.prevent="beginWire($event, id, side)"
                                    @pointermove="moveWire"
                                    @pointerup="finishWire"
                                    @pointercancel="cancelWire"
                                    @lostpointercapture="!wire?.choosing && cancelWire()"
                                />
                            </template>
                        </div>
                    </template>
                </VueFlow>
                <svg v-if="wire" class="preview" aria-hidden="true">
                    <line :x1="wire.start.x" :y1="wire.start.y" :x2="wire.end.x" :y2="wire.end.y" />
                    <circle v-if="wire.target" :cx="wire.end.x" :cy="wire.end.y" r="4" />
                </svg>
                <div
                    v-if="wire?.choosing"
                    class="choice"
                    :style="{ left: Math.max(124, Math.min(wire.end.x, (stage?.clientWidth ?? 0) - 124)) + 'px', top: Math.max(0, Math.min(wire.end.y + 10, (stage?.clientHeight ?? 0) - 105)) + 'px' }"
                    role="group"
                    :aria-label="t('work.chooseLink')"
                >
                    <strong>{{ t('work.chooseLink') }}</strong>
                    <div>
                        <el-button
                            v-for="action in actions"
                            :key="action"
                            size="small"
                            :type="action === 'approve' ? 'success' : 'danger'"
                            plain
                            :disabled="!allowed(wire.source, action, wire.target)"
                            @click="choose(action)"
                        >
                            {{ destination(action) ? t('work.replaceLink') + ' ' : '' }}{{ t(`work.action.${action}`) }}
                        </el-button>
                        <el-button size="small" text @click="cancelWire">{{ t('work.cancelLink') }}</el-button>
                    </div>
                </div>
            </div>
            <small v-if="editable">{{ t('work.connectHint') }}</small>
        </div>
        <aside>
            <template v-if="selected === 'apply'">
                <h3>{{ t('work.fields') }}</h3>
                <el-button link type="primary" @click="emit('form')">{{ t('work.configureFields') }}</el-button>
            </template>
            <h3 v-else-if="selected === 'end'">{{ t('work.end') }}</h3>
            <h3 v-else>{{ t('work.approval') }}</h3>
            <template v-if="selected !== 'end'">
                <el-form-item v-if="keys.length" :label="t('work.target')" required>
                    <el-select v-bind="panelSelectProps" :model-value="destination('approve')" @update:model-value="link(selected, 'approve', $event)">
                        <el-option v-for="item in forward" :key="item.id" :label="item.data.title" :value="item.id" />
                    </el-select>
                </el-form-item>
                <template v-if="selected !== 'apply'">
                    <el-form-item :label="t('work.rejectTarget')">
                        <el-select v-bind="panelSelectProps" :model-value="destination('reject') || '_none'" @update:model-value="link(selected, 'reject', $event === '_none' ? '' : $event)">
                            <el-option value="_none" :label="t('work.noRejectEdge')" />
                            <el-option v-for="item in backward" :key="item.id" :label="item.data.title" :value="item.id" />
                        </el-select>
                    </el-form-item>
                    <slot :selected="selected" :keys="keys" />
                    <div v-if="editable" class="actions">
                        <el-button link type="primary" :disabled="full" @click="add(undefined, selected)">{{ t('work.copyNode') }}</el-button>
                        <el-button link type="danger" @click="remove">{{ t('work.remove') }}</el-button>
                    </div>
                </template>
            </template>
        </aside>
    </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { CircleCheck, Document, RefreshLeft, User } from '@element-plus/icons-vue'
import { BaseEdge, MarkerType, VueFlow, useNodesInitialized, useVueFlow, type NodeDragEvent } from '@vue-flow/core'
import '@vue-flow/core/dist/style.css'
import { anchorAt, anchorPoint, connectionPath } from '@/modules/work/flowConnections'
import type { FlowAnchor, FlowDefinition, FlowEdge, FlowPoint } from '@/api/workflow'
import { panelSelectProps } from '@/modules/shared/form'
import { approvalPath, graphView, layout, nodeKeys } from '@/modules/work/flowGraph'

const props = defineProps<{ editable: boolean }>()
const emit = defineEmits<{ form: [] }>()
const draft = defineModel<FlowDefinition>({ required: true })
const { t } = useI18n()
const { fitView, zoomIn, zoomOut, project, vueFlowRef, viewportHelper } = useVueFlow()
const keys = computed(() => nodeKeys(draft.value))
const graph = computed(() => graphView(draft.value))
const selected = ref(keys.value[0] || 'apply')
const full = computed(() => keys.value.length >= 30)
const path = computed(() => approvalPath(graph.value.edges, keys.value.length))
const nodes = computed(() =>
    ['apply', ...keys.value, 'end'].map((id, i) => {
        const node = draft.value.nodes[i - 1]
        const title = node ? node.name || t('work.nodeIndex', { n: i }) : t(id === 'apply' ? 'work.fields' : 'work.end')
        const subtitle = node ? t(`work.modes.${node.assignee_mode}`) : id === 'apply' ? t('work.fieldCount', { n: draft.value.fields.length }) : ''
        return { id, type: 'step', position: { ...graph.value.positions[id] }, data: { node: !!node, title, subtitle } }
    })
)
const stage = ref<HTMLElement>()
const selectedEdge = ref('')
const history = ref<FlowEdge[][]>([])
const sides = ['top', 'right', 'bottom', 'left'] as const
const actions = ['approve', 'reject'] as const
const wire = ref<{
    pointerId: number
    source: string
    source_anchor: FlowAnchor
    target: string
    target_anchor?: FlowAnchor
    start: FlowPoint
    end: FlowPoint
    choosing: boolean
}>()
const forward = computed(() => nodes.value.filter((n) => n.id !== 'apply' && n.id !== selected.value && !(selected.value === 'apply' && n.id === 'end')))
const backward = computed(() => nodes.value.filter((n) => canReject(selected.value, n.id)))
const edges = computed(() =>
    graph.value.edges.map((e) => {
        const id = edgeId(e)
        const active = selectedEdge.value === id
        const reject = e.action === 'reject'
        const color = reject ? 'var(--el-color-danger)' : 'var(--el-color-success)'
        return {
            id,
            source: e.source,
            target: e.target,
            type: 'route',
            data: e,
            selectable: false,
            style: { stroke: color, strokeWidth: active ? 3 : 2, strokeDasharray: reject ? '6 4' : 'none', filter: active ? 'drop-shadow(0 0 3px var(--el-color-primary))' : 'none' },
            markerEnd: { type: MarkerType.ArrowClosed, color },
        }
    })
)

// 切换标签时节点可能比视口先完成测量，等两者都就绪再缩放。
const initialized = useNodesInitialized()
watch(
    () => initialized.value && viewportHelper.value.viewportInitialized,
    (ready) => {
        if (ready) fit()
    },
    { flush: 'post' }
)
function fit() {
    void fitView({ padding: 0.1, maxZoom: 1 })
}
function select(id: string) {
    selectedEdge.value = ''
    selected.value = id
}
function destination(action: FlowEdge['action']) {
    return graph.value.edges.find((e) => e.source === selected.value && e.action === action)?.target
}
function canReject(source: string, target: string) {
    const order = path.value
    return target === 'end' || (source !== target && (!order || order.indexOf(target) < order.indexOf(source)))
}
function update(edges: FlowEdge[], positions = graph.value.positions, items = draft.value.nodes.map((n, i) => ({ ...n, key: keys.value[i] }))) {
    if (!props.editable) return
    draft.value = { ...draft.value, nodes: items, graph: { edges, positions } }
}
function moved({ node }: NodeDragEvent) {
    select(node.id)
    update(graph.value.edges, { ...graph.value.positions, [node.id]: { ...node.position } })
}
function arrange() {
    update(graph.value.edges, layout(path.value?.slice(1) ?? keys.value))
    void nextTick(fit)
}
function edgeId(edge: FlowEdge) {
    return edge.source + '-' + edge.action
}
function selectEdge(id: string) {
    if (!props.editable) return
    selectedEdge.value = id
    stage.value?.focus({ preventScroll: true })
}
function changeEdges(links: FlowEdge[]) {
    // 连线操作只替换数组，不回滚节点坐标、名称或经办人配置。
    history.value.push(graph.value.edges)
    update(links)
    selectedEdge.value = ''
    stage.value?.focus({ preventScroll: true })
}
function undo() {
    if (!props.editable) return
    const previous = history.value.pop()
    if (previous) update(previous)
    selectedEdge.value = ''
    stage.value?.focus({ preventScroll: true })
}
function deleteEdge() {
    if (!props.editable || !selectedEdge.value) return
    changeEdges(graph.value.edges.filter((e) => edgeId(e) !== selectedEdge.value))
}
function shortcut(event: KeyboardEvent) {
    if (!props.editable || event.isComposing || event.defaultPrevented || (event.target as Element).closest('input, textarea, select, [contenteditable], [role="combobox"]')) return
    if (event.key === 'Escape' && (wire.value || selectedEdge.value)) {
        cancelWire()
        selectedEdge.value = ''
    } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z' && (wire.value || history.value.length)) {
        if (wire.value) cancelWire()
        else undo()
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedEdge.value) {
        deleteEdge()
    } else return
    event.preventDefault()
    event.stopPropagation()
}
function allowed(source: string, action: FlowEdge['action'], target: string) {
    if (action === 'reject') return source !== 'apply' && canReject(source, target)
    return source !== target && target !== 'apply' && !(source === 'apply' && target === 'end')
}
function link(source: string, action: FlowEdge['action'], target: string, anchors?: Pick<FlowEdge, 'source_anchor' | 'target_anchor'>) {
    if (!props.editable) return
    if (target && !allowed(source, action, target)) return ElMessage.warning(t(action === 'reject' ? 'work.rejectError' : 'work.routeError'))
    const links = graph.value.edges.filter((e) => e.source !== source || e.action !== action)
    if (target) links.push({ source, target, action, ...anchors })
    changeEdges(links)
    select(source)
}
function beginWire(event: PointerEvent, source: string, side: FlowAnchor['side']) {
    if (event.button !== 0 || !event.isPrimary || !stage.value) return
    const rim = event.currentTarget as HTMLElement
    const box = rim.parentElement!.getBoundingClientRect()
    const origin = stage.value.getBoundingClientRect()
    const source_anchor = anchorAt(box, { x: event.clientX, y: event.clientY }, side)
    const point = anchorPoint(box, source_anchor)
    const start = { x: point.x - origin.x, y: point.y - origin.y }
    select(source)
    stage.value.focus({ preventScroll: true })
    rim.setPointerCapture(event.pointerId)
    wire.value = { pointerId: event.pointerId, source, source_anchor, target: '', start, end: start, choosing: false }
}
function moveWire(event: PointerEvent) {
    const w = wire.value
    if (!stage.value || !w || w.choosing || event.pointerId !== w.pointerId) return
    const origin = stage.value.getBoundingClientRect()
    const point = { x: event.clientX, y: event.clientY }
    w.target = ''
    w.end = { x: point.x - origin.x, y: point.y - origin.y }
    for (const element of stage.value.querySelectorAll<HTMLElement>('[data-step]')) {
        const id = element.dataset.step!
        if (id === w.source || (w.source === 'apply' && id === 'end')) continue
        const box = element.getBoundingClientRect()
        if (point.x < box.left - 8 || point.x > box.right + 8 || point.y < box.top - 8 || point.y > box.bottom + 8) continue
        w.target = id
        w.target_anchor = anchorAt(box, point)
        const end = anchorPoint(box, w.target_anchor)
        w.end = { x: end.x - origin.x, y: end.y - origin.y }
        break
    }
}
function finishWire(event: PointerEvent) {
    if (event.pointerId !== wire.value?.pointerId) return
    moveWire(event)
    if (!wire.value.target) return cancelWire()
    if (wire.value.source === 'apply') return choose('approve')
    wire.value.choosing = true
}
function choose(action: FlowEdge['action']) {
    if (!wire.value) return
    const { source, target, source_anchor, target_anchor } = wire.value
    cancelWire()
    link(source, action, target, { source_anchor, target_anchor })
}
function cancelWire() {
    wire.value = undefined
}
function dismissChoice(event: PointerEvent) {
    if (wire.value?.choosing && !(event.target as Element).closest('.choice')) cancelWire()
}
function dragStart(event: DragEvent) {
    event.dataTransfer?.setData('application/x-approval', 'approval')
}
function drop(event: DragEvent) {
    if (!vueFlowRef.value || event.dataTransfer?.getData('application/x-approval') !== 'approval') return
    const box = vueFlowRef.value.getBoundingClientRect()
    const point = project({ x: event.clientX - box.left, y: event.clientY - box.top })
    add({ x: point.x - 110, y: point.y - 45 })
}
function add(position?: FlowPoint, copy?: string) {
    if (!props.editable || full.value) return
    let seq = 1
    while (keys.value.includes('n' + seq)) seq++
    const key = 'n' + seq
    const items = draft.value.nodes.map((node, i) => ({ ...node, key: keys.value[i] }))
    const original = items.find((n) => n.key === copy)
    items.push(original ? { ...original, key, name: '' } : { key, name: '', dept_mode: 'applicant', dept_id: 0, assignee_mode: 'department', user_id: 0, position_id: 0 })
    const { positions, edges } = graph.value
    const end = positions.end
    const links = edges.map((e) => (e.action === 'approve' && e.target === 'end' ? { ...e, target: key } : e))
    links.push({ source: key, target: 'end', action: 'approve' })
    history.value = []
    update(links, { ...positions, [key]: position ?? end, end: position ? end : { x: end.x, y: end.y + 148 } }, items)
    select(key)
}
function remove() {
    const key = selected.value
    const items = draft.value.nodes.map((node, i) => ({ ...node, key: keys.value[i] })).filter((n) => n.key !== key)
    const positions = { ...graph.value.positions }
    delete positions[key]
    const next = destination('approve')
    const links = graph.value.edges.filter((e) => e.source !== key && (e.target !== key || (e.action === 'approve' && next))).map((e) => (e.target === key ? { ...e, target: next! } : e))
    history.value = []
    update(links, positions, items)
    select(items[0]?.key || 'apply')
}
</script>
<style scoped>
.designer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    overflow: hidden;
}
.board {
    min-width: 0;
    display: flex;
    flex-direction: column;
}
.toolbar,
.heading,
.actions {
    display: flex;
    align-items: center;
    gap: 8px;
}
.toolbar {
    padding: 10px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--el-border-color-lighter);
}
.toolbar .el-button {
    margin: 0;
    padding: 6px 9px;
}
.spacer {
    flex: 1;
}
.stage {
    flex: 1;
    min-height: clamp(360px, calc(100dvh - 315px), 800px);
    background-color: var(--el-fill-color-extra-light);
    background-image: radial-gradient(var(--el-border-color) 1px, transparent 1px);
    background-size: 18px 18px;
    position: relative;
}
.stage :deep(.vue-flow) {
    position: absolute;
    inset: 0;
}
.step {
    position: relative;
    width: 220px;
    box-sizing: border-box;
    padding: 10px 16px;
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    background: var(--el-bg-color);
    box-shadow: var(--el-box-shadow-lighter);
    font-size: 14px;
    color: var(--el-text-color-primary);
}
.step.active {
    border-color: var(--el-color-primary);
    box-shadow: 0 0 0 3px var(--el-color-primary-light-8);
}
.heading .el-icon {
    color: var(--el-color-primary);
    font-size: 18px;
}
.terminal .heading {
    justify-content: center;
}
.terminal .el-icon {
    color: var(--el-color-success);
}
.heading strong {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.subtitle {
    color: var(--el-text-color-secondary);
    margin: 5px 0 0 26px;
    font-size: 12px;
}
.stage:focus {
    outline: none;
}
.stage :deep(.vue-flow__edge) {
    cursor: pointer;
}
.rim {
    position: absolute;
    cursor: crosshair;
    touch-action: none;
}
.rim.top,
.rim.bottom {
    left: 0;
    right: 0;
    height: 12px;
}
.rim.left,
.rim.right {
    top: 0;
    bottom: 0;
    width: 12px;
}
.rim.top {
    top: -6px;
}
.rim.right {
    right: -6px;
}
.rim.bottom {
    bottom: -6px;
}
.rim.left {
    left: -6px;
}
.rim:hover::after {
    content: '';
    position: absolute;
    inset: 5px;
    background: var(--el-color-primary);
    border-radius: 2px;
}
.step.receiving {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}
.preview {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    stroke: var(--el-color-primary);
    stroke-width: 2;
    fill: var(--el-bg-color);
}
.preview line {
    stroke-dasharray: 5 3;
}
.choice {
    position: absolute;
    transform: translateX(-50%);
    width: min(248px, 100%);
    box-sizing: border-box;
    padding: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    box-shadow: var(--el-box-shadow);
    font-size: 13px;
}
.choice > div {
    display: flex;
    margin-top: 8px;
    gap: 4px;
    flex-wrap: wrap;
}
.choice .el-button {
    margin: 0;
}
aside {
    border-left: 1px solid var(--el-border-color);
    padding: 16px;
    min-width: 0;
    box-sizing: border-box;
    max-height: max(450px, calc(100dvh - 220px));
    overflow: auto;
}
h3 {
    color: var(--el-text-color-primary);
    font-size: 15px;
    margin: 0 0 16px;
}
aside :deep(.el-form-item) {
    margin-bottom: 12px;
}
aside :deep(.el-form-item__label) {
    margin-bottom: 4px;
}
aside > .el-button {
    margin-bottom: 18px;
}
small {
    padding: 10px 14px;
    color: var(--el-text-color-regular);
    border-top: 1px solid var(--el-border-color-lighter);
}
.actions {
    justify-content: space-between;
}
@media (max-width: 780px) {
    .designer {
        grid-template-columns: minmax(0, 1fr);
    }
    aside {
        border-left: none;
        border-top: 1px solid var(--el-border-color);
        max-height: none;
    }
    .toolbar {
        gap: 3px;
        padding: 8px;
    }
    .toolbar .el-button {
        font-size: 13px;
        padding: 6px;
    }
    .stage {
        min-height: 380px;
    }
}
</style>
