# Chain Powerup Trigger Demo

## 简介

演示在宝石/糖果类消除游戏中，当普通匹配触碰到火箭或炸弹道具时，如何触发连锁激活效果。技术栈：TypeScript + Zustand 5 + Pixi.js 8 + GSAP 3。

## 快速开始

### 环境要求

- Node.js 18+
- npm 或 yarn

### 运行

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

然后在浏览器打开 http://localhost:5173

## 概念讲解

### 第一部分：Zustand 5 状态管理

Zustand 是一个轻量级的状态管理库，版本 5 采用了新的 API 设计。

```typescript
import { create } from 'zustand'

interface GameState {
  grid: Cell[][]
  chainQueue: ChainEvent[]
  isProcessingChain: boolean
  chainCount: number

  // Actions
  processMatch: (cells: { x: number; y: number }[]) => void
  triggerPowerup: (x: number, y: number) => void
  addToChainQueue: (event: ChainEvent) => void
}

const useGameStore = create<GameState>((set, get) => ({
  // Initial state
  grid: [],
  chainQueue: [],
  isProcessingChain: false,
  chainCount: 0,

  // Actions implement state mutations
  processMatch: (cells) => {
    const { grid } = get()
    // Find adjacent powerups that should trigger
    const triggeredPowerups = findAdjacentPowerups(cells, grid)
    get().addToChainQueue({ type: 'match', cells, triggeredPowerups })
  },

  triggerPowerup: (x, y) => {
    // Set powerup to triggering state
    set(state => ({
      grid: state.grid.map((row, ry) =>
        row.map((col, cx) =>
          cx === x && ry === y ? { ...col, powerupState: 'triggering' } : col
        )
      )
    }))
  }
}))
```

核心思想：状态和操作放在一起，组件通过 `useGameStore()` 订阅变化。

### 第二部分：Pixi.js 8 渲染

Pixi.js 8 是 2D 游戏渲染引擎，使用新的 API 风格。

```typescript
import { Application, Container, Graphics } from 'pixi.js'

const app = await Application.init({
  width: 800,
  height: 600,
  backgroundColor: 0x1a1a2e,
  antialias: true
})

// Container 用于组织游戏对象
const gridContainer = new Container()
gridContainer.x = 50
gridContainer.y = 50
app.stage.addChild(gridContainer)

// Graphics 用于绘制形状
const graphics = new Graphics()
graphics.rect(0, 0, 100, 100)
graphics.fill({ color: 0xff6b35 })
graphics.x = 100
graphics.y = 100
gridContainer.addChild(graphics)

// 事件处理
graphics.eventMode = 'static'
graphics.cursor = 'pointer'
graphics.on('pointerdown', () => {
  console.log('Clicked!')
})
```

### 第三部分：GSAP 3 动画

GSAP (GreenSock Animation Platform) 提供高性能动画。

```typescript
import gsap from 'gsap'

// 基础补间动画
gsap.to(graphics, {
  alpha: 0,
  duration: 0.3
})

// 带重复的动画
gsap.fromTo(graphics,
  { scale: 1 },
  { scale: 1.2, duration: 0.15, yoyo: true, repeat: 3 }
)

// 链式调用
gsap.to(text, { scale: 1.3, duration: 0.15 })
  .to(text, { scale: 1, color: 0xffffff, duration: 0.3 })
```

### 第四部分：连锁触发逻辑

连锁触发的核心是事件队列和状态机。

