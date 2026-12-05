/**
 * app.js
 * Application controller: manages user inputs, validation, sample presets,
 * event listeners, and connects KnapsackAlgorithm with KnapsackVisualizer.
 */

(function () {
    'use strict';

    const MAX_VISUALIZATION_ITEMS = 12;

    const SAMPLE_DATA = {
        capacity: 16,
        items: [
            { weight: 2, profit: 40 },
            { weight: 5, profit: 30 },
            { weight: 10, profit: 50 },
            { weight: 5, profit: 10 }
        ]
    };

    document.addEventListener('DOMContentLoaded', () => {
        const algo = window.KnapsackAlgorithm;
        const Visualizer = window.KnapsackVisualizer;

        // DOM references
        const itemCountInput = document.getElementById('item-count-input');
        const capacityInput = document.getElementById('capacity-input');
        const itemsTableBody = document.getElementById('items-tbody');
        const validationBox = document.getElementById('validation-message');

        const btnAddItem = document.getElementById('btn-add-item');
        const btnLoadSample = document.getElementById('btn-load-sample');
        const btnClear = document.getElementById('btn-clear');
        const btnStart = document.getElementById('btn-start');

        const btnPrev = document.getElementById('btn-prev');
        const btnNext = document.getElementById('btn-next');
        const btnPlay = document.getElementById('btn-play');
        const btnPause = document.getElementById('btn-pause');
        const btnReset = document.getElementById('btn-reset');
        const speedSelect = document.getElementById('speed-select');

        const btnZoomIn = document.getElementById('btn-zoom-in');
        const btnZoomOut = document.getElementById('btn-zoom-out');
        const btnFitTree = document.getElementById('btn-fit-tree');
        const btnResetZoom = document.getElementById('btn-reset-zoom');

        const btnTogglePseudo = document.getElementById('btn-toggle-pseudo');
        const pseudoBody = document.getElementById('pseudo-body');

        const vizDom = {
            orderNotice: document.getElementById('order-notice'),
            stepCounter: document.getElementById('step-counter'),
            stepProgress: document.getElementById('step-progress-bar'),
            stepNarrativeTitle: document.getElementById('step-narrative-title'),
            stepNarrative: document.getElementById('step-narrative'),
            statGenerated: document.getElementById('stat-generated'),
            statExpanded: document.getElementById('stat-expanded'),
            statPruned: document.getElementById('stat-pruned'),
            statBest: document.getElementById('stat-best'),
            statQueue: document.getElementById('stat-queue'),
            inspectionPanel: document.getElementById('inspection-panel'),
            queueList: document.getElementById('queue-list'),
            pseudoContainer: document.getElementById('pseudo-code'),
            treeViewport: document.getElementById('tree-viewport'),
            treeSizer: document.getElementById('tree-sizer'),
            treeStage: document.getElementById('tree-stage'),
            zoomLabel: document.getElementById('zoom-label'),
            resultsPending: document.getElementById('results-pending'),
            resultsContent: document.getElementById('results-content'),
            resMaxProfit: document.getElementById('res-max-profit'),
            resWeight: document.getElementById('res-weight'),
            resSelectedItems: document.getElementById('res-selected-items'),
            resGenerated: document.getElementById('res-generated'),
            resExpanded: document.getElementById('res-expanded'),
            resPruned: document.getElementById('res-pruned'),
            resActualExplored: document.getElementById('res-actual-explored'),
            resTableBody: document.getElementById('res-table-body'),
            resPath: document.getElementById('res-path'),
            btnPrev,
            btnNext,
            btnPlay,
            btnPause
        };

        const visualizer = new Visualizer(vizDom, algo);

        // Local editable rows state: [{ weight: string, profit: string }]
        let itemRows = [];

        function showValidation(message, isError = true) {
            if (!message) {
                validationBox.textContent = '';
                validationBox.classList.add('hidden');
                validationBox.classList.remove('validation-error', 'validation-info');
                return;
            }
            validationBox.textContent = message;
            validationBox.classList.remove('hidden', 'validation-error', 'validation-info');
            validationBox.classList.add(isError ? 'validation-error' : 'validation-info');
        }

        function computeRatioPreview(wStr, pStr) {
            const w = Number(wStr);
            const p = Number(pStr);
            if (wStr === '' || pStr === '' || !Number.isFinite(w) || !Number.isFinite(p) || w < 0 || p < 0) {
                return '—';
            }
            if (w === 0) return p > 0 ? '∞' : '0';
            return algo.formatMetric(p / w);
        }

        function renderItemRows() {
            itemCountInput.value = itemRows.length;
            itemsTableBody.innerHTML = itemRows
                .map((row, idx) => {
                    const itemNum = idx + 1;
                    const ratio = computeRatioPreview(row.weight, row.profit);
                    return `
                        <tr data-index="${idx}">
                            <td class="mono item-id-cell">Item ${itemNum}</td>
                            <td>
                                <input type="number"
                                       class="table-input weight-input"
                                       data-index="${idx}"
                                       min="0"
                                       step="any"
                                       placeholder="Weight"
                                       value="${escapeAttr(row.weight)}"
                                       aria-label="Item ${itemNum} weight">
                            </td>
                            <td>
                                <input type="number"
                                       class="table-input profit-input"
                                       data-index="${idx}"
                                       min="0"
                                       step="any"
                                       placeholder="Profit"
                                       value="${escapeAttr(row.profit)}"
                                       aria-label="Item ${itemNum} profit">
                            </td>
                            <td class="mono ratio-cell" data-ratio-index="${idx}">${ratio}</td>
                            <td class="action-cell">
                                <button type="button"
                                        class="btn-icon-remove"
                                        data-remove-index="${idx}"
                                        title="Remove Item ${itemNum}"
                                        aria-label="Remove Item ${itemNum}"
                                        ${itemRows.length <= 1 ? 'disabled' : ''}>
                                    Remove
                                </button>
                            </td>
                        </tr>
                    `;
                })
                .join('');

            btnAddItem.disabled = itemRows.length >= MAX_VISUALIZATION_ITEMS;
        }

        function escapeAttr(val) {
            return String(val ?? '').replace(/"/g, '&quot;');
        }

        function syncRowCount(targetCount) {
            if (!Number.isInteger(targetCount) || targetCount < 1) {
                showValidation('Number of items must be at least 1.');
                return;
            }
            if (targetCount > MAX_VISUALIZATION_ITEMS) {
                showValidation(
                    `Maximum ${MAX_VISUALIZATION_ITEMS} items allowed here to keep the state-space tree readable (this is a visualization limit, not a mathematical limit of the problem).`,
                    true
                );
                itemCountInput.value = itemRows.length;
                return;
            }

            showValidation('');
            while (itemRows.length < targetCount) {
                itemRows.push({ weight: '', profit: '' });
            }
            if (itemRows.length > targetCount) {
                itemRows = itemRows.slice(0, targetCount);
            }
            renderItemRows();
        }

        function validateInputs() {
            const capRaw = capacityInput.value.trim();
            if (capRaw === '') {
                return { valid: false, message: 'Knapsack capacity is required.' };
            }
            const capacity = Number(capRaw);
            if (!Number.isFinite(capacity)) {
                return { valid: false, message: 'Knapsack capacity must be a valid number.' };
            }
            if (capacity <= 0) {
                return { valid: false, message: 'Knapsack capacity must be greater than zero.' };
            }

            if (itemRows.length < 1) {
                return { valid: false, message: 'Please add at least 1 item.' };
            }
            if (itemRows.length > MAX_VISUALIZATION_ITEMS) {
                return {
                    valid: false,
                    message: `Visualization supports up to ${MAX_VISUALIZATION_ITEMS} items to maintain tree readability.`
                };
            }

            const parsedItems = [];
            for (let i = 0; i < itemRows.length; i++) {
                const itemNum = i + 1;
                const wRaw = String(itemRows[i].weight).trim();
                const pRaw = String(itemRows[i].profit).trim();

                if (wRaw === '') {
                    return { valid: false, message: `Item ${itemNum}: Weight is required.` };
                }
                if (pRaw === '') {
                    return { valid: false, message: `Item ${itemNum}: Profit is required.` };
                }

                const weight = Number(wRaw);
                const profit = Number(pRaw);

                if (!Number.isFinite(weight)) {
                    return { valid: false, message: `Item ${itemNum}: Weight must be numeric.` };
                }
                if (!Number.isFinite(profit)) {
                    return { valid: false, message: `Item ${itemNum}: Profit must be numeric.` };
                }
                if (weight < 0) {
                    return { valid: false, message: `Item ${itemNum}: Weight cannot be negative.` };
                }
                if (profit < 0) {
                    return { valid: false, message: `Item ${itemNum}: Profit cannot be negative.` };
                }

                parsedItems.push({ id: itemNum, weight, profit });
            }

            return { valid: true, capacity, items: parsedItems };
        }

        function loadSampleData(runImmediately = false) {
            capacityInput.value = String(SAMPLE_DATA.capacity);
            itemRows = SAMPLE_DATA.items.map((it) => ({
                weight: String(it.weight),
                profit: String(it.profit)
            }));
            showValidation('');
            renderItemRows();

            if (runImmediately) {
                const trace = algo.solveKnapsackBranchAndBound(
                    SAMPLE_DATA.items.map((it, i) => ({ id: i + 1, ...it })),
                    SAMPLE_DATA.capacity
                );
                visualizer.setTrace(trace);
            }
        }

        function clearInputs() {
            visualizer.pause();
            capacityInput.value = '';
            itemRows = [
                { weight: '', profit: '' },
                { weight: '', profit: '' },
                { weight: '', profit: '' },
                { weight: '', profit: '' }
            ];
            showValidation('Inputs cleared. Enter capacity and item weights/profits, or click Load Sample.', false);
            renderItemRows();
        }

        function startVisualization(shouldScroll = true) {
            const check = validateInputs();
            if (!check.valid) {
                showValidation(check.message, true);
                return;
            }
            showValidation('');
            const trace = algo.solveKnapsackBranchAndBound(check.items, check.capacity);
            visualizer.setTrace(trace);

            if (shouldScroll) {
                const vizSection = document.getElementById('visualization');
                if (vizSection) {
                    vizSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }
        }

        // Input table event delegation
        itemsTableBody.addEventListener('input', (e) => {
            const target = e.target;
            const idx = Number(target.dataset.index);
            if (!Number.isInteger(idx) || !itemRows[idx]) return;

            if (target.classList.contains('weight-input')) {
                itemRows[idx].weight = target.value;
            } else if (target.classList.contains('profit-input')) {
                itemRows[idx].profit = target.value;
            }

            const ratioCell = itemsTableBody.querySelector(`[data-ratio-index="${idx}"]`);
            if (ratioCell) {
                ratioCell.textContent = computeRatioPreview(itemRows[idx].weight, itemRows[idx].profit);
            }
            showValidation('');
        });

        itemsTableBody.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-remove-index]');
            if (!btn) return;
            const idx = Number(btn.dataset.removeIndex);
            if (itemRows.length <= 1) {
                showValidation('At least 1 item is required.', true);
                return;
            }
            itemRows.splice(idx, 1);
            showValidation('');
            renderItemRows();
        });

        itemCountInput.addEventListener('change', () => {
            const count = Number(itemCountInput.value);
            syncRowCount(Math.floor(count));
        });

        capacityInput.addEventListener('input', () => showValidation(''));

        btnAddItem.addEventListener('click', () => {
            if (itemRows.length >= MAX_VISUALIZATION_ITEMS) {
                showValidation(
                    `Maximum ${MAX_VISUALIZATION_ITEMS} items allowed for clear tree visualization.`,
                    true
                );
                return;
            }
            itemRows.push({ weight: '', profit: '' });
            showValidation('');
            renderItemRows();
        });

        btnLoadSample.addEventListener('click', () => {
            loadSampleData(true);
        });

        btnClear.addEventListener('click', clearInputs);
        btnStart.addEventListener('click', () => startVisualization(true));

        // Playback controls
        btnPrev.addEventListener('click', () => visualizer.prev());
        btnNext.addEventListener('click', () => visualizer.next());
        btnPlay.addEventListener('click', () => visualizer.play());
        btnPause.addEventListener('click', () => visualizer.pause());
        btnReset.addEventListener('click', () => visualizer.reset());
        speedSelect.addEventListener('change', (e) => visualizer.setSpeed(e.target.value));

        // Zoom controls
        btnZoomIn.addEventListener('click', () => visualizer.zoomIn());
        btnZoomOut.addEventListener('click', () => visualizer.zoomOut());
        btnFitTree.addEventListener('click', () => visualizer.fitTree());
        btnResetZoom.addEventListener('click', () => visualizer.resetZoom());

        // Collapsible pseudocode toggle
        btnTogglePseudo.addEventListener('click', () => {
            const isHidden = pseudoBody.classList.toggle('hidden');
            btnTogglePseudo.setAttribute('aria-expanded', String(!isHidden));
            btnTogglePseudo.textContent = isHidden ? 'View Algorithm' : 'Hide Algorithm';
        });

        // Keyboard shortcuts for smooth presentation stepping
        document.addEventListener('keydown', (e) => {
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            if (e.key === 'ArrowRight') {
                e.preventDefault();
                visualizer.next();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                visualizer.prev();
            }
        });

        // Initialize with verified sample dataset ready to inspect and step through
        loadSampleData(true);
    });
})();
