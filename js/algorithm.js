/**
 * algorithm.js
 * Genuine Best-First Branch & Bound solver for the 0/1 Knapsack Problem.
 *
 * Key design principles:
 * 1. Items are sorted internally by profit/weight ratio (descending) to compute
 *    a tight fractional-knapsack upper bound, while original item IDs are preserved.
 * 2. Fractional items are used ONLY to compute the theoretical upper bound
 *    at each node; fractions are NEVER included in the actual 0/1 solution.
 * 3. Execution records immutable step snapshots so the UI can step forward,
 *    step backward, auto-play, pause, and reset deterministically.
 */

(function (global) {
    'use strict';

    const EPSILON = 1e-9;

    /**
     * Rounds away tiny floating-point inaccuracies for stable comparisons.
     * @param {number} value
     * @returns {number}
     */
    function cleanFloat(value) {
        return Math.round(value * 1e9) / 1e9;
    }

    /**
     * Formats numbers cleanly (e.g. 95 -> "95", 93.499999997 -> "93.50").
     * @param {number|null} value
     * @returns {string}
     */
    function formatMetric(value) {
        if (value === null || value === undefined || Number.isNaN(value)) {
            return '—';
        }
        const rounded = Math.round(value * 1e6) / 1e6;
        if (Math.abs(rounded - Math.round(rounded)) < 1e-6) {
            return String(Math.round(rounded));
        }
        return rounded.toFixed(2);
    }

    /**
     * Binary Max-Heap priority queue ordered by highest upper bound.
     */
    class MaxPriorityQueue {
        constructor() {
            this.heap = [];
        }

        size() {
            return this.heap.length;
        }

        isEmpty() {
            return this.heap.length === 0;
        }

        /**
         * Compares two queued entries; returns true if `a` has higher priority than `b`.
         */
        hasHigherPriority(a, b) {
            if (Math.abs(a.upperBound - b.upperBound) > EPSILON) {
                return a.upperBound > b.upperBound;
            }
            if (Math.abs(a.profit - b.profit) > EPSILON) {
                return a.profit > b.profit;
            }
            if (a.level !== b.level) {
                return a.level > b.level;
            }
            return a.seq < b.seq;
        }

        push(entry) {
            this.heap.push(entry);
            this._siftUp(this.heap.length - 1);
        }

        pop() {
            if (this.heap.length === 0) return null;
            const top = this.heap[0];
            const last = this.heap.pop();
            if (this.heap.length > 0) {
                this.heap[0] = last;
                this._siftDown(0);
            }
            return top;
        }

        /**
         * Returns a sorted copy of the queue entries for UI visualization
         * without mutating the internal heap.
         */
        toSortedArray() {
            return [...this.heap].sort((a, b) => (this.hasHigherPriority(a, b) ? -1 : 1));
        }

        _siftUp(idx) {
            let current = idx;
            while (current > 0) {
                const parent = Math.floor((current - 1) / 2);
                if (this.hasHigherPriority(this.heap[current], this.heap[parent])) {
                    [this.heap[current], this.heap[parent]] = [this.heap[parent], this.heap[current]];
                    current = parent;
                } else {
                    break;
                }
            }
        }

        _siftDown(idx) {
            let current = idx;
            const len = this.heap.length;
            while (true) {
                let best = current;
                const left = 2 * current + 1;
                const right = 2 * current + 2;

                if (left < len && this.hasHigherPriority(this.heap[left], this.heap[best])) {
                    best = left;
                }
                if (right < len && this.hasHigherPriority(this.heap[right], this.heap[best])) {
                    best = right;
                }
                if (best !== current) {
                    [this.heap[current], this.heap[best]] = [this.heap[best], this.heap[current]];
                    current = best;
                } else {
                    break;
                }
            }
        }
    }

    /**
     * Prepares items by sorting in descending order of profit/weight ratio
     * while preserving original 1-based item IDs.
     * @param {Array<{id: number, weight: number, profit: number}>} rawItems
     */
    function prepareSortedItems(rawItems) {
        const mapped = rawItems.map((item, idx) => {
            const id = item.id !== undefined ? item.id : idx + 1;
            const ratio = item.weight === 0
                ? (item.profit > 0 ? Number.POSITIVE_INFINITY : 0)
                : item.profit / item.weight;
            return {
                originalId: id,
                weight: Number(item.weight),
                profit: Number(item.profit),
                ratio
            };
        });

        mapped.sort((a, b) => {
            if (a.ratio === b.ratio) {
                if (b.profit !== a.profit) return b.profit - a.profit;
                return a.originalId - b.originalId;
            }
            return b.ratio - a.ratio;
        });

        const orderChanged = mapped.some((item, index) => item.originalId !== rawItems[index].id);

        return { sortedItems: mapped, orderChanged };
    }

    /**
     * Computes the fractional-knapsack upper bound for a feasible node.
     * NOTE: Fractional items are ONLY used to estimate this theoretical upper bound;
     * they are NEVER included in the actual 0/1 knapsack solution.
     */
    function calculateUpperBound(level, currentWeight, currentProfit, sortedItems, capacity) {
        if (currentWeight > capacity + EPSILON) {
            return { upperBound: null, breakdown: [] };
        }

        let totalWeight = currentWeight;
        let bound = currentProfit;
        const breakdown = [];

        for (let i = level; i < sortedItems.length; i++) {
            const item = sortedItems[i];
            if (totalWeight + item.weight <= capacity + EPSILON) {
                totalWeight = cleanFloat(totalWeight + item.weight);
                bound = cleanFloat(bound + item.profit);
                breakdown.push({
                    originalId: item.originalId,
                    fraction: 1,
                    addedProfit: item.profit
                });
            } else {
                const remaining = Math.max(0, cleanFloat(capacity - totalWeight));
                if (remaining > EPSILON && item.weight > 0) {
                    const fraction = remaining / item.weight;
                    const fractionalProfit = remaining * (item.profit / item.weight);
                    bound = cleanFloat(bound + fractionalProfit);
                    breakdown.push({
                        originalId: item.originalId,
                        fraction,
                        addedProfit: fractionalProfit
                    });
                }
                break;
            }
        }

        return { upperBound: cleanFloat(bound), breakdown };
    }

    /**
     * Clones current tree nodes map, queue list, stats, and step metadata
     * into an immutable snapshot for deterministic step-by-step playback.
     */
    function createSnapshot(params) {
        const {
            stepNumber,
            phase,
            pseudoLine,
            title,
            explanation,
            nodes,
            pq,
            currentNodeId,
            inspectedNodeId,
            bestNodeId,
            bestProfit,
            stats,
            inspection,
            optimalPathIds,
            isComplete
        } = params;

        const clonedNodes = {};
        for (const id of Object.keys(nodes)) {
            const n = nodes[id];
            clonedNodes[id] = {
                ...n,
                selectedIds: [...n.selectedIds],
                childrenIds: [...n.childrenIds],
                boundBreakdown: n.boundBreakdown ? n.boundBreakdown.map((b) => ({ ...b })) : []
            };
        }

        const queueSnapshot = pq.toSortedArray().map((q) => ({
            id: q.id,
            level: q.level,
            weight: q.weight,
            profit: q.profit,
            upperBound: q.upperBound
        }));

        return {
            stepNumber,
            phase,
            pseudoLine,
            title,
            explanation,
            nodes: clonedNodes,
            queue: queueSnapshot,
            currentNodeId,
            inspectedNodeId,
            bestNodeId,
            bestProfit,
            stats: { ...stats, queueSize: queueSnapshot.length },
            inspection: inspection ? { ...inspection } : null,
            optimalPathIds: optimalPathIds ? [...optimalPathIds] : [],
            isComplete: Boolean(isComplete)
        };
    }

    /**
     * Traces the ancestor chain from root N0 down to `targetNodeId`.
     */
    function buildPathIds(nodes, targetNodeId) {
        const path = [];
        let cursor = targetNodeId;
        while (cursor && nodes[cursor]) {
            path.unshift(cursor);
            cursor = nodes[cursor].parentId;
        }
        return path;
    }

    /**
     * Executes Best-First Branch and Bound for 0/1 Knapsack and returns
     * all recorded snapshots plus final summary metadata.
     *
     * @param {Array<{id: number, weight: number, profit: number}>} rawItems
     * @param {number} capacity
     */
    function solveKnapsackBranchAndBound(rawItems, capacity) {
        const cap = Number(capacity);
        const { sortedItems, orderChanged } = prepareSortedItems(rawItems);
        const n = sortedItems.length;

        const nodes = {};
        const pq = new MaxPriorityQueue();
        const steps = [];

        let seqCounter = 0;
        let nodesExpanded = 0;
        let nodesPruned = 0;
        let bestProfit = 0;
        let bestNodeId = 'N0';

        const createNodeRecord = ({
            id,
            parentId,
            level,
            weight,
            profit,
            upperBound,
            boundBreakdown,
            decision,
            decidedItem,
            selectedIds,
            status,
            pruneReason
        }) => {
            const node = {
                id,
                seq: seqCounter++,
                parentId,
                level,
                weight: cleanFloat(weight),
                profit: cleanFloat(profit),
                upperBound,
                boundBreakdown: boundBreakdown || [],
                decision, // null | 'include' | 'exclude'
                decidedItem: decidedItem || null,
                selectedIds: [...selectedIds],
                childrenIds: [],
                status, // 'current' | 'queued' | 'expanded' | 'pruned' | 'best' | 'optimal'
                pruneReason: pruneReason || null,
                isBest: false
            };
            nodes[id] = node;
            if (parentId && nodes[parentId]) {
                nodes[parentId].childrenIds.push(id);
            }
            return node;
        };

        const getStats = () => ({
            nodesGenerated: Object.keys(nodes).length,
            nodesExpanded,
            nodesPruned,
            bestProfit: cleanFloat(bestProfit),
            queueSize: pq.size()
        });

        const recordStep = (opts) => {
            steps.push(
                createSnapshot({
                    stepNumber: steps.length + 1,
                    nodes,
                    pq,
                    bestNodeId,
                    bestProfit: cleanFloat(bestProfit),
                    stats: getStats(),
                    ...opts
                })
            );
        };

        // Step 1: Create root node N0 (no items decided yet, feasible with weight 0, profit 0)
        const rootBound = calculateUpperBound(0, 0, 0, sortedItems, cap);
        const rootNode = createNodeRecord({
            id: 'N0',
            parentId: null,
            level: 0,
            weight: 0,
            profit: 0,
            upperBound: rootBound.upperBound,
            boundBreakdown: rootBound.breakdown,
            decision: null,
            decidedItem: null,
            selectedIds: [],
            status: 'queued',
            pruneReason: null
        });
        rootNode.isBest = true;

        if (rootNode.upperBound > bestProfit + EPSILON) {
            pq.push({
                id: rootNode.id,
                seq: rootNode.seq,
                level: rootNode.level,
                weight: rootNode.weight,
                profit: rootNode.profit,
                upperBound: rootNode.upperBound
            });
            recordStep({
                phase: 'init',
                pseudoLine: 'init',
                title: 'Root Node Created',
                explanation: `Created root node N0 (Weight = 0, Profit = 0). Fractional upper bound is UB = ${formatMetric(rootNode.upperBound)}. Inserted N0 into the priority queue.`,
                currentNodeId: null,
                inspectedNodeId: 'N0',
                inspection: {
                    nodeId: 'N0',
                    weight: 0,
                    profit: 0,
                    upperBound: rootNode.upperBound,
                    bestProfit: 0,
                    decisionText: `Root node initialized. UB = ${formatMetric(rootNode.upperBound)} > Current Best (0), so N0 enters the priority queue.`
                }
            });
        } else {
            rootNode.status = 'optimal';
            recordStep({
                phase: 'init',
                pseudoLine: 'init',
                title: 'Root Node Created',
                explanation: `Created root node N0 with UB = ${formatMetric(rootNode.upperBound)}. Since no positive profit is achievable, empty knapsack (Profit = 0) is optimal.`,
                currentNodeId: null,
                inspectedNodeId: 'N0',
                inspection: {
                    nodeId: 'N0',
                    weight: 0,
                    profit: 0,
                    upperBound: rootNode.upperBound,
                    bestProfit: 0,
                    decisionText: `UB = ${formatMetric(rootNode.upperBound)} ≤ 0. No further exploration needed.`
                }
            });
        }

        // Best-First Branch & Bound main loop
        while (!pq.isEmpty()) {
            const topEntry = pq.pop();
            const u = nodes[topEntry.id];

            // Lazy bound check: bestProfit may have improved while node waited in PQ
            if (u.upperBound <= bestProfit + EPSILON) {
                u.status = 'pruned';
                u.pruneReason = 'Bound ≤ Current Best Profit';
                nodesPruned++;

                recordStep({
                    phase: 'prune_pop',
                    pseudoLine: 'prune_pop',
                    title: `Node ${u.id} Pruned from Queue`,
                    explanation: `Popped ${u.id} (UB = ${formatMetric(u.upperBound)}), but Current Best Profit has reached ${formatMetric(bestProfit)}. Since ${formatMetric(u.upperBound)} ≤ ${formatMetric(bestProfit)}, ${u.id} is pruned.`,
                    currentNodeId: null,
                    inspectedNodeId: u.id,
                    inspection: {
                        nodeId: u.id,
                        weight: u.weight,
                        profit: u.profit,
                        upperBound: u.upperBound,
                        bestProfit,
                        isPruned: true,
                        decisionText: `Upper Bound (${formatMetric(u.upperBound)}) ≤ Current Best (${formatMetric(bestProfit)}). Therefore ${u.id} cannot improve the solution and is pruned.`
                    }
                });
                continue;
            }

            // Select u as current expanding node
            u.status = 'current';
            nodesExpanded++;
            const nextItem = sortedItems[u.level];

            recordStep({
                phase: 'select',
                pseudoLine: 'pop',
                title: `Selected ${u.id} (Highest Bound)`,
                explanation: `Selected ${u.id} from the priority queue because it has the highest upper bound (UB = ${formatMetric(u.upperBound)} > Current Best ${formatMetric(bestProfit)}). Branching on Item ${nextItem.originalId} (W = ${formatMetric(nextItem.weight)}, P = ${formatMetric(nextItem.profit)}).`,
                currentNodeId: u.id,
                inspectedNodeId: u.id,
                inspection: {
                    nodeId: u.id,
                    weight: u.weight,
                    profit: u.profit,
                    upperBound: u.upperBound,
                    bestProfit,
                    decisionText: `Node remains promising because ${formatMetric(u.upperBound)} > ${formatMetric(bestProfit)}. Expanding Item ${nextItem.originalId}.`
                }
            });

            // 1. LEFT BRANCH: INCLUDE nextItem
            const incId = `N${seqCounter}`;
            const incWeight = cleanFloat(u.weight + nextItem.weight);
            const incProfit = cleanFloat(u.profit + nextItem.profit);
            const incLevel = u.level + 1;

            if (incWeight > cap + EPSILON) {
                createNodeRecord({
                    id: incId,
                    parentId: u.id,
                    level: incLevel,
                    weight: incWeight,
                    profit: incProfit,
                    upperBound: null,
                    boundBreakdown: [],
                    decision: 'include',
                    decidedItem: nextItem,
                    selectedIds: [...u.selectedIds, nextItem.originalId],
                    status: 'pruned',
                    pruneReason: 'Weight > Capacity'
                });
                nodesPruned++;

                recordStep({
                    phase: 'include_pruned',
                    pseudoLine: 'prune_weight',
                    title: `${incId} Pruned (Over Capacity)`,
                    explanation: `Include Item ${nextItem.originalId} → ${incId}: Total weight ${formatMetric(incWeight)} exceeds knapsack capacity (${formatMetric(cap)}). ${incId} is pruned.`,
                    currentNodeId: u.id,
                    inspectedNodeId: incId,
                    inspection: {
                        nodeId: incId,
                        weight: incWeight,
                        profit: incProfit,
                        upperBound: null,
                        bestProfit,
                        isPruned: true,
                        decisionText: `Weight (${formatMetric(incWeight)}) > Capacity (${formatMetric(cap)}). Infeasible branch is pruned immediately.`
                    }
                });
            } else {
                const incBound = calculateUpperBound(incLevel, incWeight, incProfit, sortedItems, cap);
                let updatedBest = false;

                if (incProfit > bestProfit + EPSILON) {
                    if (nodes[bestNodeId]) nodes[bestNodeId].isBest = false;
                    bestProfit = incProfit;
                    bestNodeId = incId;
                    updatedBest = true;
                }

                const incSelected = [...u.selectedIds, nextItem.originalId];
                let incStatus = 'queued';
                let incPruneReason = null;
                let decisionText = '';

                if (incLevel < n && incBound.upperBound > bestProfit + EPSILON) {
                    const incNode = createNodeRecord({
                        id: incId,
                        parentId: u.id,
                        level: incLevel,
                        weight: incWeight,
                        profit: incProfit,
                        upperBound: incBound.upperBound,
                        boundBreakdown: incBound.breakdown,
                        decision: 'include',
                        decidedItem: nextItem,
                        selectedIds: incSelected,
                        status: 'queued',
                        pruneReason: null
                    });
                    if (updatedBest) incNode.isBest = true;
                    pq.push({
                        id: incNode.id,
                        seq: incNode.seq,
                        level: incNode.level,
                        weight: incNode.weight,
                        profit: incNode.profit,
                        upperBound: incNode.upperBound
                    });
                    decisionText = updatedBest
                        ? `New Best Profit = ${formatMetric(bestProfit)}! Since UB (${formatMetric(incBound.upperBound)}) > ${formatMetric(bestProfit)}, ${incId} is added to the queue.`
                        : `Node remains promising because UB (${formatMetric(incBound.upperBound)}) > Current Best (${formatMetric(bestProfit)}). Added to queue.`;
                } else if (updatedBest) {
                    // This feasible node IS the new best solution, and its UB equals its own profit
                    // (or it's a leaf at level n), so no descendant can strictly beat it.
                    incStatus = 'best';
                    const incNode = createNodeRecord({
                        id: incId,
                        parentId: u.id,
                        level: incLevel,
                        weight: incWeight,
                        profit: incProfit,
                        upperBound: incBound.upperBound,
                        boundBreakdown: incBound.breakdown,
                        decision: 'include',
                        decidedItem: nextItem,
                        selectedIds: incSelected,
                        status: incStatus,
                        pruneReason: null
                    });
                    incNode.isBest = true;
                    decisionText = `New Best Profit = ${formatMetric(bestProfit)}! Upper Bound (${formatMetric(incBound.upperBound)}) cannot exceed ${formatMetric(bestProfit)}, so no further expansion from ${incId} is needed.`;
                } else {
                    incStatus = 'pruned';
                    incPruneReason = 'Bound ≤ Current Best Profit';
                    nodesPruned++;
                    createNodeRecord({
                        id: incId,
                        parentId: u.id,
                        level: incLevel,
                        weight: incWeight,
                        profit: incProfit,
                        upperBound: incBound.upperBound,
                        boundBreakdown: incBound.breakdown,
                        decision: 'include',
                        decidedItem: nextItem,
                        selectedIds: incSelected,
                        status: incStatus,
                        pruneReason: incPruneReason
                    });
                    decisionText = `UB (${formatMetric(incBound.upperBound)}) ≤ Current Best (${formatMetric(bestProfit)}). Therefore ${incId} is pruned.`;
                }

                recordStep({
                    phase: incStatus === 'pruned' ? 'include_pruned' : 'include',
                    pseudoLine: updatedBest ? 'update_best' : (incStatus === 'pruned' ? 'prune_bound' : 'include'),
                    title: updatedBest
                        ? `${incId} Sets New Best (${formatMetric(bestProfit)})`
                        : (incStatus === 'pruned' ? `${incId} Pruned by Bound` : `Include Item ${nextItem.originalId} → ${incId}`),
                    explanation: `Include Item ${nextItem.originalId} → ${incId} (W = ${formatMetric(incWeight)}, P = ${formatMetric(incProfit)}, UB = ${formatMetric(incBound.upperBound)}). ${decisionText}`,
                    currentNodeId: u.id,
                    inspectedNodeId: incId,
                    inspection: {
                        nodeId: incId,
                        weight: incWeight,
                        profit: incProfit,
                        upperBound: incBound.upperBound,
                        bestProfit,
                        isPruned: incStatus === 'pruned',
                        decisionText
                    }
                });
            }

            // 2. RIGHT BRANCH: EXCLUDE nextItem
            const excId = `N${seqCounter}`;
            const excWeight = u.weight;
            const excProfit = u.profit;
            const excLevel = u.level + 1;
            const excBound = calculateUpperBound(excLevel, excWeight, excProfit, sortedItems, cap);

            if (excLevel < n && excBound.upperBound > bestProfit + EPSILON) {
                const excNode = createNodeRecord({
                    id: excId,
                    parentId: u.id,
                    level: excLevel,
                    weight: excWeight,
                    profit: excProfit,
                    upperBound: excBound.upperBound,
                    boundBreakdown: excBound.breakdown,
                    decision: 'exclude',
                    decidedItem: nextItem,
                    selectedIds: [...u.selectedIds],
                    status: 'queued',
                    pruneReason: null
                });
                pq.push({
                    id: excNode.id,
                    seq: excNode.seq,
                    level: excNode.level,
                    weight: excNode.weight,
                    profit: excNode.profit,
                    upperBound: excNode.upperBound
                });

                // Parent u has completed both Include and Exclude branching
                u.status = u.isBest ? 'best' : 'expanded';

                recordStep({
                    phase: 'exclude',
                    pseudoLine: 'exclude',
                    title: `Exclude Item ${nextItem.originalId} → ${excId}`,
                    explanation: `Exclude Item ${nextItem.originalId} → ${excId} (W = ${formatMetric(excWeight)}, P = ${formatMetric(excProfit)}, UB = ${formatMetric(excBound.upperBound)}). Since ${formatMetric(excBound.upperBound)} > ${formatMetric(bestProfit)}, ${excId} enters the priority queue.`,
                    currentNodeId: u.id,
                    inspectedNodeId: excId,
                    inspection: {
                        nodeId: excId,
                        weight: excWeight,
                        profit: excProfit,
                        upperBound: excBound.upperBound,
                        bestProfit,
                        decisionText: `Node remains promising because ${formatMetric(excBound.upperBound)} > ${formatMetric(bestProfit)}. Added ${excId} to priority queue.`
                    }
                });
            } else {
                createNodeRecord({
                    id: excId,
                    parentId: u.id,
                    level: excLevel,
                    weight: excWeight,
                    profit: excProfit,
                    upperBound: excBound.upperBound,
                    boundBreakdown: excBound.breakdown,
                    decision: 'exclude',
                    decidedItem: nextItem,
                    selectedIds: [...u.selectedIds],
                    status: 'pruned',
                    pruneReason: 'Bound ≤ Current Best Profit'
                });
                nodesPruned++;

                // Parent u has completed both Include and Exclude branching
                u.status = u.isBest ? 'best' : 'expanded';

                recordStep({
                    phase: 'exclude_pruned',
                    pseudoLine: 'prune_bound',
                    title: `${excId} Pruned by Bound`,
                    explanation: `Exclude Item ${nextItem.originalId} → ${excId} (W = ${formatMetric(excWeight)}, P = ${formatMetric(excProfit)}, UB = ${formatMetric(excBound.upperBound)}). Since ${formatMetric(excBound.upperBound)} ≤ Current Best (${formatMetric(bestProfit)}), ${excId} is pruned.`,
                    currentNodeId: u.id,
                    inspectedNodeId: excId,
                    inspection: {
                        nodeId: excId,
                        weight: excWeight,
                        profit: excProfit,
                        upperBound: excBound.upperBound,
                        bestProfit,
                        isPruned: true,
                        decisionText: `Upper Bound (${formatMetric(excBound.upperBound)}) ≤ Current Best (${formatMetric(bestProfit)}). Therefore ${excId} is pruned.`
                    }
                });
            }
        }

        // Algorithm finished: mark optimal path and optimal solution node
        const optimalPathIds = buildPathIds(nodes, bestNodeId);
        const optimalNode = nodes[bestNodeId];
        if (optimalNode) {
            optimalNode.status = 'optimal';
            optimalNode.isBest = true;
        }

        const selectedSet = new Set(optimalNode ? optimalNode.selectedIds : []);
        const selectedOriginalItems = rawItems.filter((it) => selectedSet.has(it.id));
        const selectedLabels = selectedOriginalItems.map((it) => `Item ${it.id}`);

        recordStep({
            phase: 'complete',
            pseudoLine: 'done',
            title: 'Optimal Solution Found',
            explanation: `Priority queue is empty. Best-First Branch & Bound terminates with Maximum Profit = ${formatMetric(bestProfit)}, Total Weight = ${formatMetric(optimalNode ? optimalNode.weight : 0)} / ${formatMetric(cap)}${selectedLabels.length ? `, selecting ${selectedLabels.join(', ')}` : ' (no items fit)'}.`,
            currentNodeId: null,
            inspectedNodeId: bestNodeId,
            optimalPathIds,
            isComplete: true,
            inspection: {
                nodeId: bestNodeId,
                weight: optimalNode ? optimalNode.weight : 0,
                profit: bestProfit,
                upperBound: optimalNode ? optimalNode.upperBound : 0,
                bestProfit,
                isOptimal: true,
                decisionText: `Termination complete. Optimal solution is at ${bestNodeId} with Profit = ${formatMetric(bestProfit)}.`
            }
        });

        return {
            rawItems: rawItems.map((it) => ({ ...it })),
            sortedItems,
            orderChanged,
            capacity: cap,
            steps,
            result: {
                maxProfit: cleanFloat(bestProfit),
                totalWeight: optimalNode ? cleanFloat(optimalNode.weight) : 0,
                capacity: cap,
                optimalNodeId: bestNodeId,
                optimalPathIds,
                selectedIds: selectedOriginalItems.map((it) => it.id),
                selectedItems: selectedOriginalItems,
                nodesGenerated: Object.keys(nodes).length,
                nodesExpanded,
                nodesPruned
            }
        };
    }

    /**
     * Helper exposed solely for automated verification tests (not rendered in UI).
     */
    function solveBruteForceForTest(rawItems, capacity) {
        const n = rawItems.length;
        let maxProfit = 0;
        const limit = 1 << n;
        for (let mask = 0; mask < limit; mask++) {
            let w = 0;
            let p = 0;
            for (let i = 0; i < n; i++) {
                if (mask & (1 << i)) {
                    w += Number(rawItems[i].weight);
                    p += Number(rawItems[i].profit);
                }
            }
            if (w <= capacity + EPSILON && p > maxProfit) {
                maxProfit = cleanFloat(p);
            }
        }
        return maxProfit;
    }

    const api = {
        solveKnapsackBranchAndBound,
        calculateUpperBound,
        prepareSortedItems,
        formatMetric,
        solveBruteForceForTest
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        global.KnapsackAlgorithm = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
