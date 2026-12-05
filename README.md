# 0/1 Knapsack Problem using Branch & Bound — Interactive Algorithm Visualizer

An interactive educational web application built for **Design and Analysis of Algorithms** to visually demonstrate how the **0/1 Knapsack Problem** is solved using **Best-First Branch and Bound** with a **max-priority queue** and a **fractional-knapsack upper bound**.

---

## Algorithm Used

**Best-First Branch and Bound**

1. **Internal Ratio Ordering:** Items are sorted in non-increasing order of `profit / weight` ratio to compute tight fractional upper bounds while preserving each item's original ID for final reporting.
2. **State-Space Tree:** Each node branches into two binary decisions for the next item:
   - **Include (`1`)** — left branch
   - **Exclude (`0`)** — right branch
3. **Fractional Upper Bound:** At any feasible node, remaining capacity is filled greedily with complete remaining items and, if needed, a fraction of the next item *solely* to estimate the theoretical upper bound. Fractional items are **never** included in the actual 0/1 solution.
4. **Best-First Selection:** Live promising nodes are placed in a **max-priority queue** ordered by highest upper bound (`UB`), so the most promising node is always expanded next.
5. **Pruning:** A branch is pruned whenever:
   - `Weight > Capacity` (infeasible), or
   - `Upper Bound ≤ Current Best Profit` (cannot improve the best feasible 0/1 solution found so far).

---

## Features

- **Educational Overview & Flow Diagram:** Concise breakdown of 0/1 Knapsack, Branch/Bound/Pruning concepts, complexity caveats, and a native SVG execution flowchart.
- **Dynamic Input & Validation:** Add/remove items, adjust item count and knapsack capacity, validate against negative/empty/non-numeric inputs, and load a mathematically verified 4-item sample dataset (`Capacity = 16`, `Max Profit = 90`).
- **Animated State-Space Tree:**
  - Non-overlapping dynamic tree layout with `Include (1)` and `Exclude (0)` labeled edges
  - Distinct visual states (`Current`, `Queued`, `Expanded`, `Pruned`, `Best Solution`, `Optimal Final`) with icons, borders, and a clear legend
  - Pruned nodes remain visible with explicit pruning reasons (`Weight > Capacity` or `Bound ≤ Current Best Profit`)
  - Zoom In, Zoom Out, Fit Tree, Reset Zoom, and horizontal/vertical scrolling
- **Step-by-Step Playback & Inspection:**
  - `Previous`, `Next Step`, `Auto Play`, `Pause`, `Reset`, and speed selector (`0.5×`, `1×`, `1.5×`, `2×`)
  - Live **Priority Queue (Max-UB)** panel, **Current Step Inspection** panel, **What is happening now?** narrative, **Live Runtime Statistics**, and collapsible **View Algorithm** pseudocode with active-line highlighting
- **Final Result & Complexity Summary:** Optimal profit, total weight/capacity, selected original item IDs, item selection table, highlighted optimal decision path, observed node statistics, and asymptotic complexity analysis.

---

## Technology Used

- **HTML5**
- **CSS3**
- **Vanilla JavaScript (ES6+)**
- No external frameworks, build tools, or backend servers required.

---

## How to Run

### Option 1:
Open `index.html` directly in any modern web browser.

### Option 2:
Open the project folder in VS Code and launch **VS Code Live Server** on `index.html`.

---

## Input Format

- **Number of Items:** Integer from `1` to `12` (capped at 12 for readable tree visualization; not a mathematical limitation of the problem).
- **Knapsack Capacity:** Positive numeric value (`> 0`).
- **Items Table:** For each item `i`, enter:
  - **Weight:** Non-negative number (`>= 0`)
  - **Profit:** Non-negative number (`>= 0`)

### Verified Sample Dataset
- **Capacity:** `16`
- **Items:**
  - Item 1: Weight = `2`, Profit = `40`
  - Item 2: Weight = `5`, Profit = `30`
  - Item 3: Weight = `10`, Profit = `50`
  - Item 4: Weight = `5`, Profit = `10`
- **Optimal Output:** Maximum Profit = `90`, Total Weight = `12 / 16`, Selected Items = `Item 1, Item 3`.

---

## Complexity

- **Worst-Case Time Complexity:** $O(2^n)$ — In adversarial inputs where pruning is ineffective, the algorithm may explore a large portion of the binary state-space tree.
- **Best Case:** Heavy pruning occurs early, so only a small fraction of the state-space tree is explored.
- **Average Case:** Input-dependent; depends on item weights, profits, capacity, ratio ordering, and upper-bound tightness.
- **Worst-Case Space Complexity:** Exponential (up to $O(2^n)$) for Best-First Branch & Bound because the priority queue can store many live frontier nodes simultaneously.

> *Branch & Bound improves practical performance through pruning, but its worst-case complexity remains exponential.*

---

## Project Structure

```text
DAA_END_SEM_ASSIGNMENT/
│
├── index.html          # Responsive single-page layout & SVG flow diagram
├── css/
│   └── style.css       # Dark navy academic theme, tree & UI styling
├── js/
│   ├── algorithm.js    # Max-heap PQ, fractional UB, Best-First B&B solver & snapshot tracer
│   ├── visualizer.js   # Tree layout engine, SVG edges, node states, playback & zoom
│   └── app.js          # Input management, validation, presets & event wiring
└── README.md           # Project documentation
```
