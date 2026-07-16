// ============================================
// CONFIGURATION - JSONBin.io
// ============================================
// Toàn bộ config (title, startDate, tasks) được lưu trên JSONBin.
// Chỉ cần điền API Key và Bin ID.
const CONFIG = {
    apiKey: '$2a$10$qYJN0Ve433YxRv1PKDX1Hu9H45gu8SU324qamMX/6TkR8KwHckXce',
    binId: '6a575f72f5f4af5e2991dfcc'
};

// ============================================
// APP STATE & STORAGE
// ============================================
const STORAGE_KEY = 'habit-tracker-30days';

class HabitTracker {
    constructor(config) {
        this.apiKey = config.apiKey;
        this.binId = config.binId;
        this.isLoading = true;
        this.showLoading();
        this.loadData().then(() => {
            this.isLoading = false;
            this.hideLoading();
            this.init();
        }).catch(error => {
            console.error('Lỗi khi tải dữ liệu:', error);
            this.hideLoading();
            alert('Không thể tải dữ liệu từ JSONBin. Kiểm tra API Key, Bin ID và kết nối internet.');
        });
    }

    // Áp dụng config từ cloud
    applyConfig(cloudConfig) {
        this.challengeTitle = cloudConfig.challengeTitle;
        this.startDateString = cloudConfig.startDate;
        this.startDate = new Date(this.startDateString);
        
        // Chuẩn hóa tasks: string -> {title}, object giữ nguyên
        this.tasks = cloudConfig.dailyTasks.map(task => {
            if (typeof task === 'string') {
                return { title: task };
            }
            return task;
        });
    }

    // Đảm bảo progress đủ 30 ngày, theo thứ tự mảng tasks
    normalizeProgress(progress) {
        const data = {};
        for (let day = 1; day <= 30; day++) {
            data[day] = [];
            this.tasks.forEach((task, taskIndex) => {
                if (task.subtasks && task.subtasks.length > 0) {
                    // Task có subtasks: lưu mảng boolean
                    data[day][taskIndex] = task.subtasks.map((_, subIndex) => {
                        const oldValue = progress?.[day]?.[taskIndex];
                        return Array.isArray(oldValue) ? (oldValue[subIndex] === true) : false;
                    });
                } else {
                    // Task không có subtasks: lưu boolean
                    data[day][taskIndex] = progress?.[day]?.[taskIndex] === true;
                }
            });
        }
        return data;
    }

    showLoading() {
        const overlay = document.getElementById('loadingOverlay');
        if (overlay) {
            overlay.classList.remove('hidden');
            overlay.classList.add('flex');
        }
    }

    hideLoading() {
        const overlay = document.getElementById('loadingOverlay');
        if (overlay) {
            overlay.classList.add('hidden');
            overlay.classList.remove('flex');
        }
    }

