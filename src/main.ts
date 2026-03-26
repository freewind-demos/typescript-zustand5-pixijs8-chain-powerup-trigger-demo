import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js'
import { create } from 'zustand'
import gsap from 'gsap'

// =============================================================================
// Types
// =============================================================================

type CellType = 'normal' | 'rocket' | 'bomb'
type PowerupState = 'idle' | 'triggering' | 'active'

interface Cell {
  x: number
  y: number
  type: CellType
  powerupState: PowerupState
  container: Container | null
}

interface ChainEvent {
  type: 'match' | 'rocket' | 'bomb'
  cells: { x: number; y: number }[]
  triggeredPowerups: { x: number; y: number }[]
}

interface GameState {
  grid: Cell[][]
  gridSize: { cols: number; rows: number }
  cellSize: number
  chainQueue: ChainEvent[]
  isProcessingChain: boolean
  chainCount: number

  // Actions
  initGrid: () => void
  processMatch: (cells: { x: number; y: number }[]) => void
  triggerPowerup: (x: number, y: number) => void
  addToChainQueue: (event: ChainEvent) => void
  processChainQueue: () => void
  setCellPowerupState: (x: number, y: number, state: PowerupState) => void
}

// =============================================================================
// Zustand Store
// =============================================================================

const GRID_COLS = 8
const GRID_ROWS = 8
const CELL_SIZE = 60

const createInitialGrid = (): Cell[][] => {
  const grid: Cell[][] = []
  for (let y = 0; y < GRID_ROWS; y++) {
    const row: Cell[] = []
    for (let x = 0; x < GRID_COLS; x++) {
      // Randomly place powerups (rocket or bomb) with 10% chance each
      const rand = Math.random()
      let type: CellType = 'normal'
      if (rand < 0.1) type = 'rocket'
      else if (rand < 0.2) type = 'bomb'

      row.push({
        x,
        y,
        type,
        powerupState: 'idle',
        container: null
      })
    }
    grid.push(row)
  }
  return grid
}

export const useGameStore = create<GameState>((set, get) => ({
  grid: [],
  gridSize: { cols: GRID_COLS, rows: GRID_ROWS },
  cellSize: CELL_SIZE,
  chainQueue: [],
  isProcessingChain: false,
  chainCount: 0,

  initGrid: () => {
    set({ grid: createInitialGrid(), chainCount: 0 })
  },

  processMatch: (cells) => {
    const { grid } = get()
    const state = get()

    // Find if any powerups are in the match or adjacent
    const triggeredPowerups: { x: number; y: number }[] = []
    const matchSet = new Set(cells.map(c => `${c.x},${c.y}`))

    for (const cell of cells) {
      // Check adjacent cells for powerups
      const neighbors = [
        { x: cell.x - 1, y: cell.y },
        { x: cell.x + 1, y: cell.y },
        { x: cell.x, y: cell.y - 1 },
        { x: cell.x, y: cell.y + 1 }
      ]

      for (const n of neighbors) {
        if (n.x >= 0 && n.x < GRID_COLS && n.y >= 0 && n.y < GRID_ROWS) {
          const neighborCell = grid[n.y][n.x]
          if (neighborCell.type !== 'normal' && neighborCell.powerupState === 'idle') {
            if (!triggeredPowerups.some(p => p.x === n.x && p.y === n.y)) {
              triggeredPowerups.push({ x: n.x, y: n.y })
            }
          }
        }
      }
    }

    // Add chain event
    state.addToChainQueue({
      type: 'match',
      cells,
      triggeredPowerups
    })
  },

  triggerPowerup: (x, y) => {
    const { grid } = get()
    const cell = grid[y][x]
    if (cell.powerupState !== 'idle') return

    set(state => ({
      grid: state.grid.map((row, ry) =>
        row.map((col, cx) =>
          cx === x && ry === y ? { ...col, powerupState: 'triggering' } : col
        )
      )
    }))

    const state = get()
    state.addToChainQueue({
      type: cell.type as 'rocket' | 'bomb',
      cells: [{ x, y }],
      triggeredPowerups: []
    })
  },

  addToChainQueue: (event) => {
    set(state => ({
      chainQueue: [...state.chainQueue, event]
    }))

    if (!get().isProcessingChain) {
      get().processChainQueue()
    }
  },

  processChainQueue: () => {
    const { chainQueue } = get()
    if (chainQueue.length === 0) {
      set({ isProcessingChain: false })
      return
    }

    set({ isProcessingChain: true, chainCount: get().chainCount + 1 })

    const event = chainQueue[0]
    const state = get()

    // Process the event
    if (event.type === 'match') {
      // Clear matched cells and trigger adjacent powerups
      for (const cell of event.cells) {
        state.setCellPowerupState(cell.x, cell.y, 'active')
      }

      // Trigger adjacent powerups
      for (const powerup of event.triggeredPowerups) {
        state.triggerPowerup(powerup.x, powerup.y)
      }
    } else if (event.type === 'rocket') {
      // Rocket triggers: clear entire row
      const eventData = event.cells[0]
      for (let x = 0; x < GRID_COLS; x++) {
        state.setCellPowerupState(x, eventData.y, 'active')
      }
    } else if (event.type === 'bomb') {
      // Bomb triggers: clear 3x3 area
      const eventData = event.cells[0]
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = eventData.x + dx
          const ny = eventData.y + dy
          if (nx >= 0 && nx < GRID_COLS && ny >= 0 && ny < GRID_ROWS) {
            state.setCellPowerupState(nx, ny, 'active')
          }
        }
      }
    }

    // Remove processed event and continue
    setTimeout(() => {
      set(state => ({
        chainQueue: state.chainQueue.slice(1)
      }))
      get().processChainQueue()
    }, 300)
  },

  setCellPowerupState: (x, y, newState) => {
    set(state => ({
      grid: state.grid.map((row, ry) =>
        row.map((col, cx) =>
          cx === x && ry === y ? { ...col, powerupState: newState } : col
        )
      )
    }))
  }
}))

