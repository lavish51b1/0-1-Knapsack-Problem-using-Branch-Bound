/**
 * visualizer.js
 * Renders the Best-First Branch & Bound State-Space Tree, Priority Queue,
 * Live Inspection Panels, Playback Controls, Zoom/Pan, and Final Results.
 */

(function (global) {
    'use strict';

    const NODE_W = 182;
    const NODE_H = 118;
    const H_GAP = 24;
    const V_GAP = 66;
    const STAGE_PAD = 28;
    const SINGLE_OFFSET = 56;

    const SPEED_MS = {
        '0.5': 2200,
        '1': 1200,
        '1.5': 800,
        '2': 500
    };

    const STATUS_META = {
        current: { label: 'CURRENT', icon: '▶' },
        queued: { label: 'QUEUED', icon: '◷' },
        expanded: { label: 'EXPANDED', icon: '✓' },
        pruned: { label: 'PRUNED', icon: '✕' },
        best: { label: 'BEST', icon: '★' },
        optimal: { label: 'OPTIMAL', icon: '★' }
    };

    class KnapsackVisualizer {
        constructor(dom, algo) {
            this.dom = dom;
            this.algo = algo;
            this.trace = null;
            this.currentStepIdx = 0;
            this.zoom = 1;
            this.isPlaying = false;
            this.timerId = null;
            this.speed = '1';
            this.onStateChange = null;
        }

        /**
         * Loads a new execution trace from solveKnapsackBranchAndBound and renders Step 1.
         */
        setTrace(trace) {
            this.pause();
            this.trace = trace;
            this.currentStepIdx = 0;
            this.zoom = 1;
            this._renderOrderNotice();
            this.goToStep(0);
            this._autoFitOnStart();
        }

        _autoFitOnStart() {
            // Keep 1.0x for compact trees; if final tree is wider than viewport, still start clean at 1.0x
            this._applyZoom();
        }

        _renderOrderNotice() {
            const box = this.dom.orderNotice;
            if (!box || !this.trace) return;

            const orderList = this.trace.sortedItems
                .map((it) => `Item ${it.originalId} (P/W = ${this.algo.formatMetric(it.ratio)})`)
                .join(' → ');

            if (this.trace.orderChanged) {
                box.innerHTML = `
                    <strong>Internal Ordering Active:</strong> Items are internally ordered by profit/weight ratio for efficient bound calculation. Original item IDs are preserved.<br>
                    <span class="mono muted-text">Order: ${orderList}</span>
                `;
                box.classList.remove('hidden');
            } else {
                box.innerHTML = `
                    <strong>Bound Ordering:</strong> Items are already in non-increasing profit/weight ratio order (${orderList}). Original item IDs are preserved.
                `;
                box.classList.remove('hidden');
            }
        }

        goToStep(index) {
            if (!this.trace || !this.trace.steps.length) return;
            const maxIdx = this.trace.steps.length - 1;
            this.currentStepIdx = Math.max(0, Math.min(index, maxIdx));
            const snapshot = this.trace.steps[this.currentStepIdx];

            this._renderStepHeader(snapshot);
            this._renderStats(snapshot);
            this._renderInspection(snapshot);
            this._renderQueue(snapshot);
            this._renderPseudocode(snapshot);
            this._renderTree(snapshot);
            this._renderResults(snapshot);
            this._updateControls();

            if (typeof this.onStateChange === 'function') {
                this.onStateChange(snapshot, this.currentStepIdx, this.trace.steps.length);
            }
        }

        next() {
            if (!this.trace) return;
            if (this.currentStepIdx < this.trace.steps.length - 1) {
                this.goToStep(this.currentStepIdx + 1);
            } else {
                this.pause();
            }
        }

        prev() {
            if (!this.trace) return;
            this.pause();
            if (this.currentStepIdx > 0) {
                this.goToStep(this.currentStepIdx - 1);
            }
        }

        reset() {
            if (!this.trace) return;
            this.pause();
            this.goToStep(0);
        }

        play() {
            if (!this.trace || this.isPlaying) return;
            if (this.currentStepIdx >= this.trace.steps.length - 1) {
                this.goToStep(0);
            }
            this.isPlaying = true;
            this._updateControls();
            this._scheduleNext();
        }

        pause() {
            this.isPlaying = false;
            if (this.timerId !== null) {
                clearTimeout(this.timerId);
                this.timerId = null;
            }
            this._updateControls();
        }

        setSpeed(speedValue) {
            this.speed = String(speedValue);
            if (this.isPlaying) {
                if (this.timerId !== null) clearTimeout(this.timerId);
                this._scheduleNext();
            }
        }

        _scheduleNext() {
            if (!this.isPlaying) return;
            const delay = SPEED_MS[this.speed] || 1200;
            this.timerId = setTimeout(() => {
                if (!this.isPlaying) return;
                if (this.currentStepIdx < this.trace.steps.length - 1) {
                    this.goToStep(this.currentStepIdx + 1);
                    if (this.currentStepIdx < this.trace.steps.length - 1) {
                        this._scheduleNext();
                    } else {
                        this.pause();
                    }
                } else {
                    this.pause();
                }
            }, delay);
        }

        zoomIn() {
            this.zoom = Math.min(1.6, Math.round((this.zoom + 0.15) * 100) / 100);
            this._applyZoom();
        }

        zoomOut() {
            this.zoom = Math.max(0.35, Math.round((this.zoom - 0.15) * 100) / 100);
            this._applyZoom();
        }

        fitTree() {
            if (!this.dom.treeViewport || !this.dom.treeStage) return;
            const stageW = parseFloat(this.dom.treeStage.dataset.width || '0');
            const stageH = parseFloat(this.dom.treeStage.dataset.height || '0');
            if (!stageW || !stageH) return;

            const vw = this.dom.treeViewport.clientWidth - 16;
            const vh = this.dom.treeViewport.clientHeight - 16;
            const ratio = Math.min(vw / stageW, vh / stageH, 1);
            this.zoom = Math.max(0.35, Math.round(ratio * 100) / 100);
            this._applyZoom();
        }

        resetZoom() {
            this.zoom = 1;
            this._applyZoom();
        }

        _applyZoom() {
            const stage = this.dom.treeStage;
            const sizer = this.dom.treeSizer;
            if (!stage || !sizer) return;
            const w = parseFloat(stage.dataset.width || '600');
            const h = parseFloat(stage.dataset.height || '300');

            stage.style.transform = `scale(${this.zoom})`;
            sizer.style.width = `${Math.ceil(w * this.zoom)}px`;
            sizer.style.height = `${Math.ceil(h * this.zoom)}px`;

            if (this.dom.zoomLabel) {
                this.dom.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
            }
        }

        _renderStepHeader(snapshot) {
            const total = this.trace.steps.length;
            if (this.dom.stepCounter) {
                this.dom.stepCounter.textContent = `Step ${snapshot.stepNumber} / ${total}`;
            }
            if (this.dom.stepProgress) {
                const pct = total > 1 ? (this.currentStepIdx / (total - 1)) * 100 : 100;
                this.dom.stepProgress.style.width = `${pct}%`;
            }
            if (this.dom.stepNarrativeTitle) {
                this.dom.stepNarrativeTitle.textContent = snapshot.title;
            }
            if (this.dom.stepNarrative) {
                this.dom.stepNarrative.textContent = snapshot.explanation;
            }
        }

        _renderStats(snapshot) {
            const s = snapshot.stats;
            this.dom.statGenerated.textContent = s.nodesGenerated;
            this.dom.statExpanded.textContent = s.nodesExpanded;
            this.dom.statPruned.textContent = s.nodesPruned;
            this.dom.statBest.textContent = this.algo.formatMetric(s.bestProfit);
            this.dom.statQueue.textContent = s.queueSize;
        }

        _renderInspection(snapshot) {
            const panel = this.dom.inspectionPanel;
            if (!panel || !snapshot.inspection) return;
            const info = snapshot.inspection;
            const fmt = this.algo.formatMetric;

            let stateClass = 'decision-promising';
            if (info.isPruned) stateClass = 'decision-pruned';
            if (info.isOptimal) stateClass = 'decision-optimal';

            panel.innerHTML = `
                <div class="inspect-grid">
                    <div class="inspect-kv">
                        <span class="inspect-label">Inspected Node</span>
                        <span class="inspect-val mono">${info.nodeId}</span>
                    </div>
                    <div class="inspect-kv">
                        <span class="inspect-label">Current Weight</span>
                        <span class="inspect-val mono">${fmt(info.weight)} / ${fmt(this.trace.capacity)}</span>
                    </div>
                    <div class="inspect-kv">
                        <span class="inspect-label">Current Profit</span>
                        <span class="inspect-val mono">${fmt(info.profit)}</span>
                    </div>
                    <div class="inspect-kv">
                        <span class="inspect-label">Upper Bound</span>
                        <span class="inspect-val mono accent">${fmt(info.upperBound)}</span>
                    </div>
                    <div class="inspect-kv full-span">
                        <span class="inspect-label">Current Best Profit</span>
                        <span class="inspect-val mono emerald">${fmt(info.bestProfit)}</span>
                    </div>
                </div>
                <div class="decision-box ${stateClass}">
                    <div class="decision-title">Decision</div>
                    <p>${info.decisionText}</p>
                </div>
            `;
        }

        _renderQueue(snapshot) {
            const list = this.dom.queueList;
            if (!list) return;

            if (!snapshot.queue.length) {
                list.innerHTML = `<div class="queue-empty">Priority queue is empty.</div>`;
                return;
            }

            const fmt = this.algo.formatMetric;
            list.innerHTML = snapshot.queue
                .map((entry, idx) => {
                    const isNext = idx === 0;
                    const willPrune = entry.upperBound <= snapshot.bestProfit + 1e-9;
                    return `
                        <div class="queue-item ${isNext ? 'queue-top' : ''} ${willPrune ? 'queue-stale' : ''}">
                            <div class="queue-left">
                                <span class="queue-id mono">${entry.id}</span>
                                <span class="queue-meta">L${entry.level} · W=${fmt(entry.weight)} · P=${fmt(entry.profit)}</span>
                            </div>
                            <div class="queue-right">
                                <span class="queue-ub mono">UB = ${fmt(entry.upperBound)}</span>
                                ${isNext ? '<span class="queue-badge">NEXT</span>' : ''}
                            </div>
                        </div>
                    `;
                })
                .join('');
        }

        _renderPseudocode(snapshot) {
            const lines = this.dom.pseudoContainer?.querySelectorAll('[data-line]');
            if (!lines) return;
            lines.forEach((el) => {
                if (el.dataset.line === snapshot.pseudoLine) {
                    el.classList.add('pseudo-active');
                } else {
                    el.classList.remove('pseudo-active');
                }
            });
        }

        /**
         * Computes non-overlapping (x, y) coordinates for every node visible
         * in the current snapshot.
         */
        _computeTreeLayout(nodes) {
            const positions = {};

            const measure = (nodeId) => {
                const node = nodes[nodeId];
                const children = node.childrenIds.filter((cid) => Boolean(nodes[cid]));

                if (children.length === 0) {
                    return {
                        width: NODE_W,
                        rootOffset: 0,
                        childrenLayouts: []
                    };
                }

                if (children.length === 1) {
                    const child = nodes[children[0]];
                    const childM = measure(child.id);
                    if (child.decision === 'include') {
                        // Place parent shifted right of child so edge angles down-left
                        const rootOffset = Math.min(
                            Math.max(0, childM.rootOffset + SINGLE_OFFSET),
                            Math.max(0, childM.width - NODE_W) + SINGLE_OFFSET
                        );
                        const totalWidth = Math.max(childM.width, rootOffset + NODE_W);
                        return {
                            width: totalWidth,
                            rootOffset,
                            childrenLayouts: [{ id: child.id, startX: 0, layout: childM }]
                        };
                    } else {
                        // Exclude single child: shift child right
                        const childStartX = SINGLE_OFFSET;
                        const totalWidth = Math.max(NODE_W, childStartX + childM.width);
                        return {
                            width: totalWidth,
                            rootOffset: 0,
                            childrenLayouts: [{ id: child.id, startX: childStartX, layout: childM }]
                        };
                    }
                }

                // Two children: Include on left, Exclude on right
                const leftId = children[0];
                const rightId = children[1];
                const leftM = measure(leftId);
                const rightM = measure(rightId);

                const leftStart = 0;
                const rightStart = leftM.width + H_GAP;
                const totalWidth = leftM.width + H_GAP + rightM.width;

                const leftCenter = leftStart + leftM.rootOffset + NODE_W / 2;
                const rightCenter = rightStart + rightM.rootOffset + NODE_W / 2;
                const rootOffset = (leftCenter + rightCenter) / 2 - NODE_W / 2;

                return {
                    width: totalWidth,
                    rootOffset,
                    childrenLayouts: [
                        { id: leftId, startX: leftStart, layout: leftM },
                        { id: rightId, startX: rightStart, layout: rightM }
                    ]
                };
            };

            let maxLevel = 0;
            const assign = (nodeId, originX, layout) => {
                const node = nodes[nodeId];
                maxLevel = Math.max(maxLevel, node.level);
                positions[nodeId] = {
                    x: STAGE_PAD + originX + layout.rootOffset,
                    y: STAGE_PAD + node.level * (NODE_H + V_GAP)
                };
                for (const cl of layout.childrenLayouts) {
                    assign(cl.id, originX + cl.startX, cl.layout);
                }
            };

            const rootLayout = measure('N0');
            assign('N0', 0, rootLayout);

            const stageWidth = Math.max(540, Math.ceil(rootLayout.width + STAGE_PAD * 2));
            const stageHeight = Math.max(260, Math.ceil((maxLevel + 1) * NODE_H + maxLevel * V_GAP + STAGE_PAD * 2));

            return { positions, stageWidth, stageHeight };
        }

        _renderTree(snapshot) {
            const stage = this.dom.treeStage;
            if (!stage) return;

            const nodes = snapshot.nodes;
            const { positions, stageWidth, stageHeight } = this._computeTreeLayout(nodes);

            stage.dataset.width = String(stageWidth);
            stage.dataset.height = String(stageHeight);
            stage.style.width = `${stageWidth}px`;
            stage.style.height = `${stageHeight}px`;

            const optimalSet = new Set(snapshot.optimalPathIds || []);
            const fmt = this.algo.formatMetric;

            // Build SVG edges
            const svgPaths = [];
            const edgeLabels = [];

            for (const id of Object.keys(nodes)) {
                const parent = nodes[id];
                const pPos = positions[id];
                if (!pPos) continue;

                for (const childId of parent.childrenIds) {
                    const child = nodes[childId];
                    const cPos = positions[childId];
                    if (!child || !cPos) continue;

                    const x1 = pPos.x + NODE_W / 2;
                    const y1 = pPos.y + NODE_H;
                    const x2 = cPos.x + NODE_W / 2;
                    const y2 = cPos.y;
                    const midY = (y1 + y2) / 2;

                    const isOptimalEdge = snapshot.isComplete && optimalSet.has(parent.id) && optimalSet.has(child.id);
                    const isPrunedEdge = child.status === 'pruned';
                    const isInclude = child.decision === 'include';

                    let edgeClass = isInclude ? 'edge-include' : 'edge-exclude';
                    if (isPrunedEdge) edgeClass += ' edge-pruned';
                    if (isOptimalEdge) edgeClass += ' edge-optimal';

                    const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                    svgPaths.push(`<path class="tree-edge ${edgeClass}" d="${d}" />`);

                    // Edge label positioned cleanly along curve midpoint
                    const lx = (x1 + x2) / 2;
                    const ly = (y1 + y2) / 2;
                    const itemNum = child.decidedItem ? child.decidedItem.originalId : '?';
                    const labelMain = isInclude ? `Include I${itemNum}` : `Exclude I${itemNum}`;
                    const bit = isInclude ? '1' : '0';

                    edgeLabels.push(`
                        <div class="edge-label ${isInclude ? 'lbl-include' : 'lbl-exclude'} ${isOptimalEdge ? 'lbl-optimal' : ''} ${isPrunedEdge ? 'lbl-pruned' : ''}"
                             style="left: ${lx}px; top: ${ly}px;">
                            <span>${labelMain}</span>
                            <span class="edge-bit">${bit}</span>
                        </div>
                    `);
                }
            }

            // Build HTML node cards
            const nodeCards = Object.keys(nodes)
                .map((id) => {
                    const node = nodes[id];
                    const pos = positions[id];
                    if (!pos) return '';

                    const isOptimalPath = snapshot.isComplete && optimalSet.has(node.id);
                    const isInspected = snapshot.inspectedNodeId === node.id;

                    // Determine primary visual state class
                    let stateKey = node.status;
                    if (node.id === snapshot.bestNodeId && snapshot.bestProfit > 0 && !snapshot.isComplete && node.status !== 'current') {
                        // Keep pruned/expanded clarity, but show BEST badge
                        if (node.status === 'best') stateKey = 'best';
                    }

                    const meta = STATUS_META[stateKey] || STATUS_META.queued;
                    const showBestRibbon = node.id === snapshot.bestNodeId && snapshot.bestProfit > 0 && stateKey !== 'optimal' && stateKey !== 'best';

                    let footerHtml = '';
                    if (node.status === 'pruned') {
                        footerHtml = `<div class="node-footer prune-note" title="${node.pruneReason}">${node.pruneReason}</div>`;
                    } else if (stateKey === 'optimal') {
                        footerHtml = `<div class="node-footer optimal-note">Optimal 0/1 Solution</div>`;
                    } else if (showBestRibbon || stateKey === 'best') {
                        footerHtml = `<div class="node-footer best-note">★ Best Feasible So Far</div>`;
                    } else if (node.id === 'N0') {
                        footerHtml = `<div class="node-footer root-note">Root State</div>`;
                    } else {
                        const selText = node.selectedIds.length ? `Items: {${node.selectedIds.join(', ')}}` : 'Items: ∅';
                        footerHtml = `<div class="node-footer neutral-note mono">${selText}</div>`;
                    }

                    return `
                        <div class="tree-node state-${stateKey} ${isOptimalPath ? 'on-optimal-path' : ''} ${isInspected ? 'is-inspected' : ''}"
                             style="left: ${pos.x}px; top: ${pos.y}px; width: ${NODE_W}px; height: ${NODE_H}px;">
                            <div class="node-header">
                                <span class="node-id mono">${node.id}</span>
                                <span class="node-badge badge-${stateKey}">
                                    <span aria-hidden="true">${meta.icon}</span> ${meta.label}
                                </span>
                            </div>
                            <div class="node-metrics">
                                <div class="metric-cell">
                                    <span class="m-lbl">Level</span>
                                    <span class="m-val mono">${node.level}</span>
                                </div>
                                <div class="metric-cell">
                                    <span class="m-lbl">Weight</span>
                                    <span class="m-val mono">${fmt(node.weight)}</span>
                                </div>
                                <div class="metric-cell">
                                    <span class="m-lbl">Profit</span>
                                    <span class="m-val mono">${fmt(node.profit)}</span>
                                </div>
                                <div class="metric-cell">
                                    <span class="m-lbl">UB</span>
                                    <span class="m-val mono ub-val">${fmt(node.upperBound)}</span>
                                </div>
                            </div>
                            ${footerHtml}
                        </div>
                    `;
                })
                .join('');

            stage.innerHTML = `
                <svg class="tree-svg" width="${stageWidth}" height="${stageHeight}" viewBox="0 0 ${stageWidth} ${stageHeight}">
                    ${svgPaths.join('')}
                </svg>
                <div class="tree-edge-labels">${edgeLabels.join('')}</div>
                <div class="tree-nodes-layer">${nodeCards}</div>
            `;

            this._applyZoom();
        }

        _renderResults(snapshot) {
            const container = this.dom.resultsContent;
            const pendingBanner = this.dom.resultsPending;
            if (!container || !pendingBanner) return;

            if (!snapshot.isComplete) {
                pendingBanner.classList.remove('hidden');
                container.classList.add('hidden');
                return;
            }

            pendingBanner.classList.add('hidden');
            container.classList.remove('hidden');

            const res = this.trace.result;
            const fmt = this.algo.formatMetric;
            const selectedSet = new Set(res.selectedIds);

            // Optimal Summary
            this.dom.resMaxProfit.textContent = fmt(res.maxProfit);
            this.dom.resWeight.textContent = `${fmt(res.totalWeight)} / ${fmt(res.capacity)}`;
            this.dom.resSelectedItems.textContent = res.selectedIds.length
                ? res.selectedIds.map((id) => `Item ${id}`).join(', ')
                : 'None (no item fits)';

            this.dom.resGenerated.textContent = res.nodesGenerated;
            this.dom.resExpanded.textContent = res.nodesExpanded;
            this.dom.resPruned.textContent = res.nodesPruned;
            this.dom.resActualExplored.textContent = res.nodesExpanded;

            // Selected Items Table
            this.dom.resTableBody.innerHTML = this.trace.rawItems
                .map((item) => {
                    const isSelected = selectedSet.has(item.id);
                    const ratio = item.weight === 0 ? (item.profit > 0 ? '∞' : '0') : fmt(item.profit / item.weight);
                    return `
                        <tr class="${isSelected ? 'row-selected' : ''}">
                            <td class="mono">Item ${item.id}</td>
                            <td class="mono">${fmt(item.weight)}</td>
                            <td class="mono">${fmt(item.profit)}</td>
                            <td class="mono">${ratio}</td>
                            <td>
                                <span class="sel-pill ${isSelected ? 'sel-yes' : 'sel-no'}">
                                    ${isSelected ? 'Yes (1)' : 'No (0)'}
                                </span>
                            </td>
                        </tr>
                    `;
                })
                .join('');

            // Final Decision Path
            const finalNodes = snapshot.nodes;
            const pathHtml = res.optimalPathIds
                .map((nodeId, idx) => {
                    const node = finalNodes[nodeId];
                    const isLast = idx === res.optimalPathIds.length - 1;
                    let stepLabel = 'Root (N0)';
                    if (node.parentId) {
                        const action = node.decision === 'include' ? 'Include' : 'Exclude';
                        const itemNum = node.decidedItem ? node.decidedItem.originalId : '?';
                        stepLabel = `${action} Item ${itemNum} (${node.id})`;
                    }
                    const badge = isLast ? ' <span class="path-optimal-tag">OPTIMAL</span>' : '';
                    const arrow = isLast ? '' : '<span class="path-arrow" aria-hidden="true">→</span>';
                    return `<span class="path-chip ${isLast ? 'path-chip-optimal' : ''}">${stepLabel}${badge}</span>${arrow}`;
                })
                .join('');

            this.dom.resPath.innerHTML = pathHtml;
        }

        _updateControls() {
            if (!this.trace) return;
            const atStart = this.currentStepIdx <= 0;
            const atEnd = this.currentStepIdx >= this.trace.steps.length - 1;

            if (this.dom.btnPrev) this.dom.btnPrev.disabled = atStart;
            if (this.dom.btnNext) this.dom.btnNext.disabled = atEnd;
            if (this.dom.btnPlay) this.dom.btnPlay.disabled = this.isPlaying;
            if (this.dom.btnPause) this.dom.btnPause.disabled = !this.isPlaying;
        }
    }

    global.KnapsackVisualizer = KnapsackVisualizer;
})(typeof window !== 'undefined' ? window : globalThis);