    async loadData() {
        // Load from cloud (required)
        const record = await this.loadFromCloud();
        if (!record || !record.config) {
            throw new Error('Dữ liệu không hợp lệ từ JSONBin');
        }

        // Apply config và normalize progress
        this.applyConfig(record.config);
        this.data = this.normalizeProgress(record.progress);

        // Save to localStorage as backup
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            config: record.config,
            progress: this.data
        }));
    }

    async loadFromCloud() {
        const response = await fetch(`https://api.jsonbin.io/v3/b/${this.binId}/latest`, {
            method: 'GET',
            headers: {
                'X-Master-Key': this.apiKey
            }
        });

        if (!response.ok) {
            throw new Error(`JSONBin API error: ${response.status}`);
        }

        const result = await response.json();
        return result.record;
    }

    // Toàn bộ record lưu trên JSONBin: config + progress
    buildRecord() {
        return {
            config: {
                challengeTitle: this.challengeTitle,
                startDate: this.startDateString,
                dailyTasks: this.tasks
            },
            progress: this.data
        };
    }

    async saveData() {
        const record = this.buildRecord();

        // Save to localStorage immediately
        localStorage.setItem(STORAGE_KEY, JSON.stringify(record));

        // Save to cloud
        try {
            await this.saveToCloud(record);
        } catch (error) {
            console.warn('Không thể lưu lên cloud:', error);
        }
    }

    async saveToCloud(record) {
        const response = await fetch(`https://api.jsonbin.io/v3/b/${this.binId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'X-Master-Key': this.apiKey
            },
            body: JSON.stringify(record)
        });

        if (!response.ok) {
            throw new Error('Failed to save to cloud');
        }
    }

    toggleTask(day, taskIndex, subtaskIndex = null) {
        if (subtaskIndex !== null) {
            // Toggle subtask
            this.data[day][taskIndex][subtaskIndex] = !this.data[day][taskIndex][subtaskIndex];
        } else {
            // Toggle task (no subtasks)
            this.data[day][taskIndex] = !this.data[day][taskIndex];
        }
        this.saveData();
        this.updateUI();
    }

    getDayProgress(day) {
        let total = 0;
        let completed = 0;

        this.tasks.forEach((task, taskIndex) => {
            if (task.subtasks && task.subtasks.length > 0) {
                // Task có subtasks: đếm từng subtask
                task.subtasks.forEach((_, subIndex) => {
                    total++;
                    if (this.data[day][taskIndex][subIndex]) {
                        completed++;
                    }
                });
            } else {
                // Task không có subtasks: đếm 1
                total++;
                if (this.data[day][taskIndex]) {
                    completed++;
                }
            }
        });

        return {
            completed,
            total,
            percentage: total > 0 ? Math.round((completed / total) * 100) : 0
        };
    }

    getOverallProgress() {
        let totalTasks = 0;
        let completedTasks = 0;
        
        for (let day = 1; day <= 30; day++) {
            const progress = this.getDayProgress(day);
            totalTasks += progress.total;
            completedTasks += progress.completed;
        }
        
        return {
            completed: completedTasks,
            total: totalTasks,
            percentage: Math.round((completedTasks / totalTasks) * 100)
        };
    }

    getCurrentDay() {
        const today = new Date();
        const diffTime = today - this.startDate;
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
        return Math.max(1, Math.min(30, diffDays));
    }

    getDateForDay(day) {
        const date = new Date(this.startDate);
        date.setDate(date.getDate() + day - 1);
        return date;
    }

    getCurrentStreak() {
        const currentDay = this.getCurrentDay();
        let streak = 0;
        
        for (let day = currentDay; day >= 1; day--) {
            const progress = this.getDayProgress(day);
            if (progress.percentage >= 80) { // >=80% = hoàn thành
                streak++;
            } else {
                break;
            }
        }
        
        return streak;
    }

    init() {
        this.renderDaysGrid();
        this.renderTodayTasks();
        this.updateStats();
        this.setupEventListeners();
        this.updateTitle();
    }

    updateTitle() {
        document.getElementById('challengeTitle').textContent = this.challengeTitle;
        document.title = this.challengeTitle;
    }

    renderDaysGrid() {
        const grid = document.getElementById('daysGrid');
        const currentDay = this.getCurrentDay();
        grid.innerHTML = '';

        for (let day = 1; day <= 30; day++) {
            const progress = this.getDayProgress(day);
            const date = this.getDateForDay(day);
            const isCurrent = day === currentDay;
            const isFuture = day > currentDay;
            
            const dayCard = document.createElement('div');
            dayCard.className = `
                relative aspect-square rounded-xl border-2 transition-all duration-200 cursor-pointer
                ${isCurrent ? 'border-primary bg-primary/10 dark:bg-primary/20 ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : ''}
                ${!isCurrent && !isFuture && progress.percentage === 100 ? 'border-success bg-success/10 dark:bg-success/20' : ''}
                ${!isCurrent && !isFuture && progress.percentage < 100 && progress.percentage > 0 ? 'border-cta bg-cta/10 dark:bg-cta/20' : ''}
                ${!isCurrent && !isFuture && progress.percentage === 0 ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700' : ''}
                ${isFuture ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 opacity-50' : ''}
                hover:shadow-lg hover:scale-105
            `;
            
            dayCard.innerHTML = `
                <div class="absolute inset-0 flex flex-col items-center justify-center p-1">
                    <div class="text-base sm:text-lg font-bold ${isCurrent ? 'text-primary' : progress.percentage === 100 ? 'text-success' : 'text-slate-900 dark:text-white'}">${day}</div>
                    ${!isFuture ? `<div class="text-[10px] sm:text-xs font-medium mt-0.5 ${progress.percentage === 100 ? 'text-success' : progress.percentage > 0 ? 'text-cta' : 'text-slate-400'}">${progress.percentage}%</div>` : ''}
                </div>
            `;
            
            dayCard.addEventListener('click', () => this.openDayModal(day));
            grid.appendChild(dayCard);
        }
    }

    renderTodayTasks() {
        const currentDay = this.getCurrentDay();
        const tasksList = document.getElementById('tasksList');
        const progress = this.getDayProgress(currentDay);
        
        document.getElementById('todayTasksProgress').textContent = `${progress.completed}/${progress.total}`;
        
        tasksList.innerHTML = this.tasks.map((task, taskIndex) => {
            if (task.subtasks && task.subtasks.length > 0) {
                // Task có subtasks
                const allChecked = task.subtasks.every((_, subIndex) => this.data[currentDay][taskIndex][subIndex]);
                return `
                <div class="rounded-xl border-2 ${allChecked ? 'border-success bg-success/5 dark:bg-success/10' : 'border-slate-200 dark:border-slate-700'} p-4 transition-all duration-200">
                    <div class="font-semibold text-slate-900 dark:text-white mb-3">${task.title}</div>
                    <div class="space-y-2 pl-2">
                        ${task.subtasks.map((subtask, subIndex) => {
                            const isChecked = this.data[currentDay][taskIndex][subIndex];
                            return `
                            <label class="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors duration-200 cursor-pointer group">
                                <div class="relative flex-shrink-0">
                                    <input 
                                        type="checkbox" 
                                        class="sr-only"
                                        ${isChecked ? 'checked' : ''}
                                        onchange="tracker.toggleTask(${currentDay}, ${taskIndex}, ${subIndex})"
                                    >
                                    <div class="w-5 h-5 rounded border-2 ${isChecked ? 'border-success bg-success' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'} flex items-center justify-center transition-all duration-200 group-hover:border-primary">
                                        <svg class="w-3 h-3 text-white transition-all duration-200 ${isChecked ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path>
                                        </svg>
                                    </div>
                                </div>
                                <span class="text-sm ${isChecked ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-700 dark:text-slate-300'}">${subtask}</span>
                            </label>
                            `;
                        }).join('')}
                    </div>
                </div>
                `;
            } else {
                // Task không có subtasks
                const isChecked = this.data[currentDay][taskIndex];
                return `
                <label class="flex items-center gap-4 p-4 rounded-xl border-2 ${isChecked ? 'border-success bg-success/5 dark:bg-success/10' : 'border-slate-200 dark:border-slate-700'} hover:border-primary hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-all duration-200 cursor-pointer group">
                    <div class="relative flex-shrink-0">
                        <input 
                            type="checkbox" 
                            class="sr-only"
                            ${isChecked ? 'checked' : ''}
                            onchange="tracker.toggleTask(${currentDay}, ${taskIndex})"
                        >
                        <div class="w-6 h-6 rounded-lg border-2 ${isChecked ? 'border-success bg-success' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'} flex items-center justify-center transition-all duration-200 group-hover:border-primary ${isChecked ? 'group-hover:bg-success/90' : 'group-hover:bg-primary/10'}">
                            <svg class="w-4 h-4 text-white transition-all duration-200 ${isChecked ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path>
                            </svg>
                        </div>
                    </div>
                    <div class="flex-1">
                        <span class="font-medium ${isChecked ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-900 dark:text-white'} group-hover:text-primary transition-colors duration-200">${task.title}</span>
                    </div>
                </label>
                `;
            }
        }).join('');
    }

    openDayModal(day) {
        const modal = document.getElementById('dayModal');
        const date = this.getDateForDay(day);
        const progress = this.getDayProgress(day);
        const isFuture = day > this.getCurrentDay();
        
        document.getElementById('modalTitle').textContent = `Ngày ${day}`;
        document.getElementById('modalDate').textContent = date.toLocaleDateString('vi-VN', { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        });
        
        const modalTasksList = document.getElementById('modalTasksList');
        
        if (isFuture) {
            modalTasksList.innerHTML = `
                <div class="text-center py-8">
                    <svg class="w-16 h-16 text-slate-300 dark:text-slate-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path>
                    </svg>
                    <p class="text-slate-500 dark:text-slate-400">Ngày này chưa đến</p>
                </div>
            `;
        } else {
            modalTasksList.innerHTML = `
                <div class="mb-4 flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-700/50 rounded-xl">
                    <span class="text-sm font-medium text-slate-600 dark:text-slate-400">Tiến độ</span>
                    <span class="text-lg font-bold ${progress.percentage === 100 ? 'text-success' : 'text-primary'}">${progress.completed}/${progress.total} (${progress.percentage}%)</span>
                </div>
                ${this.tasks.map((task, taskIndex) => {
                    if (task.subtasks && task.subtasks.length > 0) {
                        // Task có subtasks
                        const allChecked = task.subtasks.every((_, subIndex) => this.data[day][taskIndex][subIndex]);
                        return `
                        <div class="rounded-xl border-2 ${allChecked ? 'border-success bg-success/5 dark:bg-success/10' : 'border-slate-200 dark:border-slate-700'} p-4 transition-all duration-200">
                            <div class="font-semibold text-slate-900 dark:text-white mb-3">${task.title}</div>
                            <div class="space-y-2 pl-2">
                                ${task.subtasks.map((subtask, subIndex) => {
                                    const isChecked = this.data[day][taskIndex][subIndex];
                                    return `
                                    <label class="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors duration-200 cursor-pointer group">
                                        <div class="relative flex-shrink-0">
                                            <input 
                                                type="checkbox" 
                                                class="sr-only"
                                                ${isChecked ? 'checked' : ''}
                                                onchange="tracker.toggleTask(${day}, ${taskIndex}, ${subIndex})"
                                            >
                                            <div class="w-5 h-5 rounded border-2 ${isChecked ? 'border-success bg-success' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'} flex items-center justify-center transition-all duration-200 group-hover:border-primary">
                                                <svg class="w-3 h-3 text-white transition-all duration-200 ${isChecked ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path>
                                                </svg>
                                            </div>
                                        </div>
                                        <span class="text-sm ${isChecked ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-700 dark:text-slate-300'}">${subtask}</span>
                                    </label>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                        `;
                    } else {
                        // Task không có subtasks
                        const isChecked = this.data[day][taskIndex];
                        return `
                        <label class="flex items-center gap-4 p-4 rounded-xl border-2 ${isChecked ? 'border-success bg-success/5 dark:bg-success/10' : 'border-slate-200 dark:border-slate-700'} hover:border-primary hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-all duration-200 cursor-pointer group">
                            <div class="relative flex-shrink-0">
                                <input 
                                    type="checkbox" 
                                    class="sr-only"
                                    ${isChecked ? 'checked' : ''}
                                    onchange="tracker.toggleTask(${day}, ${taskIndex})"
                                >
                                <div class="w-6 h-6 rounded-lg border-2 ${isChecked ? 'border-success bg-success' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'} flex items-center justify-center transition-all duration-200 group-hover:border-primary ${isChecked ? 'group-hover:bg-success/90' : 'group-hover:bg-primary/10'}">
                                    <svg class="w-4 h-4 text-white transition-all duration-200 ${isChecked ? 'opacity-100 scale-100' : 'opacity-0 scale-50'}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path>
                                    </svg>
                                </div>
                            </div>
                            <div class="flex-1">
                                <span class="font-medium ${isChecked ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-900 dark:text-white'} group-hover:text-primary transition-colors duration-200">${task.title}</span>
                            </div>
                        </label>
                        `;
                    }
                }).join('')}
            `;
        }
        
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    closeDayModal() {
        const modal = document.getElementById('dayModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    updateStats() {
        const currentDay = this.getCurrentDay();
        const currentDate = this.getDateForDay(currentDay);
        const overallProgress = this.getOverallProgress();
        const streak = this.getCurrentStreak();
        
        document.getElementById('currentDay').textContent = currentDay;
        document.getElementById('currentDate').textContent = currentDate.toLocaleDateString('vi-VN', {
            weekday: 'short',
            month: 'short',
            day: 'numeric'
        });
        
        document.getElementById('overallProgress').textContent = `${overallProgress.percentage}%`;
        document.getElementById('progressBar').style.width = `${overallProgress.percentage}%`;
        
        document.getElementById('currentStreak').textContent = streak;
    }

    updateUI() {
        this.renderDaysGrid();
        this.renderTodayTasks();
        this.updateStats();
        
        // Update modal if it's open
        const modal = document.getElementById('dayModal');
        if (!modal.classList.contains('hidden')) {
            const dayMatch = document.getElementById('modalTitle').textContent.match(/\d+/);
            if (dayMatch) {
                this.openDayModal(parseInt(dayMatch[0]));
            }
        }
    }

    setupEventListeners() {
        // Close modal
        document.getElementById('closeModal').addEventListener('click', () => this.closeDayModal());
        
        // Close modal on backdrop click
        document.getElementById('dayModal').addEventListener('click', (e) => {
            if (e.target.id === 'dayModal') {
                this.closeDayModal();
            }
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeDayModal();
            }
        });
    }
}

// ============================================
// INITIALIZE APP
// ============================================
let tracker;

document.addEventListener('DOMContentLoaded', () => {
    tracker = new HabitTracker(CONFIG);
});