// =============================================================================
// Game Renderer
// =============================================================================

class GameRenderer {
  private app: Application
  private gridContainer: Container
  private cellGraphics: Map<string, Graphics> = new Map()
  private chainText: Text | null = null
  private store: typeof useGameStore

  constructor() {
    this.app = new Application()
    this.gridContainer = new Container()
    this.store = useGameStore
  }

  async init() {
    await this.app.init({
      width: GRID_COLS * CELL_SIZE + 100,
      height: GRID_ROWS * CELL_SIZE + 100,
      backgroundColor: 0x1a1a2e,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true
    })

    const canvas = this.app.canvas as HTMLCanvasElement
    canvas.style.position = 'absolute'
    canvas.style.left = '50%'
    canvas.style.top = '50%'
    canvas.style.transform = 'translate(-50%, -50%)'
    document.getElementById('app')?.appendChild(canvas)

    // Setup grid container centered
    this.gridContainer.x = 50
    this.gridContainer.y = 50
    this.app.stage.addChild(this.gridContainer)

    // Chain count text
    const textStyle = new TextStyle({
      fontFamily: 'Arial',
      fontSize: 24,
      fill: 0xffffff,
      fontWeight: 'bold'
    })
    this.chainText = new Text({ text: 'Chain: 0', style: textStyle })
    this.chainText.x = 50
    this.chainText.y = 10
    this.app.stage.addChild(this.chainText)

    // Initialize grid in store
    this.store.getState().initGrid()

    // Subscribe to store changes
    this.store.subscribe((state, prevState) => {
      this.renderGrid()
      if (state.chainCount !== prevState.chainCount) {
        this.updateChainText(state.chainCount)
      }
    })

    // Setup click handler
    this.app.stage.eventMode = 'static'
    this.app.stage.hitArea = this.app.screen
    this.app.stage.on('pointerdown', (e) => this.handleClick(e))

    this.renderGrid()
  }

  private getKey(x: number, y: number) {
    return `${x},${y}`
  }

  private handleClick(e: { global: { x: number; y: number } }) {
    const localX = e.global.x - this.gridContainer.x
    const localY = e.global.y - this.gridContainer.y
    const cellX = Math.floor(localX / CELL_SIZE)
    const cellY = Math.floor(localY / CELL_SIZE)

    if (cellX >= 0 && cellX < GRID_COLS && cellY >= 0 && cellY < GRID_ROWS) {
      // Create a match of 3 cells in a row/column starting from clicked cell
      const matchCells: { x: number; y: number }[] = []
      for (let i = 0; i < 3; i++) {
        if (cellX + i < GRID_COLS) {
          matchCells.push({ x: cellX + i, y: cellY })
        }
      }
      this.store.getState().processMatch(matchCells)
    }
  }

  private renderGrid() {
    const state = this.store.getState()

    // Clear old graphics
    this.gridContainer.removeChildren()
    this.cellGraphics.clear()

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const cell = state.grid[y][x]
        const graphics = new Graphics()

        // Draw cell background
        const colors: Record<CellType, number> = {
          normal: 0x4a4a6a,
          rocket: 0xff6b35,
          bomb: 0x8b5cf6
        }
        const color = colors[cell.type]

        graphics.rect(2, 2, CELL_SIZE - 4, CELL_SIZE - 4)
        graphics.fill({ color, alpha: 0.8 })
        graphics.stroke({ color: 0xffffff, width: 2, alpha: 0.3 })

        // Draw powerup indicator
        if (cell.type !== 'normal') {
          const iconColor = cell.type === 'rocket' ? 0xffff00 : 0xff0000
          graphics.circle(CELL_SIZE / 2, CELL_SIZE / 2, 10)
          graphics.fill({ color: iconColor })
        }

        // Visual feedback for state changes
        if (cell.powerupState === 'active') {
          gsap.to(graphics, {
            alpha: 0,
            duration: 0.3,
            onComplete: () => {
              graphics.clear()
              graphics.rect(2, 2, CELL_SIZE - 4, CELL_SIZE - 4)
              graphics.fill({ color: 0x333333 })
            }
          })
        } else if (cell.powerupState === 'triggering') {
          gsap.fromTo(graphics,
            { scale: 1 },
            { scale: 1.2, duration: 0.15, yoyo: true, repeat: 3 }
          )
        }

        graphics.x = x * CELL_SIZE
        graphics.y = y * CELL_SIZE
        graphics.eventMode = 'static'
        graphics.cursor = 'pointer'

        this.gridContainer.addChild(graphics)
        this.cellGraphics.set(this.getKey(x, y), graphics)
      }
    }
  }

  private updateChainText(count: number) {
    if (this.chainText) {
      this.chainText.text = `Chain: ${count}`
      gsap.fromTo(this.chainText,
        { scale: 1.3, color: 0xff6b35 },
        { scale: 1, color: 0xffffff, duration: 0.3 }
      )
    }
  }
}

// =============================================================================
// Main Entry
// =============================================================================

const game = new GameRenderer()
game.init().then(() => {
  console.log('Chain Powerup Trigger Demo initialized')
})
