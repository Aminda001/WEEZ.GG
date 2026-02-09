class BusinessManager {
  constructor() {
    this.store = window.dataStore;
    this.currentUser = null;
    this.currentPage = "market";
    this.notifications = new Set(); // Track active notifications

    // Initialize app
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.setupNavigation();
    this.showAuth();
    
    // Auto-login from session if available
    this.tryAutoLogin();
  }

  tryAutoLogin() {
    // Check for saved session (in a real app, you'd use secure tokens)
    const savedUser = localStorage.getItem('weezgg_last_user');
    if (savedUser) {
      try {
        const user = JSON.parse(savedUser);
        // Note: In production, you should use proper authentication tokens
        // This is just for demo convenience
        document.getElementById('loginUsername').value = user.username;
      } catch (e) {
        // Clear invalid saved data
        localStorage.removeItem('weezgg_last_user');
      }
    }
  }

  setupEventListeners() {
    // Auth tabs switching
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", e => this.switchAuthTab(e));
    });

    // Auth buttons
    document.getElementById("loginBtn").addEventListener("click", () => this.login());
    document.getElementById("registerBtn").addEventListener("click", () => this.registerCustomer());

    // Quick admin login buttons
    document.querySelectorAll(".btn-admin").forEach(btn => {
      btn.addEventListener("click", e => {
        const user = e.currentTarget.dataset.user;
        document.getElementById("loginUsername").value = user;
        document.getElementById("loginPassword").focus();
      });
    });

    // Logout button
    document.getElementById("logoutBtn").addEventListener("click", () => this.logout());

    // Storage sync across tabs
    window.addEventListener("storage", (ev) => {
      if (ev.key && ev.key.includes("weezgg_business_data")) {
        this.store.loadData();
        if (this.currentUser) {
          this.showNotification("Data updated from another tab", "info");
          this.renderCurrentPage();
        }
      }
    });

    // Listen for custom storage events
    window.addEventListener('storageUpdated', () => {
      if (this.currentUser) {
        this.renderCurrentPage();
      }
    });

    // Modal close events
    document.getElementById("modalClose").addEventListener("click", () => this.hideModal());
    document.getElementById("modalOverlay").addEventListener("click", (e) => {
      if (e.target.id === "modalOverlay") this.hideModal();
    });

    // Escape key to close modal
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.getElementById("modalOverlay").classList.contains("hidden")) {
        this.hideModal();
      }
    });

    // Global click delegation for dynamic elements
    document.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;

      const action = target.dataset.action;
      e.preventDefault();
      e.stopPropagation();

      try {
        switch (action) {
          // Inventory actions
          case "openAddItem":
            return this.openItemModal();
          case "editItem":
            return this.openItemModal(target.dataset.id);
          case "deleteItem":
            return this.deleteItem(target.dataset.id);

          // Order actions
          case "acceptOrder":
            return this.setOrderStatus(target.dataset.id, "Accepted");
          case "deliverOrder":
            return this.setOrderStatus(target.dataset.id, "Delivered");
          case "viewOrder":
            return this.viewOrder(target.dataset.id);
          case "cancelOrder":
            return this.cancelOrder(target.dataset.id);

          // CRM actions
          case "viewCustomerOrders":
            return this.viewCustomerOrders(target.dataset.name);
          case "viewCustomerDetails":
            return this.viewCustomerDetails(target.dataset.name);

          // Marketplace actions
          case "openBuy":
            return this.openPurchaseModal(target.dataset.id);
          case "viewItemDetails":
            return this.viewItemDetails(target.dataset.id);

          // Salary actions
          case "setAdvance":
            return this.setAdvance(target.dataset.name);
          case "calculateSalary":
            return this.calculateSalary(target.dataset.name);

          // Account panel actions
          case "openUserModal":
            return this.openUserModal();
          case "editUser":
            return this.openUserModal(target.dataset.username, target.dataset.type);
          case "deleteUser":
            return this.deleteUser(target.dataset.username);
          case "generateOffer":
            return this.generateOffer();
          case "viewOffer":
            return this.viewOffer(target.dataset.code);

          // System actions
          case "exportData":
            return this.exportData();
          case "importData":
            return this.importData();
          case "clearData":
            return this.clearAllData();

          // Navigation
          case "goToMarket":
            return this.loadPage("market");
          case "goToMyOrders":
            return this.loadPage("myorders");
        }
      } catch (err) {
        this.showNotification(err.message || "Something went wrong", "error");
        console.error("Action error:", err);
      }
    });

    // Form submissions
    document.addEventListener("submit", (e) => {
      if (e.target.matches("#purchaseForm")) {
        e.preventDefault();
        this.handlePurchaseForm(e.target);
      }
    });
  }

  setupNavigation() {
    // Handle hash-based routing
    window.addEventListener("hashchange", () => {
      const hash = window.location.hash.substring(1);
      const validPages = ["dashboard", "orders", "salaries", "inventory", "crm", "account", "market", "myorders"];
      const page = validPages.includes(hash) ? hash : "market";
      this.loadPage(page);
    });

    // Initial page load from hash
    const hash = window.location.hash.substring(1);
    if (hash && this.currentUser) {
      this.loadPage(hash);
    }

    // Nav item clicks
    document.querySelectorAll(".nav-item").forEach(item => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        const page = e.currentTarget.dataset.page;
        this.loadPage(page);
      });
    });
  }

  switchAuthTab(e) {
    const tab = e.target.dataset.tab;
    
    // Update tab buttons
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.classList.remove("active");
    });
    e.target.classList.add("active");
    
    // Update forms
    document.querySelectorAll(".auth-form").forEach(form => {
      form.classList.remove("active");
    });
    document.getElementById(`${tab}Form`).classList.add("active");
  }

  login() {
    const username = document.getElementById("loginUsername").value.trim();
    const password = document.getElementById("loginPassword").value.trim();
    
    if (!username || !password) {
      return this.showNotification("Please enter username and password", "warning");
    }

    try {
      this.currentUser = this.store.loginUser(username, password);
      
      // Save last username for convenience (not secure for production)
      localStorage.setItem('weezgg_last_user', JSON.stringify({
        username: this.currentUser.username,
        timestamp: Date.now()
      }));
      
      this.showNotification(`Welcome back, ${this.currentUser.username}!`, "success");
      this.showApp();
      
      // Default landing page based on role
      if (this.currentUser.role === "admin") {
        this.loadPage("dashboard");
      } else {
        this.loadPage("market");
      }
    } catch (err) {
      this.showNotification(err.message, "error");
    }
  }

  registerCustomer() {
    const username = document.getElementById("registerUsername").value.trim();
    const password = document.getElementById("registerPassword").value.trim();
    
    if (!username || !password) {
      return this.showNotification("Please fill in all fields", "warning");
    }
    
    if (username.length < 3) {
      return this.showNotification("Username must be at least 3 characters", "warning");
    }
    
    if (password.length < 6) {
      return this.showNotification("Password must be at least 6 characters", "warning");
    }

    try {
      this.currentUser = this.store.registerCustomer(username, password);
      this.showNotification("Account created successfully! You are now logged in.", "success");
      this.showApp();
      this.loadPage("market");
    } catch (err) {
      this.showNotification(err.message, "error");
    }
  }

  logout() {
    // Clear saved session
    localStorage.removeItem('weezgg_last_user');
    
    this.currentUser = null;
    this.showNotification("You have been logged out", "info");
    this.showAuth();
    
    // Clear any active modals
    this.hideModal();
  }

  showAuth() {
    document.getElementById("authPage").classList.remove("hidden");
    document.getElementById("app").classList.add("hidden");
    
    // Clear form fields
    document.getElementById("loginPassword").value = "";
    document.getElementById("registerUsername").value = "";
    document.getElementById("registerPassword").value = "";
  }

  showApp() {
    document.getElementById("authPage").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");
    
    // Update user info in sidebar
    document.getElementById("currentUserName").textContent = this.currentUser.username;
    document.getElementById("currentUserRole").textContent = this.currentUser.role === "admin" ? "Administrator" : "Customer";
    
    // Show/hide admin-only elements
    document.querySelectorAll(".admin-only").forEach(el => {
      el.style.display = this.currentUser.role === "admin" ? "flex" : "none";
    });
    
    // Show/hide customer-only elements
    document.querySelectorAll(".customer-only").forEach(el => {
      el.style.display = this.currentUser.role === "customer" ? "flex" : "none";
    });
    
    // Update active nav item
    document.querySelectorAll(".nav-item").forEach(item => {
      item.classList.remove("active");
    });
    
    const currentNav = document.querySelector(`.nav-item[data-page="${this.currentPage}"]`);
    if (currentNav) {
      currentNav.classList.add("active");
    }
  }

  loadPage(page) {
    // Guard: require authentication
    if (!this.currentUser) {
      this.showAuth();
      return;
    }

    // Define page permissions
    const adminPages = ["dashboard", "orders", "salaries", "inventory", "crm", "account"];
    
    // Check permissions
    if (adminPages.includes(page) && this.currentUser.role !== "admin") {
      this.showNotification("This page is for administrators only", "warning");
      page = "market";
    }

    // Update current page
    this.currentPage = page;
    window.location.hash = page;
    
    // Update active nav item
    document.querySelectorAll(".nav-item").forEach(item => {
      item.classList.remove("active");
    });
    
    const currentNav = document.querySelector(`.nav-item[data-page="${page}"]`);
    if (currentNav) {
      currentNav.classList.add("active");
    }
    
    // Render page content
    this.renderCurrentPage();
  }

  renderCurrentPage() {
    const pageContent = document.getElementById("pageContent");
    
    // Add loading animation
    pageContent.innerHTML = `
      <div class="card">
        <div class="loading" style="text-align: center; padding: 40px;">
          <div style="font-size: 48px; margin-bottom: 20px;">
            <i class="fas fa-spinner fa-spin" style="color: var(--primary-blue);"></i>
          </div>
          <div style="color: var(--gray-dark);">Loading ${this.currentPage}...</div>
        </div>
      </div>
    `;
    
    // Delay render for smooth transition
    setTimeout(() => {
      try {
        switch (this.currentPage) {
          case "dashboard":
            this.renderDashboard();
            break;
          case "orders":
            this.renderOrders();
            break;
          case "salaries":
            this.renderSalaries();
            break;
          case "inventory":
            this.renderInventory();
            break;
          case "crm":
            this.renderCRM();
            break;
          case "account":
            this.renderAccountPanel();
            break;
          case "market":
            this.renderMarketplace();
            break;
          case "myorders":
            this.renderCustomerOrders();
            break;
          default:
            this.renderMarketplace();
        }
      } catch (error) {
        console.error("Render error:", error);
        pageContent.innerHTML = `
          <div class="card">
            <div style="text-align: center; padding: 40px; color: var(--danger);">
              <i class="fas fa-exclamation-triangle" style="font-size: 48px; margin-bottom: 20px;"></i>
              <h3>Error Loading Page</h3>
              <p>${error.message}</p>
              <button onclick="app.loadPage('market')" class="btn btn-primary" style="margin-top: 20px;">
                <i class="fas fa-home"></i> Go to Marketplace
              </button>
            </div>
          </div>
        `;
      }
    }, 100);
  }

  // ================= RENDER METHODS =================

  renderDashboard() {
    const financials = this.store.getFinancialSummary();
    const items = this.store.getDashboardItemStatus();
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-chart-line"></i> Dashboard
        </div>
        <div class="page-subtitle">
          Financial overview and system status
        </div>
      </div>

      <div class="grid grid-3">
        <div class="stat-card">
          <div class="stat-label">Total Earnings</div>
          <div class="stat-value">${financials.totalEarningsFormatted}</div>
          <div style="color: var(--success); font-size: 0.9rem;">
            <i class="fas fa-arrow-up"></i> From ${financials.deliveredOrders} delivered orders
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Total Cost</div>
          <div class="stat-value">${financials.totalCostFormatted}</div>
          <div style="color: var(--danger); font-size: 0.9rem;">
            <i class="fas fa-arrow-down"></i> Inventory and operational costs
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Net Profit</div>
          <div class="stat-value">${financials.netProfitFormatted}</div>
          <div style="color: var(--info); font-size: 0.9rem;">
            <i class="fas fa-chart-line"></i> Overall profitability
          </div>
        </div>
      </div>

      <div class="account-grid">
        <div class="card">
          <div class="card-header">
            <div class="card-title">Order Statistics</div>
            <span class="badge info">
              <i class="fas fa-receipt"></i> ${financials.totalOrders} Total
            </span>
          </div>
          <div style="padding: 20px;">
            <div style="display: flex; justify-content: space-around; text-align: center;">
              <div>
                <div style="font-size: 2.5rem; font-weight: 800; color: var(--warning);">
                  ${financials.pendingOrders}
                </div>
                <div style="color: var(--gray-dark); font-size: 0.9rem;">Pending</div>
              </div>
              <div>
                <div style="font-size: 2.5rem; font-weight: 800; color: var(--success);">
                  ${financials.deliveredOrders}
                </div>
                <div style="color: var(--gray-dark); font-size: 0.9rem;">Delivered</div>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title">Quick Actions</div>
            <span class="badge info">
              <i class="fas fa-bolt"></i> Fast Access
            </span>
          </div>
          <div style="padding: 20px;">
            <div style="display: flex; gap: 10px; flex-wrap: wrap;">
              <button class="btn btn-success" onclick="app.loadPage('inventory')">
                <i class="fas fa-boxes-stacked"></i> Manage Inventory
              </button>
              <button class="btn btn-info" onclick="app.loadPage('orders')">
                <i class="fas fa-receipt"></i> View Orders
              </button>
              <button class="btn btn-warning" onclick="app.loadPage('crm')">
                <i class="fas fa-users"></i> Customer CRM
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Inventory Status</div>
          <span class="badge ${items.some(i => i.quantity === 0) ? 'warn' : 'ok'}">
            <i class="fas fa-box"></i> ${items.filter(i => i.quantity > 0).length}/${items.length} In Stock
          </span>
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Item Name</th>
                <th>Code</th>
                <th>Quantity</th>
                <th>Price</th>
                <th>Status</th>
                <th>Category</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => `
                <tr>
                  <td style="font-weight: 600;">${this.escape(item.name)}</td>
                  <td><code>${this.escape(item.code)}</code></td>
                  <td>${item.quantity}</td>
                  <td style="font-weight: 600; color: var(--primary-blue);">
                    ${item.priceFormatted}
                  </td>
                  <td>
                    ${item.quantity > 0 
                      ? `<span class="badge ok"><i class="fas fa-check-circle"></i> In Stock</span>`
                      : `<span class="badge no"><i class="fas fa-times-circle"></i> Out of Stock</span>`
                    }
                  </td>
                  <td>
                    <span class="badge info">${this.escape(item.category)}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${items.some(i => i.quantity === 0) ? `
          <div style="margin-top: 15px; padding: 12px; background: rgba(255, 71, 87, 0.1); border-radius: 8px; border: 1px solid rgba(255, 71, 87, 0.2);">
            <i class="fas fa-exclamation-triangle" style="color: var(--danger);"></i>
            <span style="margin-left: 8px; color: var(--danger);">
              Some items are out of stock. Consider restocking soon.
            </span>
          </div>
        ` : ''}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderOrders() {
    const orders = this.store.getOrders();
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-receipt"></i> Order Management
        </div>
        <div class="page-subtitle">
          Track and manage customer orders
        </div>
      </div>

      <div class="grid grid-3">
        <div class="stat-card">
          <div class="stat-label">Total Orders</div>
          <div class="stat-value">${orders.length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Pending Orders</div>
          <div class="stat-value">${orders.filter(o => o.status === 'Pending').length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Delivered Orders</div>
          <div class="stat-value">${orders.filter(o => o.status === 'Delivered').length}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">All Orders</div>
          <div style="display: flex; gap: 10px; align-items: center;">
            <span class="badge info">
              <i class="fas fa-filter"></i> Filter
            </span>
            <select class="form-control" style="width: auto;" onchange="this.filterOrders(this.value)">
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="delivered">Delivered</option>
            </select>
          </div>
        </div>
        
        ${orders.length > 0 ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Total Price</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${orders.map(order => `
                  <tr>
                    <td><code>${order.id}</code></td>
                    <td style="font-weight: 600;">${this.escape(order.customerName)}</td>
                    <td>
                      <div style="font-weight: 600;">${this.escape(order.itemName)}</div>
                      <div style="font-size: 0.85rem; color: var(--gray-dark);">
                        ${order.itemEmoji} <code>${this.escape(order.itemCode)}</code>
                      </div>
                    </td>
                    <td>${order.quantity}</td>
                    <td style="font-weight: 700; color: var(--primary-blue);">
                      ${this.store.formatCurrency(order.totalPrice)}
                    </td>
                    <td>
                      ${order.status === 'Pending' 
                        ? `<span class="badge warn"><i class="fas fa-hourglass"></i> Pending</span>`
                        : order.status === 'Accepted'
                        ? `<span class="badge info"><i class="fas fa-check"></i> Accepted</span>`
                        : `<span class="badge ok"><i class="fas fa-truck"></i> Delivered</span>`
                      }
                    </td>
                    <td style="font-size: 0.85rem; color: var(--gray-dark);">
                      ${new Date(order.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                        <button class="btn btn-ghost btn-sm" data-action="viewOrder" data-id="${order.id}">
                          <i class="fas fa-eye"></i> View
                        </button>
                        ${order.status === 'Pending' ? `
                          <button class="btn btn-info btn-sm" data-action="acceptOrder" data-id="${order.id}">
                            <i class="fas fa-check"></i> Accept
                          </button>
                        ` : ''}
                        ${order.status === 'Accepted' ? `
                          <button class="btn btn-success btn-sm" data-action="deliverOrder" data-id="${order.id}">
                            <i class="fas fa-truck"></i> Deliver
                          </button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 72px; opacity: 0.3; margin-bottom: 20px;">
              <i class="fas fa-receipt"></i>
            </div>
            <h3 style="margin-bottom: 10px; color: var(--gray-dark);">No Orders Yet</h3>
            <p style="color: var(--gray); margin-bottom: 30px;">
              When customers make purchases from the marketplace, orders will appear here.
            </p>
            <button onclick="app.loadPage('market')" class="btn btn-primary">
              <i class="fas fa-store"></i> Go to Marketplace
            </button>
          </div>
        `}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

    renderSalaries() {
    const salaries = this.store.getAdminSalaries();
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-money-bill-wave"></i> Admin Salaries
        </div>
        <div class="page-subtitle">
          Profit sharing and advance management
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Salary Overview</div>
          <span class="badge info">
            <i class="fas fa-calendar"></i> Next Payday: ${salaries[0]?.nextPayday || 'N/A'}
          </span>
        </div>
        
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Admin Name</th>
                <th>Share of Profit</th>
                <th>Advance Taken</th>
                <th>Final Salary</th>
                <th>Add Advance</th>
              </tr>
            </thead>
            <tbody>
              ${salaries.map(admin => `
                <tr>
                  <td style="font-weight: 700;">
                    ${this.escape(admin.username)}
                    ${admin.isDefault ? ' <span class="badge info" style="font-size: 0.7rem;">Default</span>' : ''}
                  </td>
                  <td style="color: var(--success); font-weight: 600;">
                    ${admin.profitShare}
                  </td>
                  <td style="color: var(--warning);">
                    ${admin.advance}
                  </td>
                  <td style="color: ${admin.finalSalaryRaw < 0 ? 'var(--danger)' : 'var(--primary-blue)'}; font-weight: 800; font-size: 1.1rem;">
                    ${admin.finalSalary}
                    ${admin.finalSalaryRaw < 0 ? ' <span style="color: var(--danger); font-size: 0.8rem;">(Overdrawn)</span>' : ''}
                  </td>
                  <td>
                    <div style="display: flex; gap: 10px; align-items: center; min-width: 280px;">
                      <input 
                        class="form-control" 
                        style="max-width: 180px;" 
                        type="number" 
                        min="0" 
                        step="100" 
                        id="adv_${admin.username}"
                        placeholder="LKR amount" value="${admin.advanceRaw || ''}"
                        
                      >
                      <button 
                        class="btn btn-warning btn-sm" 
                        data-action="setAdvance" 
                        data-name="${admin.username}"
                        
                      >
                        <i class="fas fa-plus"></i> Set Advance
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        
        <div style="margin-top: 20px; padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
          <h4 style="margin-bottom: 10px; color: var(--gray-dark);">
            <i class="fas fa-info-circle"></i> Salary Information
          </h4>
          <ul style="color: var(--gray); margin: 0; padding-left: 20px;">
            <li>Salaries are automatically calculated from profit sharing</li>
            <li>Advances are deducted from the final salary amount</li>
            <li>Payday is the 1st of every month</li>
            <li>Default admin accounts (Januk, Tobi, Kitty) cannot receive advances</li>
            <li>Negative final salary means advance exceeds profit share</li>
          </ul>
        </div>
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderInventory() {
    const items = this.store.getItems();
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-boxes-stacked"></i> Inventory Management
        </div>
        <div class="page-subtitle">
          Add, edit, and manage your product inventory
        </div>
        <div class="actions-row">
          <button class="btn btn-success" data-action="openAddItem">
            <i class="fas fa-plus"></i> Add New Item
          </button>
          <button class="btn btn-info" onclick="app.exportInventory()">
            <i class="fas fa-download"></i> Export Inventory
          </button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Product Inventory</div>
          <span class="badge ${items.some(i => i.quantity === 0) ? 'warn' : 'ok'}">
            <i class="fas fa-box"></i> ${items.length} Items
          </span>
        </div>
        
        ${items.length > 0 ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Item Name</th>
                  <th>Cost</th>
                  <th>Price</th>
                  <th>Quantity</th>
                  <th>Status</th>
                  <th>Category</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${items.map(item => `
                  <tr>
                    <td><code>${this.escape(item.code)}</code></td>
                    <td style="font-weight: 600;">
                      ${item.emoji} ${this.escape(item.name)}
                    </td>
                    <td style="color: var(--danger);">
                      ${this.store.formatCurrency(item.cost)}
                    </td>
                    <td style="color: var(--success); font-weight: 700;">
                      ${this.store.formatCurrency(item.price)}
                    </td>
                    <td>
                      <span class="${item.quantity <= 10 ? 'badge warn' : ''}">
                        ${item.quantity}
                      </span>
                    </td>
                    <td>
                      ${item.quantity > 0 
                        ? `<span class="badge ok"><i class="fas fa-check-circle"></i> In Stock</span>`
                        : `<span class="badge no"><i class="fas fa-times-circle"></i> Out of Stock</span>`
                      }
                    </td>
                    <td>
                      <span class="badge info">${this.escape(item.category)}</span>
                    </td>
                    <td>
                      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                        <button class="btn btn-info btn-sm" data-action="editItem" data-id="${item.id}">
                          <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="btn btn-danger btn-sm" data-action="deleteItem" data-id="${item.id}">
                          <i class="fas fa-trash"></i> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          
          ${items.some(i => i.quantity <= 10 && i.quantity > 0) ? `
            <div style="margin-top: 15px; padding: 12px; background: rgba(255, 165, 2, 0.1); border-radius: 8px; border: 1px solid rgba(255, 165, 2, 0.2);">
              <i class="fas fa-exclamation-triangle" style="color: var(--warning);"></i>
              <span style="margin-left: 8px; color: var(--warning);">
                Some items are running low on stock (≤ 10 units). Consider restocking soon.
              </span>
            </div>
          ` : ''}
          
          ${items.some(i => i.quantity === 0) ? `
            <div style="margin-top: 15px; padding: 12px; background: rgba(255, 71, 87, 0.1); border-radius: 8px; border: 1px solid rgba(255, 71, 87, 0.2);">
              <i class="fas fa-exclamation-circle" style="color: var(--danger);"></i>
              <span style="margin-left: 8px; color: var(--danger);">
                Some items are out of stock. These items won't be available for purchase.
              </span>
            </div>
          ` : ''}
        ` : `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 72px; opacity: 0.3; margin-bottom: 20px;">
              <i class="fas fa-box-open"></i>
            </div>
            <h3 style="margin-bottom: 10px; color: var(--gray-dark);">No Items in Inventory</h3>
            <p style="color: var(--gray); margin-bottom: 30px;">
              Your inventory is empty. Add your first product to get started.
            </p>
            <button class="btn btn-success" data-action="openAddItem">
              <i class="fas fa-plus"></i> Add Your First Item
            </button>
          </div>
        `}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderCRM() {
    const customers = this.store.getCustomers();
    const orders = this.store.getOrders();
    
    const totalCustomers = customers.length;
    const activeOrders = orders.filter(o => o.status !== "Delivered").length;
    const deliveredOrders = orders.filter(o => o.status === "Delivered").length;
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-users"></i> Customer Relationship Management
        </div>
        <div class="page-subtitle">
          Manage customer tiers, spending, and order history
        </div>
      </div>

      <div class="grid grid-3">
        <div class="stat-card">
          <div class="stat-label">Total Customers</div>
          <div class="stat-value">${totalCustomers}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Active Orders</div>
          <div class="stat-value">${activeOrders}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Delivered Orders</div>
          <div class="stat-value">${deliveredOrders}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Customer List</div>
          <span class="badge info">
            <i class="fas fa-star"></i> Tier System
          </span>
        </div>
        
        ${customers.length > 0 ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Customer Name</th>
                  <th>Total Spent</th>
                  <th>Tier</th>
                  <th>Orders</th>
                  <th>Last Purchase</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${customers.map(customer => {
                  const customerOrders = this.store.getCustomerOrders(customer.username);
                  const lastOrder = customerOrders[0];
                  
                  return `
                    <tr>
                      <td style="font-weight: 700;">${this.escape(customer.username)}</td>
                      <td style="color: var(--primary-blue); font-weight: 600;">
                        ${customer.totalSpentFormatted}
                      </td>
                      <td>
                        <span class="badge tier-${customer.tier}">
                          <i class="fas fa-medal"></i> ${customer.tier.charAt(0).toUpperCase() + customer.tier.slice(1)}
                        </span>
                      </td>
                      <td>${customer.purchases}</td>
                      <td style="font-size: 0.85rem; color: var(--gray-dark);">
                        ${lastOrder ? new Date(lastOrder.createdAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td>
                        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                          <button class="btn btn-ghost btn-sm" data-action="viewCustomerOrders" data-name="${this.escapeAttr(customer.username)}">
                            <i class="fas fa-eye"></i> View Orders
                          </button>
                          <button class="btn btn-info btn-sm" data-action="viewCustomerDetails" data-name="${this.escapeAttr(customer.username)}">
                            <i class="fas fa-user"></i> Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 72px; opacity: 0.3; margin-bottom: 20px;">
              <i class="fas fa-user-friends"></i>
            </div>
            <h3 style="margin-bottom: 10px; color: var(--gray-dark);">No Customers Yet</h3>
            <p style="color: var(--gray); margin-bottom: 30px;">
              Customers will appear here once they register and make purchases.
            </p>
            <button onclick="app.loadPage('market')" class="btn btn-primary">
              <i class="fas fa-store"></i> Go to Marketplace
            </button>
          </div>
        `}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderMarketplace() {
    const items = this.store.getItems();
    const inStockItems = items.filter(item => item.quantity > 0);
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-store"></i> Marketplace
        </div>
        <div class="page-subtitle">
          Browse and purchase products from our catalog
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Available Products</div>
          <span class="badge ${inStockItems.length > 0 ? 'ok' : 'no'}">
            <i class="fas fa-box"></i> ${inStockItems.length} Available
          </span>
        </div>
        
        ${inStockItems.length > 0 ? `
          <div class="items-grid">
            ${inStockItems.map(item => {
              const outOfStock = item.quantity <= 0;
              
              return `
                <div class="item-card">
                  <div class="item-hero">
                    ${item.emoji || '📦'}
                  </div>
                  <div class="item-name">${this.escape(item.name)}</div>
                  <div class="item-meta">
                    <div><strong>Code:</strong> <code>${this.escape(item.code)}</code></div>
                    <div><strong>Category:</strong> ${this.escape(item.category)}</div>
                    <div>${this.escape(item.details || 'No description available')}</div>
                    <div style="margin-top: 10px;">
                      ${outOfStock
                        ? `<span class="badge no"><i class="fas fa-times-circle"></i> Out of Stock</span>`
                        : `<span class="badge ok"><i class="fas fa-check-circle"></i> ${item.quantity} in Stock</span>`
                      }
                    </div>
                  </div>
                  <div class="item-foot">
                    <div class="item-price">${this.store.formatCurrency(item.price)}</div>
                    <button 
                      class="btn ${outOfStock ? 'btn-ghost' : 'btn-success'}" 
                      data-action="openBuy" 
                      data-id="${item.id}"
                      ${outOfStock ? 'disabled' : ''}
                    >
                      <i class="fas fa-shopping-cart"></i> Purchase
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 72px; opacity: 0.3; margin-bottom: 20px;">
              <i class="fas fa-store-slash"></i>
            </div>
            <h3 style="margin-bottom: 10px; color: var(--gray-dark);">No Products Available</h3>
            <p style="color: var(--gray); margin-bottom: 30px;">
              All items are currently out of stock. Please check back later.
            </p>
            ${this.currentUser.role === 'admin' ? `
              <button onclick="app.loadPage('inventory')" class="btn btn-primary">
                <i class="fas fa-boxes-stacked"></i> Manage Inventory
              </button>
            ` : ''}
          </div>
        `}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderCustomerOrders() {
    const orders = this.store.getCustomerOrders(this.currentUser.username);
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-shopping-bag"></i> My Orders
        </div>
        <div class="page-subtitle">
          View your purchase history and order status
        </div>
      </div>

      <div class="grid grid-3">
        <div class="stat-card">
          <div class="stat-label">Total Orders</div>
          <div class="stat-value">${orders.length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Spent</div>
          <div class="stat-value">
            ${this.store.formatCurrency(orders.reduce((sum, order) => sum + order.totalPrice, 0))}
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Active Orders</div>
          <div class="stat-value">${orders.filter(o => o.status !== 'Delivered').length}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Order History</div>
          <span class="badge info">
            <i class="fas fa-history"></i> ${orders.length} Orders
          </span>
        </div>
        
        ${orders.length > 0 ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Total Price</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${orders.map(order => `
                  <tr>
                    <td><code>${order.id}</code></td>
                    <td>
                      <div style="font-weight: 600;">${this.escape(order.itemName)}</div>
                      <div style="font-size: 0.85rem; color: var(--gray-dark);">
                        ${order.itemEmoji} <code>${this.escape(order.itemCode)}</code>
                      </div>
                    </td>
                    <td>${order.quantity}</td>
                    <td style="font-weight: 700; color: var(--primary-blue);">
                      ${this.store.formatCurrency(order.totalPrice)}
                      ${order.discountAmount > 0 ? `
                        <div style="font-size: 0.8rem; color: var(--success);">
                          <i class="fas fa-tag"></i> Saved ${this.store.formatCurrency(order.discountAmount)}
                        </div>
                      ` : ''}
                    </td>
                    <td>
                      ${order.status === 'Pending' 
                        ? `<span class="badge warn"><i class="fas fa-hourglass"></i> Pending</span>`
                        : order.status === 'Accepted'
                        ? `<span class="badge info"><i class="fas fa-check"></i> Accepted</span>`
                        : `<span class="badge ok"><i class="fas fa-truck"></i> Delivered</span>`
                      }
                    </td>
                    <td style="font-size: 0.85rem; color: var(--gray-dark);">
                      ${new Date(order.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <button class="btn btn-ghost btn-sm" data-action="viewOrder" data-id="${order.id}">
                        <i class="fas fa-eye"></i> Details
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 72px; opacity: 0.3; margin-bottom: 20px;">
              <i class="fas fa-shopping-bag"></i>
            </div>
            <h3 style="margin-bottom: 10px; color: var(--gray-dark);">No Orders Yet</h3>
            <p style="color: var(--gray); margin-bottom: 30px;">
              You haven't placed any orders yet. Start shopping to see your orders here!
            </p>
            <button onclick="app.loadPage('market')" class="btn btn-success">
              <i class="fas fa-store"></i> Start Shopping
            </button>
          </div>
        `}
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  renderAccountPanel() {
    const users = this.store.listAllUsers();
    const offers = this.store.getOfferCodes().slice(0, 6); // Show latest 6
    
    const html = `
      <div class="page-header">
        <div class="page-title">
          <i class="fas fa-user-gear"></i> Account Control Panel
        </div>
        <div class="page-subtitle">
          Manage offer codes and user accounts
        </div>
      </div>

      <div class="account-grid">
        <!-- Offer Code Generator -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">Offer Code Generator</div>
            <span class="badge info">
              <i class="fas fa-tag"></i> Max 75%
            </span>
          </div>
          
          <div class="form-row">
            <div>
              <label>Admin Name</label>
              <input 
                class="form-control" 
                id="offerAdminName" 
                value="${this.escapeAttr(this.currentUser.username)}"
                readonly
              />
            </div>
            <div>
              <label>Discount (1-75%)</label>
              <input 
                class="form-control" 
                id="offerDiscount" 
                type="number" 
                min="1" 
                max="75" 
                value="10"
              />
            </div>
            <div>
              <label>Expiry Date</label>
              <input 
                class="form-control" 
                id="offerExpiry" 
                type="date" 
                value="${new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]}"
              />
            </div>
          </div>
          
          <div class="actions-row">
            <button class="btn btn-success" data-action="generateOffer">
              <i class="fas fa-wand-magic-sparkles"></i> Generate Code
            </button>
          </div>
          
          <div style="margin-top: 20px;">
            <h4 style="margin-bottom: 10px; color: var(--gray-dark);">
              <i class="fas fa-history"></i> Recent Offer Codes
            </h4>
            ${offers.length > 0 ? `
              <div style="display: flex; flex-direction: column; gap: 10px;">
                ${offers.map(offer => `
                  <div style="background: rgba(241, 42, 42, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; padding: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                      <div>
                        <div style="font-weight: 700;">
                          <code>${this.escape(offer.code)}</code>
                        </div>
                        <div style="font-size: 0.85rem; color: var(--gray);">
                          ${offer.discount}% off • Expires ${new Date(offer.expiresAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div>
                        ${offer.used 
                          ? `<span class="badge warn"><i class="fas fa-check"></i> Used</span>`
                          : `<span class="badge ok"><i class="fas fa-circle"></i> Active</span>`
                        }
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : `
              <div style="text-align: center; padding: 20px; color: var(--gray);">
                <i class="fas fa-tags" style="font-size: 2rem; opacity: 0.3; margin-bottom: 10px;"></i>
                <div>No offer codes generated yet</div>
              </div>
            `}
          </div>
        </div>

        <!-- Account Manager -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">Account Manager</div>
            <button class="btn btn-success btn-sm" data-action="openUserModal">
              <i class="fas fa-plus"></i> Add User
            </button>
          </div>
          
          ${users.length > 0 ? `
            <div class="table-container">
              <table>
                <thead>
                  <tr>
                    <th>User Name</th>
                    <th>Type</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${users.map(user => `
                    <tr>
                      <td style="font-weight: 700;">${this.escape(user.username)}</td>
                      <td>
                        ${user.type === 'Admin' 
                          ? `<span class="badge info"><i class="fas fa-user-tie"></i> Admin</span>`
                          : `<span class="badge ok"><i class="fas fa-user"></i> Customer</span>`
                        }
                        ${user.isDefault ? ' <span class="badge warn" style="font-size: 0.7rem;">Default</span>' : ''}
                      </td>
                      <td style="font-size: 0.85rem; color: var(--gray-dark);">
                        ${user.createdAt === 'System' ? 'System' : new Date(user.createdAt).toLocaleDateString()}
                      </td>
                      <td>
                        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                          <button 
                            class="btn btn-info btn-sm" 
                            data-action="editUser" 
                            data-username="${this.escapeAttr(user.username)}" 
                            data-type="${this.escapeAttr(user.type)}"
                            ${user.isDefault ? 'disabled' : ''}
                          >
                            <i class="fas fa-edit"></i> Edit
                          </button>
                          <button 
                            class="btn btn-danger btn-sm" 
                            data-action="deleteUser" 
                            data-username="${this.escapeAttr(user.username)}"
                            ${user.isDefault ? 'disabled' : ''}
                          >
                            <i class="fas fa-trash"></i> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `
            <div style="text-align: center; padding: 40px 20px; color: var(--gray);">
              <i class="fas fa-users" style="font-size: 2rem; opacity: 0.3; margin-bottom: 10px;"></i>
              <div>No users found</div>
            </div>
          `}
          
          <div style="margin-top: 20px; padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
            <h4 style="margin-bottom: 10px; color: var(--gray-dark);">
              <i class="fas fa-info-circle"></i> Information
            </h4>
            <ul style="color: var(--gray); margin: 0; padding-left: 20px;">
              <li>Default admin accounts cannot be edited or deleted</li>
              <li>Editing a user will update their password</li>
              <li>New admins can only be created by existing admins</li>
            </ul>
          </div>
        </div>
      </div>
      
      <!-- System Tools -->
      <div class="card">
        <div class="card-header">
          <div class="card-title">System Tools</div>
          <span class="badge warn">
            <i class="fas fa-tools"></i> Advanced
          </span>
        </div>
        <div style="padding: 20px;">
          <div style="display: flex; gap: 15px; flex-wrap: wrap;">
            <button class="btn btn-ghost" data-action="exportData">
              <i class="fas fa-download"></i> Export All Data
            </button>
            <button class="btn btn-ghost" data-action="importData">
              <i class="fas fa-upload"></i> Import Data
            </button>
            <button class="btn btn-danger" data-action="clearData">
              <i class="fas fa-trash"></i> Clear All Data
            </button>
          </div>
          <div style="margin-top: 15px; padding: 12px; background: rgba(255, 71, 87, 0.1); border-radius: 8px; border: 1px solid rgba(255, 71, 87, 0.2);">
            <i class="fas fa-exclamation-triangle" style="color: var(--danger);"></i>
            <span style="margin-left: 8px; color: var(--danger); font-size: 0.9rem;">
              Warning: These actions cannot be undone. Always export data before clearing.
            </span>
          </div>
        </div>
      </div>
    `;
    
    document.getElementById("pageContent").innerHTML = html;
  }

  // ================= ACTION METHODS =================

  openItemModal(itemId = null) {
    const isEditing = !!itemId;
    const item = isEditing ? this.store.getItem(itemId) : null;
    
    const modalHtml = `
      <div class="form-row">
        <div>
          <label>Item Code</label>
          <input 
            class="form-control" 
            id="itemCode" 
            value="${item ? this.escapeAttr(item.code) : ''}"
            ${isEditing ? 'readonly' : ''}
            placeholder="GM001"
          />
        </div>
        <div>
          <label>Item Name</label>
          <input 
            class="form-control" 
            id="itemName" 
            value="${item ? this.escapeAttr(item.name) : ''}"
            placeholder="Gaming Mouse"
          />
        </div>
        <div>
          <label>Emoji</label>
          <input 
            class="form-control" 
            id="itemEmoji" 
            value="${item ? this.escapeAttr(item.emoji) : '📦'}"
            placeholder="🖱️"
          />
        </div>
      </div>
      
      <div class="form-row">
        <div>
          <label>Cost (LKR)</label>
          <input 
            class="form-control" 
            id="itemCost" 
            type="number" 
            min="0" 
            step="100"
            value="${item ? item.cost : ''}"
            placeholder="2500"
          />
        </div>
        <div>
          <label>Price (LKR)</label>
          <input 
            class="form-control" 
            id="itemPrice" 
            type="number" 
            min="0" 
            step="100"
            value="${item ? item.price : ''}"
            placeholder="4500"
          />
        </div>
        <div>
          <label>Quantity</label>
          <input 
            class="form-control" 
            id="itemQuantity" 
            type="number" 
            min="0"
            value="${item ? item.quantity : ''}"
            placeholder="10"
          />
        </div>
      </div>
      
      <div style="margin-top: 20px;">
        <label>Category</label>
        <input 
          class="form-control" 
          id="itemCategory" 
          value="${item ? this.escapeAttr(item.category) : 'General'}"
          placeholder="Gaming Gear"
        />
      </div>
      
      <div style="margin-top: 20px;">
        <label>Details</label>
        <textarea 
          class="form-control" 
          id="itemDetails" 
          rows="3"
          placeholder="Describe the item..."
        >${item ? this.escapeAttr(item.details) : ''}</textarea>
      </div>
      
      <div class="actions-row" style="margin-top: 25px;">
        <button class="btn btn-success" id="saveItemBtn">
          <i class="fas fa-save"></i> ${isEditing ? 'Update Item' : 'Add Item'}
        </button>
        <button class="btn btn-ghost" id="cancelItemBtn">
          <i class="fas fa-times"></i> Cancel
        </button>
      </div>
    `;
    
    this.showModal(
      isEditing ? `Edit Item: ${item?.name || ''}` : 'Add New Item',
      modalHtml
    );
    
    document.getElementById('cancelItemBtn').onclick = () => this.hideModal();
    document.getElementById('saveItemBtn').onclick = () => this.saveItem(itemId, isEditing);
  }

  saveItem(itemId, isEditing) {
    try {
      const code = document.getElementById('itemCode').value.trim();
      const name = document.getElementById('itemName').value.trim();
      const emoji = document.getElementById('itemEmoji').value.trim() || '📦';
      const cost = Number(document.getElementById('itemCost').value) || 0;
      const price = Number(document.getElementById('itemPrice').value) || 0;
      const quantity = Number(document.getElementById('itemQuantity').value) || 0;
      const category = document.getElementById('itemCategory').value.trim() || 'General';
      const details = document.getElementById('itemDetails').value.trim();
      
      if (!code || !name) {
        throw new Error('Item code and name are required');
      }
      
      if (cost < 0 || price < 0 || quantity < 0) {
        throw new Error('Values cannot be negative');
      }
      
      if (price < cost) {
        throw new Error('Price cannot be less than cost');
      }
      
      const itemData = {
        code,
        name,
        emoji,
        cost,
        price,
        quantity,
        category,
        details
      };
      
      if (isEditing) {
        this.store.updateItem(itemId, itemData);
        this.showNotification('Item updated successfully', 'success');
      } else {
        this.store.addItem(itemData);
        this.showNotification('Item added successfully', 'success');
      }
      
      this.hideModal();
      this.renderCurrentPage();
      
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  deleteItem(itemId) {
    if (!confirm('Are you sure you want to delete this item? This action cannot be undone.')) {
      return;
    }
    
    try {
      this.store.deleteItem(itemId);
      this.showNotification('Item deleted successfully', 'success');
      this.renderCurrentPage();
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  openPurchaseModal(itemId) {
    const item = this.store.getItem(itemId);
    if (!item || item.quantity <= 0) {
      this.showNotification('This item is out of stock', 'warning');
      return;
    }
    
    const modalHtml = `
      <div style="margin-bottom: 20px;">
        <div style="display: flex; gap: 15px; align-items: center; margin-bottom: 15px;">
          <div style="width: 60px; height: 60px; border-radius: 12px; background: linear-gradient(135deg, var(--primary-blue), var(--purple)); display: flex; align-items: center; justify-content: center; font-size: 28px;">
            ${item.emoji || '📦'}
          </div>
          <div>
            <div style="font-weight: 700; font-size: 1.2rem;">${this.escape(item.name)}</div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">
              Code: <code>${this.escape(item.code)}</code> • Stock: ${item.quantity}
            </div>
            <div style="margin-top: 5px; font-weight: 800; font-size: 1.4rem; color: var(--success);">
              ${this.store.formatCurrency(item.price)}
            </div>
          </div>
        </div>
      </div>
      
      <div class="form-row">
        <div style="grid-column: span 2;">
          <label>Customer Name</label>
          <input 
            class="form-control" 
            id="customerName" 
            value="${this.escapeAttr(this.currentUser.username)}"
            ${this.currentUser.role === 'admin' ? '' : 'readonly'}
          />
        </div>
        <div>
          <label>Quantity</label>
          <input 
            class="form-control" 
            id="quantity" 
            type="number" 
            min="1" 
            max="${item.quantity}"
            value="1"
          />
        </div>
      </div>
      
      <div class="form-row">
        <div style="grid-column: span 2;">
          <label>Offer Code (Optional)</label>
          <input 
            class="form-control" 
            id="offerCode" 
            placeholder="Enter offer code"
          />
        </div>
        <div>
          <label>Payment Method</label>
          <select class="form-control" id="paymentMethod">
            <option>Cash</option>
            <option>Credit Card</option>
            <option>Bank Transfer</option>
            <option>Digital Wallet</option>
          </select>
        </div>
      </div>
      
      <div id="pricePreview" style="margin: 20px 0; padding: 20px; background: rgba(255, 255, 255, 0.05); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.1);">
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--gray-dark);">Unit Price:</span>
          <span id="unitPrice">${this.store.formatCurrency(item.price)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--gray-dark);">Quantity:</span>
          <span id="previewQuantity">1</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--gray-dark);">Subtotal:</span>
          <span id="subtotal">${this.store.formatCurrency(item.price)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--gray-dark);">Discount:</span>
          <span id="discount" style="color: var(--success);">- ${this.store.formatCurrency(0)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; padding-top: 15px; border-top: 1px solid rgba(255, 255, 255, 0.1); font-size: 1.2rem; font-weight: 800;">
          <span>Total Price:</span>
          <span id="totalPrice" style="color: var(--success);">${this.store.formatCurrency(item.price)}</span>
        </div>
      </div>
      
      <div class="actions-row">
        <button class="btn btn-success" id="confirmPurchase">
          <i class="fas fa-check"></i> Confirm Purchase
        </button>
        <button class="btn btn-ghost" id="cancelPurchase">
          <i class="fas fa-times"></i> Cancel
        </button>
      </div>
    `;
    
    this.showModal(`Purchase: ${item.name}`, modalHtml);
    
    // Setup real-time price calculation
    const quantityInput = document.getElementById('quantity');
    const offerCodeInput = document.getElementById('offerCode');
    
    const calculatePrice = () => {
      const quantity = parseInt(quantityInput.value) || 1;
      const offerCode = offerCodeInput.value.trim();
      const subtotal = item.price * quantity;
      
      let discount = 0;
      let discountText = `- ${this.store.formatCurrency(0)}`;
      
      if (offerCode) {
        const offer = this.store.getOffer(offerCode);
        if (offer && !offer.used && new Date(offer.expiresAt) > new Date()) {
          discount = subtotal * (offer.discount / 100);
          discountText = `- ${this.store.formatCurrency(discount)} (${offer.discount}%)`;
        } else if (offerCode) {
          discountText = '<span style="color: var(--danger);">Invalid code</span>';
        }
      }
      
      const total = Math.max(0, subtotal - discount);
      
      document.getElementById('previewQuantity').textContent = quantity;
      document.getElementById('subtotal').textContent = this.store.formatCurrency(subtotal);
      document.getElementById('discount').innerHTML = discountText;
      document.getElementById('totalPrice').textContent = this.store.formatCurrency(total);
    };
    
    quantityInput.addEventListener('input', calculatePrice);
    offerCodeInput.addEventListener('input', calculatePrice);
    
    // Initial calculation
    calculatePrice();
    
    document.getElementById('cancelPurchase').onclick = () => this.hideModal();
    document.getElementById('confirmPurchase').onclick = () => this.confirmPurchase(itemId);
  }

  confirmPurchase(itemId) {
    try {
      const customerName = document.getElementById('customerName').value.trim();
      const quantity = parseInt(document.getElementById('quantity').value) || 1;
      const offerCode = document.getElementById('offerCode').value.trim() || null;
      const paymentMethod = document.getElementById('paymentMethod').value;
      
      if (!customerName || customerName.length < 2) {
        throw new Error('Please enter a valid customer name');
      }
      
      if (quantity < 1) {
        throw new Error('Quantity must be at least 1');
      }
      
      const order = this.store.createOrder({
        customerName,
        itemId,
        quantity,
        offerCode,
        paymentMethod
      });
      
      this.hideModal();
      this.showNotification(`Purchase successful! Order ID: ${order.id}`, 'success');
      
      // Redirect based on user role
      if (this.currentUser.role === 'customer') {
        this.loadPage('myorders');
      } else {
        this.renderCurrentPage();
      }
      
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  setOrderStatus(orderId, status) {
    try {
      this.store.updateOrderStatus(orderId, status);
      this.showNotification(`Order ${orderId} updated to ${status}`, 'success');
      this.renderCurrentPage();
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  viewOrder(orderId) {
    const order = this.store.getOrders().find(o => o.id === orderId);
    if (!order) {
      this.showNotification('Order not found', 'error');
      return;
    }
    
    const modalHtml = `
      <div class="account-grid" style="gap: 15px; margin-bottom: 20px;">
        <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
          <div style="font-weight: 700; margin-bottom: 8px; color: var(--primary-blue);">Customer</div>
          <div style="font-size: 1.1rem; font-weight: 600;">${this.escape(order.customerName)}</div>
          <div style="margin-top: 10px; color: var(--gray-dark); font-size: 0.9rem;">
            Order ID: <code>${order.id}</code>
          </div>
        </div>
        
        <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
          <div style="font-weight: 700; margin-bottom: 8px; color: var(--primary-blue);">Status</div>
          <div style="margin-bottom: 10px;">
            ${order.status === 'Pending' 
              ? `<span class="badge warn"><i class="fas fa-hourglass"></i> Pending</span>`
              : order.status === 'Accepted'
              ? `<span class="badge info"><i class="fas fa-check"></i> Accepted</span>`
              : `<span class="badge ok"><i class="fas fa-truck"></i> Delivered</span>`
            }
          </div>
          <div style="color: var(--gray-dark); font-size: 0.9rem;">
            Created: ${new Date(order.createdAt).toLocaleString()}
          </div>
        </div>
      </div>
      
      <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px; margin-bottom: 20px;">
        <div style="font-weight: 700; margin-bottom: 8px; color: var(--primary-blue);">Item Details</div>
        <div style="display: flex; gap: 10px; align-items: center; margin-bottom: 10px;">
          <div style="width: 40px; height: 40px; border-radius: 8px; background: linear-gradient(135deg, var(--primary-blue), var(--purple)); display: flex; align-items: center; justify-content: center; font-size: 20px;">
            ${order.itemEmoji || '📦'}
          </div>
          <div>
            <div style="font-weight: 600;">${this.escape(order.itemName)}</div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">
              Code: <code>${this.escape(order.itemCode)}</code> • Qty: ${order.quantity}
            </div>
          </div>
        </div>
      </div>
      
      <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px; margin-bottom: 20px;">
        <div style="font-weight: 700; margin-bottom: 8px; color: var(--primary-blue);">Payment Information</div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
          <div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">Method</div>
            <div style="font-weight: 600;">${this.escape(order.paymentMethod)}</div>
          </div>
          <div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">Unit Price</div>
            <div style="font-weight: 600;">${this.store.formatCurrency(order.unitPrice)}</div>
          </div>
          <div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">Quantity</div>
            <div style="font-weight: 600;">${order.quantity}</div>
          </div>
          <div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">Subtotal</div>
            <div style="font-weight: 600;">${this.store.formatCurrency(order.subtotal)}</div>
          </div>
        </div>
      </div>
      
      ${order.discountAmount > 0 ? `
        <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px; margin-bottom: 20px;">
          <div style="font-weight: 700; margin-bottom: 8px; color: var(--success);">Discount Applied</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div>
              <div style="color: var(--gray-dark); font-size: 0.9rem;">Offer Code</div>
              <div style="font-weight: 600;"><code>${this.escape(order.offerCode)}</code></div>
            </div>
            <div>
              <div style="color: var(--gray-dark); font-size: 0.9rem;">Discount Amount</div>
              <div style="font-weight: 600; color: var(--success);">
                ${this.store.formatCurrency(order.discountAmount)}
              </div>
            </div>
          </div>
        </div>
      ` : ''}
      
      <div style="padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
        <div style="font-weight: 700; margin-bottom: 8px; color: var(--primary-blue);">Final Amount</div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="color: var(--gray-dark); font-size: 0.9rem;">Total Price</div>
            <div style="font-size: 1.8rem; font-weight: 800; color: var(--success);">
              ${this.store.formatCurrency(order.totalPrice)}
            </div>
          </div>
        </div>
      </div>

      <button class="btn btn-success"
          data-action="downloadSlip"
            data-order='${JSON.stringify(order)}'>
        <i class="fas fa-download"></i> Download PDF
      </button>

    `;
    
    this.showModal(`Order Details: ${order.id}`, modalHtml);
  }

  viewCustomerOrders(customerName) {
    const orders = this.store.getCustomerOrders(customerName);
    
    const modalHtml = `
      <div style="margin-bottom: 15px; padding: 15px; background: rgba(255, 255, 255, 0.05); border-radius: 8px;">
        <div style="font-weight: 700; margin-bottom: 5px;">${this.escape(customerName)}</div>
        <div style="color: var(--gray-dark); font-size: 0.9rem;">
          Total Orders: ${orders.length} • 
          Total Spent: ${this.store.formatCurrency(orders.reduce((sum, o) => sum + o.totalPrice, 0))}
        </div>
      </div>
      
      ${orders.length > 0 ? `
        <div style="max-height: 400px; overflow-y: auto;">
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="border-bottom: 1px solid rgba(255, 255, 255, 0.1);">
                <th style="padding: 10px; text-align: left; font-size: 0.85rem; color: var(--gray-dark);">Order ID</th>
                <th style="padding: 10px; text-align: left; font-size: 0.85rem; color: var(--gray-dark);">Item</th>
                <th style="padding: 10px; text-align: left; font-size: 0.85rem; color: var(--gray-dark);">Total</th>
                <th style="padding: 10px; text-align: left; font-size: 0.85rem; color: var(--gray-dark);">Status</th>
              </tr>
            </thead>
            <tbody>
              ${orders.map(order => `
                <tr style="border-bottom: 1px solid rgba(255, 255, 255, 0.05);">
                  <td style="padding: 10px; font-size: 0.85rem;">
                    <code>${order.id}</code>
                  </td>
                  <td style="padding: 10px;">
                    <div style="font-weight: 600; font-size: 0.9rem;">${this.escape(order.itemName)}</div>
                    <div style="color: var(--gray-dark); font-size: 0.8rem;">
                      ${order.quantity} × ${this.store.formatCurrency(order.unitPrice)}
                    </div>
                  </td>
                  <td style="padding: 10px; font-weight: 600; color: var(--primary-blue);">
                    ${this.store.formatCurrency(order.totalPrice)}
                  </td>
                  <td style="padding: 10px;">
                    ${order.status === 'Pending' 
                      ? `<span class="badge warn" style="font-size: 0.7rem;">Pending</span>`
                      : order.status === 'Accepted'
                      ? `<span class="badge info" style="font-size: 0.7rem;">Accepted</span>`
                      : `<span class="badge ok" style="font-size: 0.7rem;">Delivered</span>`
                    }
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `
        <div style="text-align: center; padding: 40px 20px; color: var(--gray);">
          <i class="fas fa-receipt" style="font-size: 2rem; opacity: 0.3; margin-bottom: 10px;"></i>
          <div>No orders found for this customer</div>
        </div>
      `}
    `;
    
    this.showModal(`${customerName}'s Orders`, modalHtml);
  }

    setAdvance(adminName) {
    console.log('Setting advance for:', adminName);
    
    // Find the input field
    const inputId = `adv_${adminName}`;
    console.log('Looking for input with ID:', inputId);
    
    const input = document.getElementById(inputId);
    if (!input) {
      console.error('Input not found with ID:', inputId);
      this.showNotification('Could not find input field. Please refresh the page.', 'error');
      return;
    }
    
    const amountText = input.value;
    console.log('Input value:', amountText);
    
    // Parse the amount
    let amount = 0;
    try {
      amount = parseFloat(amountText);
      if (isNaN(amount)) {
        amount = 0;
      }
    } catch (e) {
      console.error('Parse error:', e);
      amount = 0;
    }
    
    console.log('Parsed amount:', amount);
    
    if (amount < 0) {
      this.showNotification('Advance amount cannot be negative', 'warning');
      return;
    }
    
    // Confirm if setting to 0
    if (amount === 0) {
      if (!confirm('Set advance amount to 0?')) {
        return;
      }
    }
    
    try {
      // Call the store method
      this.store.setAdminAdvance(adminName, amount);
      
      // Keep input value so it stays editable
      // input.value = '';
      
      // Show success message
      this.showNotification(
        `Advance of ${this.store.formatCurrency(amount)} set for ${adminName}`,
        'success'
      );
      
      // Refresh the page to show updated values
      setTimeout(() => {
        this.renderCurrentPage();
      }, 300);
      
    } catch (error) {
      console.error('Store error:', error);
      this.showNotification(error.message, 'error');
    }
  }

  generateOffer() {
    try {
      const adminName = document.getElementById('offerAdminName').value.trim();
      const discount = parseInt(document.getElementById('offerDiscount').value) || 10;
      const expiryDate = document.getElementById('offerExpiry').value;
      
      const offer = this.store.generateOfferCode({
        adminName,
        discount,
        expiresAt: expiryDate
      });
      
      this.showNotification(`Offer code generated: ${offer.code} (${discount}% off)`, 'success');
      this.renderCurrentPage();
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  openUserModal(username = '', type = 'Customer') {
    const isEditing = !!username;
    
    const modalHtml = `
      <div class="form-row">
        <div style="grid-column: span 2;">
          <label>Username</label>
          <input 
            class="form-control" 
            id="userUsername" 
            value="${this.escapeAttr(username)}"
            ${isEditing ? 'readonly' : ''}
            placeholder="john_doe"
          />
        </div>
        <div>
          <label>Account Type</label>
          <select class="form-control" id="userType">
            <option value="Customer" ${type === 'Customer' ? 'selected' : ''}>Customer</option>
            <option value="Admin" ${type === 'Admin' ? 'selected' : ''}>Admin</option>
          </select>
        </div>
      </div>
      
      <div style="margin-top: 20px;">
        <label>Password</label>
        <input 
          class="form-control" 
          id="userPassword" 
          type="password"
          placeholder="${isEditing ? 'Enter new password (leave blank to keep current)' : 'Choose a password'}"
        />
      </div>
      
      <div style="margin-top: 20px; padding: 12px; background: rgba(255, 255, 255, 0.05); border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1);">
        <i class="fas fa-info-circle" style="color: var(--info);"></i>
        <span style="margin-left: 8px; color: var(--gray); font-size: 0.9rem;">
          ${isEditing 
            ? 'Leave password blank to keep the current password'
            : 'Password must be at least 6 characters long'
          }
        </span>
      </div>
      
      <div class="actions-row" style="margin-top: 25px;">
        <button class="btn btn-success" id="saveUserBtn">
          <i class="fas fa-save"></i> ${isEditing ? 'Update User' : 'Create User'}
        </button>
        <button class="btn btn-ghost" id="cancelUserBtn">
          <i class="fas fa-times"></i> Cancel
        </button>
      </div>
    `;
    
    this.showModal(
      isEditing ? `Edit User: ${username}` : 'Create New User',
      modalHtml
    );
    
    document.getElementById('cancelUserBtn').onclick = () => this.hideModal();
    document.getElementById('saveUserBtn').onclick = () => this.saveUser(username, type, isEditing);
  }

  saveUser(username, type, isEditing) {
    try {
      const newUsername = document.getElementById('userUsername').value.trim();
      const newType = document.getElementById('userType').value;
      const password = document.getElementById('userPassword').value.trim();
      
      if (!newUsername) {
        throw new Error('Username is required');
      }
      
      if (!isEditing && !password) {
        throw new Error('Password is required for new users');
      }
      
      if (password && password.length < 6) {
        throw new Error('Password must be at least 6 characters long');
      }
      
      // If editing and password is empty, keep current password
      const finalPassword = password || (isEditing ? null : '');
      
      this.store.upsertUser({
        username: newUsername,
        password: finalPassword,
        type: newType
      });
      
      this.hideModal();
      this.showNotification(
        isEditing ? 'User updated successfully' : 'User created successfully',
        'success'
      );
      this.renderCurrentPage();
      
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  deleteUser(username) {
    if (!confirm(`Are you sure you want to delete user "${username}"? This action cannot be undone.`)) {
      return;
    }
    
    try {
      this.store.deleteUser(username);
      this.showNotification(`User "${username}" deleted successfully`, 'success');
      this.renderCurrentPage();
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  exportData() {
    try {
      this.store.exportData();
      this.showNotification('Data exported successfully', 'success');
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  importData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          this.store.importData(event.target.result);
          this.showNotification('Data imported successfully', 'success');
          this.renderCurrentPage();
        } catch (error) {
          this.showNotification(error.message, 'error');
        }
      };
      reader.readAsText(file);
    };
    
    input.click();
  }

  clearAllData() {
    try {
      const success = this.store.clearAllData();
      if (success) {
        this.showNotification('All data cleared successfully', 'success');
        this.logout();
      }
    } catch (error) {
      this.showNotification(error.message, 'error');
    }
  }

  // ================= UTILITY METHODS =================

  showModal(title, content) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = content;
    document.getElementById('modalOverlay').classList.remove('hidden');
    
    // Focus first input if any
    setTimeout(() => {
      const firstInput = document.querySelector('#modalBody input, #modalBody select, #modalBody textarea');
      if (firstInput) firstInput.focus();
    }, 100);
  }

  hideModal() {
    document.getElementById('modalOverlay').classList.add('hidden');
    document.getElementById('modalBody').innerHTML = '';
  }

  showNotification(message, type = 'info') {
    const container = document.getElementById('notificationContainer');
    const id = Date.now() + Math.random();
    
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.id = `notification-${id}`;
    
    const icons = {
      success: 'check-circle',
      error: 'exclamation-circle',
      warning: 'exclamation-triangle',
      info: 'info-circle'
    };
    
    notification.innerHTML = `
      <i class="fas fa-${icons[type] || 'info-circle'}"></i>
      <div class="notification-content">
        <div class="notification-title">WEEZ.GG</div>
        <div class="notification-message">${this.escape(message)}</div>
      </div>
      <button class="notification-close">
        <i class="fas fa-times"></i>
      </button>
    `;
    
    container.appendChild(notification);
    
    // Auto-remove after 30 seconds
    const autoRemove = setTimeout(() => {
      notification.classList.add('slide-out');
      setTimeout(() => notification.remove(), 400);
      this.notifications.delete(id);
    }, 30000); // 30 seconds
    
    // Store notification reference
    this.notifications.add(id);
    
    // Close button handler
    notification.querySelector('.notification-close').addEventListener('click', () => {
      clearTimeout(autoRemove);
      notification.classList.add('slide-out');
      setTimeout(() => notification.remove(), 400);
      this.notifications.delete(id);
    });
  }

  // Security: HTML escaping
  escape(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  escapeAttr(str) {
    return this.escape(str).replace(/\n/g, ' ');
  }
}

// Initialize the application
window.addEventListener('DOMContentLoaded', async () => {
  // Wait for DB/local cache to be ready before the UI starts
  try {
    if (window.dataStore && window.dataStore.ready) {
      await window.dataStore.ready;
    }
  } catch (e) {
    console.warn("DataStore init error (fallback to local):", e);
  }

  window.app = new BusinessManager();

  if (window.dataStore && window.dataStore.remoteEnabled) {
    console.log("✅ Connected to Supabase (remote sync enabled)");
  } else {
    console.log("ℹ️ Supabase not configured - using localStorage only");
  }
});


// ===== PDF DOWNLOAD FEATURE =====
function downloadOrderSlip(orderId, orderData) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Card background
    doc.setDrawColor(220);
    doc.roundedRect(10, 10, 190, 270, 6, 6);

    // HEADER BAR
    doc.setFillColor(20, 30, 60);
    doc.rect(10, 10, 190, 25, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("WEEZ.GG", 20, 25);
    doc.setFont("helvetica", "normal");

    doc.setFontSize(11);
    doc.text("Order Invoice", 140, 25);

    let y = 50;
    doc.setTextColor(0,0,0);

    // CUSTOMER SECTION
    doc.setFontSize(14);
    doc.text("Customer Details", 20, y);
    y += 8;
    doc.setFontSize(12);
    doc.text(`Customer: ${orderData.customerName}`, 20, y);
    y += 6;
    doc.text(`Order ID: ${orderData.id}`, 20, y);
    y += 6;
    doc.text(`Status: ${orderData.status}`, 20, y);
    y += 15;

    // ITEM BOX
    doc.setDrawColor(230);
    doc.roundedRect(20, y - 5, 170, 40, 4, 4);

    doc.setFontSize(13);
    doc.text("Item Details", 25, y + 3);

    doc.setFontSize(11);
    doc.text(`Item: ${orderData.itemName}`, 25, y + 12);
    doc.text(`Code: ${orderData.itemCode}`, 25, y + 20);
    doc.text(`Quantity: ${orderData.quantity}`, 25, y + 28);

    y += 50;

    // PAYMENT TABLE
    doc.setFontSize(13);
    doc.text("Payment Information", 20, y);
    y += 10;

    doc.setFontSize(11);
    doc.text(`Payment Method: ${orderData.paymentMethod}`, 20, y);
    y += 7;
    doc.text(`Unit Price: LKR ${orderData.unitPrice}`, 20, y);
    y += 7;
    doc.text(`Subtotal: LKR ${orderData.subtotal}`, 20, y);
    y += 10;

    if (orderData.discountAmount > 0) {
        doc.setTextColor(0,150,0);
        doc.text(`Discount Applied: - LKR ${orderData.discountAmount}`, 20, y);
        y += 10;
        doc.setTextColor(0,0,0);
    }

    // TOTAL BOX (luxury highlight)
    doc.setFillColor(63, 0, 255);
    doc.roundedRect(20, y, 170, 18, 4, 4, "F");

    doc.setTextColor(255,255,255);
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text(`Final Amount: LKR ${orderData.totalPrice}`, 65, y + 12);
    doc.setFont("helvetica", "normal");

    // FOOTER
    doc.setTextColor(120);
    doc.setFontSize(10);
    doc.text("Thank you for shopping with WEEZ.GG", 75, 205);

    doc.save(`order_${orderData.id}.pdf`);
}

// Button listener
document.addEventListener("click", function(e){
    const btn = e.target.closest('[data-action="downloadSlip"]');
    if(!btn) return;
    const order = JSON.parse(btn.dataset.order);
    downloadOrderSlip(order.id, order);
});




function toggleSidebar(){
  document.querySelector(".sidebar").classList.toggle("active");
}

