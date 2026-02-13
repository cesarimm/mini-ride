class Game2048 {
    constructor() {
        this.size = 4;
        this.grid = [];
        this.score = 0;
        this.best = localStorage.getItem('best2048') || 0;
        this.tileContainer = document.getElementById('tile-container');
        this.scoreElement = document.getElementById('score');
        this.bestElement = document.getElementById('best');
        this.gameMessage = document.getElementById('game-message');
        this.won = false;
        this.over = false;
        
        this.init();
        this.setupEventListeners();
    }
    
    init() {
        this.grid = this.emptyGrid();
        this.score = 0;
        this.won = false;
        this.over = false;
        this.updateScore();
        this.updateBest();
        this.hideMessage();
        this.addRandomTile();
        this.addRandomTile();
        this.updateDisplay();
    }
    
    emptyGrid() {
        const grid = [];
        for (let x = 0; x < this.size; x++) {
            const row = [];
            for (let y = 0; y < this.size; y++) {
                row.push(0);
            }
            grid.push(row);
        }
        return grid;
    }
    
    addRandomTile() {
        const cells = this.availableCells();
        if (cells.length) {
            const randomCell = cells[Math.floor(Math.random() * cells.length)];
            const value = Math.random() < 0.9 ? 2 : 4;
            this.grid[randomCell.x][randomCell.y] = value;
            return true;
        }
        return false;
    }
    
    availableCells() {
        const cells = [];
        for (let x = 0; x < this.size; x++) {
            for (let y = 0; y < this.size; y++) {
                if (this.grid[x][y] === 0) {
                    cells.push({ x, y });
                }
            }
        }
        return cells;
    }
    
    move(direction) {
        if (this.over || this.won) return;
        
        const vector = this.getVector(direction);
        const traversals = this.buildTraversals(vector);
        let moved = false;
        
        traversals.x.forEach(x => {
            traversals.y.forEach(y => {
                const cell = { x, y };
                const tile = this.grid[x][y];
                
                if (tile) {
                    const positions = this.findFarthestPosition(cell, vector);
                    const next = positions.next;
                    
                    if (next && this.grid[next.x][next.y] === tile) {
                        const merged = tile * 2;
                        this.grid[x][y] = 0;
                        this.grid[next.x][next.y] = merged;
                        this.score += merged;
                        moved = true;
                        
                        if (merged === 2048 && !this.won) {
                            this.won = true;
                            this.showMessage('You win!', 'game-won');
                        }
                    } else if (positions.farthest.x !== x || positions.farthest.y !== y) {
                        this.grid[x][y] = 0;
                        this.grid[positions.farthest.x][positions.farthest.y] = tile;
                        moved = true;
                    }
                }
            });
        });
        
        if (moved) {
            this.addRandomTile();
            this.updateDisplay();
            this.updateScore();
            
            if (!this.movesAvailable()) {
                this.over = true;
                this.showMessage('Game over!', 'game-over');
            }
        }
    }
    
    getVector(direction) {
        const map = {
            0: { x: 0, y: -1 }, // Up
            1: { x: 1, y: 0 },  // Right
            2: { x: 0, y: 1 },  // Down
            3: { x: -1, y: 0 }  // Left
        };
        return map[direction];
    }
    
    buildTraversals(vector) {
        const traversals = { x: [], y: [] };
        
        for (let pos = 0; pos < this.size; pos++) {
            traversals.x.push(pos);
            traversals.y.push(pos);
        }
        
        if (vector.x === 1) traversals.x = traversals.x.reverse();
        if (vector.y === 1) traversals.y = traversals.y.reverse();
        
        return traversals;
    }
    
    findFarthestPosition(cell, vector) {
        let previous;
        let current = { x: cell.x, y: cell.y };
        
        do {
            previous = { x: current.x, y: current.y };
            current = { x: previous.x + vector.x, y: previous.y + vector.y };
        } while (this.withinBounds(current) && this.grid[current.x][current.y] === 0);
        
        return {
            farthest: previous,
            next: this.withinBounds(current) ? current : null
        };
    }
    
    withinBounds(position) {
        return position.x >= 0 && position.x < this.size &&
               position.y >= 0 && position.y < this.size;
    }
    
    movesAvailable() {
        return this.availableCells().length > 0 || this.tileMatchesAvailable();
    }
    
    tileMatchesAvailable() {
        for (let x = 0; x < this.size; x++) {
            for (let y = 0; y < this.size; y++) {
                const tile = this.grid[x][y];
                if (tile) {
                    for (let direction = 0; direction < 4; direction++) {
                        const vector = this.getVector(direction);
                        const cell = { x: x + vector.x, y: y + vector.y };
                        
                        if (this.withinBounds(cell) && this.grid[cell.x][cell.y] === tile) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }
    
    updateDisplay() {
        this.tileContainer.innerHTML = '';
        
        for (let x = 0; x < this.size; x++) {
            for (let y = 0; y < this.size; y++) {
                if (this.grid[x][y]) {
                    this.addTile(x, y, this.grid[x][y]);
                }
            }
        }
    }
    
    addTile(x, y, value) {
        const tile = document.createElement('div');
        tile.className = `tile tile-${value}`;
        tile.textContent = value;
        tile.style.left = `${y * 121.25 + 15}px`;
        tile.style.top = `${x * 121.25 + 15}px`;
        this.tileContainer.appendChild(tile);
    }
    
    updateScore() {
        this.scoreElement.textContent = this.score;
        if (this.score > this.best) {
            this.best = this.score;
            this.updateBest();
        }
    }
    
    updateBest() {
        this.bestElement.textContent = this.best;
        localStorage.setItem('best2048', this.best);
    }
    
    showMessage(text, className) {
        this.gameMessage.querySelector('p').textContent = text;
        this.gameMessage.className = `game-message ${className}`;
        this.gameMessage.style.display = 'block';
    }
    
    hideMessage() {
        this.gameMessage.style.display = 'none';
    }
    
    setupEventListeners() {
        // Keyboard controls
        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                this.move(0);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                this.move(1);
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                this.move(2);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                this.move(3);
            }
        });
        
        // Touch/swipe controls
        let touchStartX = 0;
        let touchStartY = 0;
        
        document.addEventListener('touchstart', (e) => {
            if (e.touches.length > 0) {
                touchStartX = e.touches[0].clientX;
                touchStartY = e.touches[0].clientY;
            }
        });
        
        document.addEventListener('touchend', (e) => {
            if (!touchStartX || !touchStartY) return;
            
            const touchEndX = e.changedTouches[0].clientX;
            const touchEndY = e.changedTouches[0].clientY;
            
            const dx = touchEndX - touchStartX;
            const dy = touchEndY - touchStartY;
            
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);
            
            if (Math.max(absDx, absDy) > 30) {
                if (absDx > absDy) {
                    this.move(dx > 0 ? 1 : 3); // Right or Left
                } else {
                    this.move(dy > 0 ? 2 : 0); // Down or Up
                }
            }
            
            touchStartX = 0;
            touchStartY = 0;
        });
        
        // Restart button
        document.getElementById('restart-button').addEventListener('click', () => {
            this.init();
        });
        
        // Retry button in game message
        document.querySelector('.retry-button').addEventListener('click', () => {
            this.init();
        });
    }
}

// Initialize the game when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new Game2048();
});
