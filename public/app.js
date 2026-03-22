/**
 * Inventory Management System - Frontend JavaScript
 * Connects the HTML interface to the backend API
 */

// Global variables
let authToken = localStorage.getItem('authToken');
let currentUser = null;
let items = [];
let racks = [];

// API Base URL
const API_BASE = window.location.origin;

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

/**
 * Initialize the application
 */
async function initializeApp() {
    // Check if user is authenticated
    if (authToken) {
        try {
            await validateSession();
            showMainContent();
            loadDashboard();
        } catch (error) {
            console.error('Session validation failed:', error);
            showLogin();
        }
    } else {
        showLogin();
    }

    // Setup event listeners
    setupEventListeners();
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
    // Login form
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    
    // Register form
    document.getElementById('registerForm').addEventListener('submit', handleRegister);
    
    // Add item form
    document.getElementById('addItemForm').addEventListener('submit', handleAddItem);
    
    // Add rack form
    document.getElementById('addRackForm').addEventListener('submit', handleAddRack);
    
    // Report form
    document.getElementById('reportForm').addEventListener('submit', handleGenerateReport);
    
    // Import form
    document.getElementById('importForm').addEventListener('submit', handleImportData);
    
    // Export form
    document.getElementById('exportForm').addEventListener('submit', handleExportData);
}

/**
 * API Helper Functions
 */
async function apiCall(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const config = {
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        },
        ...options
    };

    if (authToken) {
        config.headers.Authorization = `Bearer ${authToken}`;
    }

    try {
        const response = await fetch(url, config);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error?.message || 'API request failed');
        }

        return data;
    } catch (error) {
        console.error('API call failed:', error);
        throw error;
    }
}

/**
 * Authentication Functions
 */