```typescript
interface ChainEvent {
  type: 'match' | 'rocket' | 'bomb'
  cells: { x: number; y: number }[]
  triggeredPowerups: { x: number; y: number }[]
}

addToChainQueue: (event) => {
  // 添加事件到队列
  set(state => ({
    chainQueue: [...state.chainQueue, event]
  }))

  // 如果没有正在处理，则开始处理队列
  if (!get().isProcessingChain) {
    get().processChainQueue()
  }
}

processChainQueue: () => {
  const { chainQueue } = get()
  if (chainQueue.length === 0) {
    set({ isProcessingChain: false })
    return
  }

  const event = chainQueue[0]

  if (event.type === 'match') {
    // 处理匹配，触发相邻的道具
    for (const cell of event.cells) {
      checkAndTriggerAdjacentPowerups(cell)
    }
  } else if (event.type === 'rocket') {
    // 火箭：清除整行
    for (let x = 0; x < GRID_COLS; x++) {
      activateCell(x, event.cells[0].y)
    }
  } else if (event.type === 'bomb') {
    // 炸弹：清除 3x3 区域
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        activateCell(event.cells[0].x + dx, event.cells[0].y + dy)
      }
    }
  }

  // 延迟处理下一个事件，实现连锁效果
  setTimeout(() => {
    set(state => ({ chainQueue: state.chainQueue.slice(1) }))
    get().processChainQueue()
  }, 300)
}
```

## 完整示例

### 游戏初始化

```typescript
// 初始化 Pixi.js 应用
const app = await Application.init({
  width: GRID_COLS * CELL_SIZE + 100,
  height: GRID_ROWS * CELL_SIZE + 100,
  backgroundColor: 0x1a1a2e
})

// 初始化 Zustand store
useGameStore.getState().initGrid()

// 订阅状态变化，重新渲染
useGameStore.subscribe((state, prevState) => {
  renderGrid()
  updateChainText(state.chainCount)
})
```

### 网格渲染

```typescript
function renderGrid() {
  const state = useGameStore.getState()

  for (let y = 0; y < GRID_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) {
      const cell = state.grid[y][x]
      const graphics = new Graphics()

      // 根据道具类型设置颜色
      const colors = { normal: 0x4a4a6a, rocket: 0xff6b35, bomb: 0x8b5cf6 }
      graphics.rect(2, 2, CELL_SIZE - 4, CELL_SIZE - 4)
      graphics.fill({ color: colors[cell.type], alpha: 0.8 })

      // 激活状态动画
      if (cell.powerupState === 'active') {
        gsap.to(graphics, { alpha: 0, duration: 0.3 })
      } else if (cell.powerupState === 'triggering') {
        gsap.fromTo(graphics,
          { scale: 1 },
          { scale: 1.2, duration: 0.15, yoyo: true, repeat: 3 }
        )
      }
    }
  }
}
```

## 完整讲解（中文）

这是一个模拟宝石消除游戏连锁触发机制的 Demo。

### 核心机制

1. **道具类型**：普通格子（灰色）、火箭（橙色）、炸弹（紫色）

2. **连锁触发流程**：
   - 点击网格产生 3 个连续格子的匹配
   - 匹配会检查相邻的道具格子
   - 如果相邻格子是火箭或炸弹且未激活，则触发该道具
   - 道具触发后产生新的效果（火箭清行、炸弹清 3x3 区域）
   - 新效果可能触发更多道具，形成连锁

3. **状态管理**：
   - 使用 Zustand 管理游戏状态
   - `chainQueue` 存储待处理的事件队列
   - `isProcessingChain` 标记是否正在处理连锁
   - `chainCount` 记录当前连锁次数

4. **视觉反馈**：
   - GSAP 动画提供消除和触发效果
   - 道具激活时有缩放动画
   - 格子消除时淡出
   - 连锁次数显示在左上角

### 如何测试

1. 启动项目后，网格会随机生成火箭和炸弹
2. 点击任意位置会产生 3 格水平匹配
3. 如果匹配触碰到火箭（橙色），会清除整行
4. 如果匹配触碰到炸弹（紫色），会清除周围 3x3 区域
5. 连锁效果会累加 Chain 计数器

### 技术组合的优势

- **Zustand 5**：简洁的状态管理，支持 subscribe 订阅特定变化
- **Pixi.js 8**：高性能 2D 渲染，Container 层级管理方便
- **GSAP 3**：专业游戏动画，补间动画强大
- **TypeScript**：类型安全，代码提示准确

## 注意事项

- Demo 默认网格较小（8x8），道具触发效果可能重叠
- 实际游戏中需要考虑更复杂的消除规则（4 连、5 连等）
- 道具之间的连锁可能需要限制最大连锁次数防止死循环