async function handleLogin(event) {
    event.preventDefault();
    
    const identifier = document.getElementById('identifier').value;
    const password = document.getElementById('password').value;

    try {
        showLoading(true);
        
        const response = await apiCall('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ identifier, password })
        });

        authToken = response.data.accessToken;
        currentUser = response.data.user;
        localStorage.setItem('authToken', authToken);

        showToast('Login successful!', 'success');
        hideModal('loginModal');
        showMainContent();
        loadDashboard();
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

async function handleRegister(event) {
    event.preventDefault();
    
    const username = document.getElementById('regUsername').value;
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    const role = document.getElementById('regRole').value;

    try {
        showLoading(true);
        
        const response = await apiCall('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username, email, password, role })
        });

        authToken = response.data.accessToken;
        currentUser = response.data.user;
        localStorage.setItem('authToken', authToken);

        showToast('Registration successful!', 'success');
        hideModal('registerModal');
        showMainContent();
        loadDashboard();
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

async function validateSession() {
    const response = await apiCall('/auth/validate');
    currentUser = response.data.user;
    document.getElementById('username').textContent = currentUser.username;
}

function logout() {
    authToken = null;
    currentUser = null;
    localStorage.removeItem('authToken');
    showLogin();
    showToast('Logged out successfully', 'info');
}

/**
 * UI Navigation Functions
 */
function showLogin() {
    document.getElementById('mainContent').style.display = 'none';
    showModal('loginModal');
}

function showRegister() {
    hideModal('loginModal');
    showModal('registerModal');
}

function showMainContent() {
    document.getElementById('mainContent').style.display = 'block';
    showSection('dashboard');
}

function showSection(sectionName) {
    // Hide all sections
    const sections = document.querySelectorAll('.content-section');
    sections.forEach(section => section.style.display = 'none');
    
    // Show selected section
    document.getElementById(`${sectionName}-section`).style.display = 'block';
    
    // Update navigation
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => link.classList.remove('active'));
    
    // Load section data
    switch(sectionName) {
        case 'dashboard':
            loadDashboard();
            break;
        case 'items':
            loadItems();
            break;
        case 'racks':
            loadRacks();
            break;
        case 'reports':
            loadReports();
            break;
        case 'import-export':
            loadImportExport();
            break;
    }
}

/**
 * Dashboard Functions
 */
async function loadDashboard() {
    try {
        showLoading(true);
        
        // Load dashboard data
        const [itemsResponse, racksResponse, lowStockResponse] = await Promise.all([
            apiCall('/items'),
            apiCall('/racks'),
            apiCall('/items/low-stock/10')
        ]);

        // Update stats
        document.getElementById('totalItems').textContent = itemsResponse.data.pagination?.total || itemsResponse.data.items.length;
        document.getElementById('totalRacks').textContent = racksResponse.data.racks.length;
        document.getElementById('lowStockItems').textContent = lowStockResponse.data.items.length;
        
        // Calculate total value
        const totalValue = itemsResponse.data.items.reduce((sum, item) => {
            return sum + (item.metadata?.value || 0) * item.quantity;
        }, 0);
        document.getElementById('totalValue').textContent = `$${totalValue.toLocaleString()}`;

        // Load recent activity
        await loadRecentActivity();
        
        // Load low stock alerts
        loadLowStockAlerts(lowStockResponse.data.items);
        
    } catch (error) {
        showToast('Failed to load dashboard data', 'error');
    } finally {
        showLoading(false);
    }
}

async function loadRecentActivity() {
    try {
        const response = await apiCall('/audit/logs?limit=5');
        const activities = response.data.logs;
        
        const container = document.getElementById('recentActivity');
        if (activities.length === 0) {
            container.innerHTML = '<p class="text-muted">No recent activity</p>';
            return;
        }
        
        container.innerHTML = activities.map(activity => `
            <div class="activity-item">
                <div class="activity-description">${formatActivityDescription(activity)}</div>
                <div class="activity-time">${formatDate(activity.timestamp)}</div>
                <div class="activity-user">by ${activity.userId?.username || 'System'}</div>
            </div>
        `).join('');
        
    } catch (error) {
        document.getElementById('recentActivity').innerHTML = '<p class="text-muted">Failed to load activity</p>';
    }
}

function loadLowStockAlerts(lowStockItems) {
    const container = document.getElementById('lowStockAlerts');
    
    if (lowStockItems.length === 0) {
        container.innerHTML = '<p class="text-muted">No low stock alerts</p>';
        return;
    }
    
    container.innerHTML = lowStockItems.map(item => `
        <div class="alert-item">
            <div class="alert-item-name">${item.name}</div>
            <div class="alert-item-quantity">Quantity: ${item.quantity}</div>
        </div>
    `).join('');
}

/**
 * Items Management Functions
 */
async function loadItems() {
    try {
        showLoading(true);
        
        const response = await apiCall('/items');
        items = response.data.items;
        
        displayItems(items);
        loadItemFilters();
        
    } catch (error) {
        showToast('Failed to load items', 'error');
    } finally {
        showLoading(false);
    }
}

function displayItems(itemsToShow) {
    const tbody = document.getElementById('itemsTableBody');
    
    if (itemsToShow.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No items found</td></tr>';
        return;
    }
    
    tbody.innerHTML = itemsToShow.map(item => `
        <tr>
            <td>${item.name}</td>
            <td>${item.description || '-'}</td>
            <td>${item.quantity}</td>
            <td>${item.category || '-'}</td>
            <td>${item.rackId?.rackNumber || 'Unassigned'}</td>
            <td>
                <div class="action-buttons">
                    <button class="btn btn-sm btn-outline-primary" onclick="editItem('${item._id}')">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteItem('${item._id}')">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadItemFilters() {
    // Load categories
    const categories = [...new Set(items.map(item => item.category).filter(Boolean))];
    const categoryFilter = document.getElementById('categoryFilter');
    categoryFilter.innerHTML = '<option value="">All Categories</option>' +
        categories.map(cat => `<option value="${cat}">${cat}</option>`).join('');
    
    // Load racks
    try {
        const response = await apiCall('/racks');
        const rackFilter = document.getElementById('rackFilter');
        const itemRackSelect = document.getElementById('itemRack');
        
        const rackOptions = response.data.racks.map(rack => 
            `<option value="${rack._id}">${rack.rackNumber}</option>`
        ).join('');
        
        rackFilter.innerHTML = '<option value="">All Racks</option>' + rackOptions;
        itemRackSelect.innerHTML = '<option value="">No Rack Assigned</option>' + rackOptions;
        
    } catch (error) {
        console.error('Failed to load racks for filters:', error);
    }
}

function searchItems() {
    const searchTerm = document.getElementById('itemSearch').value.toLowerCase();
    const filteredItems = items.filter(item => 
        item.name.toLowerCase().includes(searchTerm) ||
        (item.description && item.description.toLowerCase().includes(searchTerm))
    );
    displayItems(filteredItems);
}

function filterItems() {
    const categoryFilter = document.getElementById('categoryFilter').value;
    const rackFilter = document.getElementById('rackFilter').value;
    
    let filteredItems = items;
    
    if (categoryFilter) {
        filteredItems = filteredItems.filter(item => item.category === categoryFilter);
    }
    
    if (rackFilter) {
        filteredItems = filteredItems.filter(item => item.rackId?._id === rackFilter);
    }
    
    displayItems(filteredItems);
}

function clearFilters() {
    document.getElementById('itemSearch').value = '';
    document.getElementById('categoryFilter').value = '';
    document.getElementById('rackFilter').value = '';
    displayItems(items);
}

function showAddItemModal() {
    document.getElementById('addItemForm').reset();
    showModal('addItemModal');
}

async function handleAddItem(event) {
    event.preventDefault();
    
    const itemData = {
        name: document.getElementById('itemName').value,
        description: document.getElementById('itemDescription').value,
        quantity: parseInt(document.getElementById('itemQuantity').value),
        category: document.getElementById('itemCategory').value,
        rackId: document.getElementById('itemRack').value || null
    };

    try {
        showLoading(true);
        
        await apiCall('/items', {
            method: 'POST',
            body: JSON.stringify(itemData)
        });

        showToast('Item added successfully!', 'success');
        hideModal('addItemModal');
        loadItems();
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

async function addItem() {
    const form = document.getElementById('addItemForm');
    const event = new Event('submit');
    form.dispatchEvent(event);
}

async function deleteItem(itemId) {
    if (!confirm('Are you sure you want to delete this item?')) {
        return;
    }

    try {
        showLoading(true);
        
        await apiCall(`/items/${itemId}`, {
            method: 'DELETE'
        });

        showToast('Item deleted successfully!', 'success');
        loadItems();
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

/**
 * Racks Management Functions
 */
async function loadRacks() {
    try {
        showLoading(true);
        
        const response = await apiCall('/racks');
        racks = response.data.racks;
        
        displayRacks(racks);
        
    } catch (error) {
        showToast('Failed to load racks', 'error');
    } finally {
        showLoading(false);
    }
}

function displayRacks(racksToShow) {
    const container = document.getElementById('racksGrid');
    
    if (racksToShow.length === 0) {
        container.innerHTML = '<div class="col-12"><p class="text-center">No racks found</p></div>';
        return;
    }
    
    container.innerHTML = racksToShow.map(rack => {
        const capacity = rack.capacity || 100;
        const currentLoad = rack.currentLoad || 0;
        const percentage = (currentLoad / capacity) * 100;
        
        let statusClass = 'available';
        let statusText = 'Available';
        
        if (percentage >= 100) {
            statusClass = 'full';
            statusText = 'Full';
        } else if (percentage > 0) {
            statusClass = 'occupied';
            statusText = 'Occupied';
        }
        
        return `
            <div class="col-md-4 col-lg-3">
                <div class="rack-card ${statusClass}" onclick="viewRackDetails('${rack._id}')">
                    <div class="rack-header">
                        <div class="rack-number">${rack.rackNumber}</div>
                        <div class="rack-status ${statusClass}">${statusText}</div>
                    </div>
                    <div class="rack-info">
                        <div>Location: ${rack.location || 'Not specified'}</div>
                        <div>Zone: ${rack.zone || 'Not specified'}</div>
                    </div>
                    <div class="rack-capacity">
                        <div class="d-flex justify-content-between">
                            <small>Capacity</small>
                            <small>${currentLoad}/${capacity}</small>
                        </div>
                        <div class="capacity-bar">
                            <div class="capacity-fill ${percentage > 80 ? 'high' : percentage > 50 ? 'medium' : 'low'}" 
                                 style="width: ${percentage}%"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function showAddRackModal() {
    document.getElementById('addRackForm').reset();
    showModal('addRackModal');
}

async function handleAddRack(event) {
    event.preventDefault();
    
    const rackData = {
        rackNumber: document.getElementById('rackNumber').value,
        location: document.getElementById('rackLocation').value,
        capacity: parseInt(document.getElementById('rackCapacity').value) || null,
        zone: document.getElementById('rackZone').value
    };

    try {
        showLoading(true);
        
        await apiCall('/racks', {
            method: 'POST',
            body: JSON.stringify(rackData)
        });

        showToast('Rack added successfully!', 'success');
        hideModal('addRackModal');
        loadRacks();
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

async function addRack() {
    const form = document.getElementById('addRackForm');
    const event = new Event('submit');
    form.dispatchEvent(event);
}

/**
 * Reports Functions
 */
async function loadReports() {
    // Reports section is already loaded in HTML
    // This function can be extended to load recent reports
}

async function handleGenerateReport(event) {
    event.preventDefault();
    
    const reportType = document.getElementById('reportType').value;
    const format = document.getElementById('reportFormat').value;

    try {
        showLoading(true);
        
        const response = await apiCall('/reports/generate', {
            method: 'POST',
            body: JSON.stringify({
                type: reportType,
                format: format
            })
        });

        // Handle different response types
        if (format === 'pdf') {
            // For PDF, we might get a download URL
            if (response.data.downloadUrl) {
                window.open(response.data.downloadUrl, '_blank');
            }
        } else {
            // For JSON/CSV, trigger download
            downloadData(response.data, `${reportType}-report.${format}`);
        }

        showToast('Report generated successfully!', 'success');
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

/**
 * Import/Export Functions
 */
async function loadImportExport() {
    // Import/Export section is already loaded in HTML
}

async function handleImportData(event) {
    event.preventDefault();
    
    const fileInput = document.getElementById('importFile');
    const format = document.getElementById('importFormat').value;
    const skipDuplicates = document.getElementById('skipDuplicates').checked;

    if (!fileInput.files[0]) {
        showToast('Please select a file to import', 'error');
        return;
    }

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    formData.append('format', format);
    formData.append('skipDuplicates', skipDuplicates);

    try {
        showLoading(true);
        
        const response = await fetch(`${API_BASE}/import`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${authToken}`
            },
            body: formData
        });

        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error?.message || 'Import failed');
        }

        showToast(`Import completed! ${data.data.imported} items imported`, 'success');
        document.getElementById('importForm').reset();
        
        // Refresh items if we're on the items page
        if (document.getElementById('items-section').style.display !== 'none') {
            loadItems();
        }
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

async function handleExportData(event) {
    event.preventDefault();
    
    const format = document.getElementById('exportFormat').value;
    const fields = [];
    
    // Collect selected fields
    if (document.getElementById('exportName').checked) fields.push('name');
    if (document.getElementById('exportDescription').checked) fields.push('description');
    if (document.getElementById('exportQuantity').checked) fields.push('quantity');
    if (document.getElementById('exportCategory').checked) fields.push('category');

    try {
        showLoading(true);
        
        const response = await apiCall('/export', {
            method: 'POST',
            body: JSON.stringify({
                format: format,
                fields: fields
            })
        });

        // Trigger download
        downloadData(response.data, `inventory-export.${format}`);
        showToast('Export completed successfully!', 'success');
        
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
    }
}

/**
 * Utility Functions
 */
function showModal(modalId) {
    const modal = new bootstrap.Modal(document.getElementById(modalId));
    modal.show();
}

function hideModal(modalId) {
    const modal = bootstrap.Modal.getInstance(document.getElementById(modalId));
    if (modal) {
        modal.hide();
    }
}

function showLoading(show) {
    const spinner = document.getElementById('loadingSpinner');
    if (show) {
        spinner.classList.remove('d-none');
    } else {
        spinner.classList.add('d-none');
    }
}

function showToast(message, type = 'info') {
    const toastContainer = document.getElementById('toastContainer');
    const toastId = 'toast-' + Date.now();
    
    const bgClass = {
        'success': 'bg-success',
        'error': 'bg-danger',
        'warning': 'bg-warning',
        'info': 'bg-info'
    }[type] || 'bg-info';
    
    const icon = {
        'success': 'fas fa-check-circle',
        'error': 'fas fa-exclamation-circle',
        'warning': 'fas fa-exclamation-triangle',
        'info': 'fas fa-info-circle'
    }[type] || 'fas fa-info-circle';
    
    const toastHtml = `
        <div id="${toastId}" class="toast" role="alert">
            <div class="toast-header ${bgClass} text-white">
                <i class="${icon} me-2"></i>
                <strong class="me-auto">Inventory System</strong>
                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast"></button>
            </div>
            <div class="toast-body">
                ${message}
            </div>
        </div>
    `;
    
    toastContainer.insertAdjacentHTML('beforeend', toastHtml);
    
    const toast = new bootstrap.Toast(document.getElementById(toastId));
    toast.show();
    
    // Remove toast element after it's hidden
    document.getElementById(toastId).addEventListener('hidden.bs.toast', function() {
        this.remove();
    });
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleString();
}

function formatActivityDescription(activity) {
    const actionMap = {
        'create': 'Created',
        'update': 'Updated',
        'delete': 'Deleted',
        'login': 'Logged in',
        'logout': 'Logged out'
    };
    
    const action = actionMap[activity.action] || activity.action;
    const entityType = activity.entityType || 'item';
    
    return `${action} ${entityType}`;
}

function downloadData(data, filename) {
    const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
        type: 'application/octet-stream'
    });
    
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
}

// Additional helper functions for future features
function editItem(itemId) {
    // TODO: Implement edit item functionality
    showToast('Edit functionality coming soon!', 'info');
}

function viewRackDetails(rackId) {
    // TODO: Implement rack details view
    showToast('Rack details view coming soon!', 'info');
}