class DataStore {
  constructor() {
    this.STORAGE_KEY = "weezgg_business_data_v3";
    this.TIER_THRESHOLDS = {
      diamond: 100000,
      platinum: 50000,
      gold: 20000,
      silver: 0,
    };

    // Default admin accounts (cannot be deleted)
    this.DEFAULT_ADMINS = [
      { 
        username: "Januk", 
        password: "januk@9865", 
        advance: 0, 
        profitShare: 0,
        isDefault: true 
      },
      { 
        username: "Tobi", 
        password: "tobi@2457", 
        advance: 0, 
        profitShare: 0,
        isDefault: true 
      },
      { 
        username: "Kitty", 
        password: "kitty@0721", 
        advance: 0, 
        profitShare: 0,
        isDefault: true 
      },
    ];

    // ===== Remote DB (Supabase) - optional =====
    this.remoteEnabled = false;
    this.supabase = null;
    this.remoteTable = "app_state";
    this.remoteId = 1;
    this.remoteLastUpdatedAt = null;
    this.remotePollTimer = null;
    this.remoteSaveTimer = null;

    // Load local data immediately so UI can work offline
    this.loadData();

    // Promise the UI will await before starting (remote pull happens here)
    this.ready = this.initRemoteSync();
  }

  loadData() {
    const saved = localStorage.getItem(this.STORAGE_KEY);
    if (saved) {
      try {
        this.data = JSON.parse(saved);
        
        // Migration from older versions
        if (!this.data.version || this.data.version < 3) {
          this.migrateData();
        }
      } catch (e) {
        console.error("Error loading saved data:", e);
        this.initFreshData();
      }
    } else {
      this.initFreshData();
    }
    
    this.saveData();
  }

  migrateData() {
    // Ensure all required properties exist
    this.data.version = 3;
    this.data.admins ||= [...this.DEFAULT_ADMINS];
    this.data.users ||= [];
    this.data.items ||= [];
    this.data.orders ||= [];
    this.data.offerCodes ||= [];
    this.data.logs ||= [];
    
    // Mark default admins
    this.DEFAULT_ADMINS.forEach(defaultAdmin => {
      const existingAdmin = this.data.admins.find(a => a.username === defaultAdmin.username);
      if (existingAdmin) {
        existingAdmin.isDefault = true;
      } else {
        this.data.admins.push({ ...defaultAdmin, isDefault: true });
      }
    });
  }

  initFreshData() {
    this.data = {
      version: 3,
      admins: [...this.DEFAULT_ADMINS],
      users: [],
      items: [],
      orders: [],
      offerCodes: [],
      logs: [],
    };
  }

  saveData() {
    // Always keep a local offline copy
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.data));

    // Dispatch custom event for cross-tab synchronization
    window.dispatchEvent(new CustomEvent('storageUpdated', {
      detail: { key: this.STORAGE_KEY }
    }));

    // Also sync to Supabase (if configured)
    this.queueRemoteSave();
  }

  // ===== Supabase Remote Sync =====
  async initRemoteSync() {
    // Enable remote only if user pasted credentials in index.html
    const url = (window.SUPABASE_URL || "").trim();
    const key = (window.SUPABASE_ANON_KEY || "").trim();

    if (!url || !key || !window.supabase) {
      this.remoteEnabled = false;
      return false;
    }

    try {
      this.supabase = window.supabase.createClient(url, key);
      this.remoteEnabled = true;

      // 1) Pull remote state if newer (or if exists)
      await this.pullRemoteState();

      // 2) Start polling (simple "real-time" for free)
      this.startRemotePolling();

      return true;
    } catch (e) {
      console.error("Supabase init failed, using localStorage only:", e);
      this.remoteEnabled = false;
      return false;
    }
  }

  startRemotePolling() {
    if (!this.remoteEnabled) return;
    if (this.remotePollTimer) clearInterval(this.remotePollTimer);

    // Poll every 4 seconds for changes made by other devices
    this.remotePollTimer = setInterval(() => {
      this.pullRemoteState().catch(() => {});
    }, 4000);
  }

  async pullRemoteState() {
    if (!this.remoteEnabled || !this.supabase) return;

    const { data, error } = await this.supabase
      .from(this.remoteTable)
      .select('id, state, updated_at')
      .eq('id', this.remoteId)
      .maybeSingle();

    // If table doesn't exist / policy blocks it, just stay local
    if (error) {
      console.warn("Supabase pull error:", error.message);
      return;
    }

    if (!data) {
      // First run: push local state to remote so others can see it
      await this.pushRemoteState(true);
      return;
    }

    // Only apply remote if it's newer than what we already have
    const remoteUpdated = data.updated_at ? new Date(data.updated_at).getTime() : 0;
    const lastSeen = this.remoteLastUpdatedAt ? new Date(this.remoteLastUpdatedAt).getTime() : 0;

    if (!this.remoteLastUpdatedAt || remoteUpdated > lastSeen) {
      this.data = data.state;
      this.remoteLastUpdatedAt = data.updated_at;

      // Update local cache + trigger UI refresh
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.data));
      window.dispatchEvent(new CustomEvent('storageUpdated', { detail: { key: this.STORAGE_KEY } }));
    }
  }

  queueRemoteSave() {
    if (!this.remoteEnabled) return;

    // Debounce: if many writes happen quickly, only save once
    if (this.remoteSaveTimer) clearTimeout(this.remoteSaveTimer);
    this.remoteSaveTimer = setTimeout(() => {
      this.pushRemoteState(false).catch((e) => console.warn("Supabase push error:", e?.message || e));
    }, 500);
  }

  async pushRemoteState(force = false) {
    if (!this.remoteEnabled || !this.supabase) return;

    // If we just pulled something newer, avoid overwriting unless forced
    if (!force && this.remoteLastUpdatedAt) {
      // (We rely on polling; this simple app uses last-write-wins)
    }

    const payload = {
      id: this.remoteId,
      state: this.data,
      updated_at: new Date().toISOString(),
    };

    const { error } = await this.supabase
      .from(this.remoteTable)
      .upsert(payload, { onConflict: 'id' });

    if (error) throw error;
    this.remoteLastUpdatedAt = payload.updated_at;
  }

  // ===== Authentication Methods =====
  loginUser(username, password) {
    // Check admins first
    const admin = this.data.admins.find(
      a => a.username.toLowerCase() === username.toLowerCase() && a.password === password
    );
    if (admin) {
      this.logAction("LOGIN", { username: admin.username, role: "admin" });
      return { 
        username: admin.username, 
        role: "admin",
        displayName: admin.username
      };
    }

    // Check customers
    const user = this.data.users.find(
      u => u.username.toLowerCase() === username.toLowerCase() && u.password === password
    );
    if (user) {
      this.logAction("LOGIN", { username: user.username, role: "customer" });
      return { 
        username: user.username, 
        role: "customer",
        displayName: user.username
      };
    }

    throw new Error("Invalid username or password");
  }

  registerCustomer(username, password) {
    if (!username || !password) {
      throw new Error("Username and password are required");
    }

    if (username.length < 3) {
      throw new Error("Username must be at least 3 characters");
    }

    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters");
    }

    // Check if username exists (case-insensitive)
    const usernameLower = username.toLowerCase();
    const userExists = this.data.users.some(u => u.username.toLowerCase() === usernameLower) ||
                      this.data.admins.some(a => a.username.toLowerCase() === usernameLower);

    if (userExists) {
      throw new Error("Username already exists");
    }

    const newUser = {
      username,
      password,
      createdAt: new Date().toISOString(),
      totalSpent: 0,
      purchases: 0,
      tier: "silver",
      lastLogin: new Date().toISOString()
    };

    this.data.users.push(newUser);
    this.logAction("REGISTER_CUSTOMER", { username });
    this.saveData();
    
    return { 
      username, 
      role: "customer",
      displayName: username
    };
  }

  // ===== User Management =====
  listAllUsers() {
    const admins = this.data.admins.map(a => ({
      username: a.username,
      type: "Admin",
      createdAt: a.createdAt || "System",
      isDefault: a.isDefault || false
    }));

    const customers = this.data.users.map(u => ({
      username: u.username,
      type: "Customer",
      createdAt: u.createdAt,
      isDefault: false
    }));

    return [...admins, ...customers].sort((a, b) => 
      new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );
  }

  upsertUser({ username, password, type }) {
    if (!username || !password) {
      throw new Error("Username and password are required");
    }

    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters");
    }

    const usernameLower = username.toLowerCase();

    if (type === "Admin") {
      // Check if username already exists (excluding self)
      const existingUser = this.data.users.find(u => u.username.toLowerCase() === usernameLower);
      if (existingUser) {
        throw new Error("A customer with this username already exists");
      }

      let admin = this.data.admins.find(a => a.username.toLowerCase() === usernameLower);
      
      if (admin) {
        // Update existing admin password
        if (admin.isDefault) {
          throw new Error("Default admin passwords cannot be changed");
        }
        admin.password = password;
        admin.updatedAt = new Date().toISOString();
        this.logAction("UPDATE_ADMIN", { username });
      } else {
        // Create new admin
        admin = {
          username,
          password,
          advance: 0,
          profitShare: 0,
          createdAt: new Date().toISOString(),
          isDefault: false
        };
        this.data.admins.push(admin);
        this.logAction("CREATE_ADMIN", { username });
      }
    } else {
      // Customer type
      let user = this.data.users.find(u => u.username.toLowerCase() === usernameLower);
      
      if (user) {
        // Update existing customer
        user.password = password;
        user.updatedAt = new Date().toISOString();
        this.logAction("UPDATE_CUSTOMER", { username });
      } else {
        // Check if admin with this username exists
        const adminExists = this.data.admins.some(a => a.username.toLowerCase() === usernameLower);
        if (adminExists) {
          throw new Error("An admin with this username already exists");
        }

        // Create new customer
        user = {
          username,
          password,
          createdAt: new Date().toISOString(),
          totalSpent: 0,
          purchases: 0,
          tier: "silver",
          lastLogin: null
        };
        this.data.users.push(user);
        this.logAction("CREATE_CUSTOMER", { username });
      }
    }

    this.saveData();
    return true;
  }

  deleteUser(username) {
    // Check if it's a default admin
    const defaultAdmin = this.data.admins.find(a => a.username === username && a.isDefault);
    if (defaultAdmin) {
      throw new Error("Default admin accounts cannot be deleted");
    }

    // Try to find in admins first
    const adminIndex = this.data.admins.findIndex(a => a.username === username);
    if (adminIndex !== -1) {
      const admin = this.data.admins[adminIndex];
      this.data.admins.splice(adminIndex, 1);
      this.logAction("DELETE_ADMIN", { username: admin.username });
      this.saveData();
      return true;
    }

    // Try to find in customers
    const userIndex = this.data.users.findIndex(u => u.username === username);
    if (userIndex !== -1) {
      const user = this.data.users[userIndex];
      this.data.users.splice(userIndex, 1);
      this.logAction("DELETE_CUSTOMER", { username: user.username });
      this.saveData();
      return true;
    }

    throw new Error("User not found");
  }

  // ===== Inventory Management =====
  addItem({ code, name, cost, price, quantity, details, emoji, category }) {
    if (!code || !name) {
      throw new Error("Item Code and Item Name are required");
    }

    // Check if item code already exists
    const codeExists = this.data.items.some(item => item.code === code);
    if (codeExists) {
      throw new Error("Item code already exists");
    }

    const item = {
      id: `ITM-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`,
      code: code.trim(),
      name: name.trim(),
      cost: Math.max(0, Number(cost) || 0),
      price: Math.max(0, Number(price) || 0),
      quantity: Math.max(0, Number(quantity) || 0),
      details: details || "",
      emoji: emoji || "📦",
      category: category || "General",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.items.push(item);
    this.logAction("ADD_ITEM", { code: item.code, name: item.name });
    this.saveData();
    return item;
  }

  updateItem(id, updates) {
    const itemIndex = this.data.items.findIndex(item => item.id === id);
    if (itemIndex === -1) {
      throw new Error("Item not found");
    }

    const item = this.data.items[itemIndex];
    
    // Don't allow updating code if it would create a duplicate
    if (updates.code && updates.code !== item.code) {
      const codeExists = this.data.items.some(
        (it, idx) => idx !== itemIndex && it.code === updates.code
      );
      if (codeExists) {
        throw new Error("Item code already exists");
      }
    }

    const updatedItem = {
      ...item,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    // Ensure numeric fields are valid
    if (updates.cost !== undefined) updatedItem.cost = Math.max(0, Number(updates.cost) || 0);
    if (updates.price !== undefined) updatedItem.price = Math.max(0, Number(updates.price) || 0);
    if (updates.quantity !== undefined) updatedItem.quantity = Math.max(0, Number(updates.quantity) || 0);

    this.data.items[itemIndex] = updatedItem;
    this.logAction("UPDATE_ITEM", { id, code: updatedItem.code });
    this.saveData();
    return updatedItem;
  }

  deleteItem(id) {
    const itemIndex = this.data.items.findIndex(item => item.id === id);
    if (itemIndex === -1) {
      throw new Error("Item not found");
    }

    const item = this.data.items[itemIndex];
    this.data.items.splice(itemIndex, 1);
    this.logAction("DELETE_ITEM", { code: item.code, name: item.name });
    this.saveData();
    return true;
  }

  getItems() {
    return [...this.data.items].sort((a, b) => 
      new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
    );
  }

  getItem(id) {
    return this.data.items.find(item => item.id === id);
  }

  // ===== Offer Codes =====
  generateOfferCode({ adminName, discount, expiresAt }) {
    if (!adminName) {
      throw new Error("Admin name is required");
    }

    const discountValue = Number(discount);
    if (isNaN(discountValue) || discountValue < 1 || discountValue > 75) {
      throw new Error("Discount must be between 1% and 75%");
    }

    const expiryDate = new Date(expiresAt);
    if (isNaN(expiryDate.getTime()) || expiryDate <= new Date()) {
      throw new Error("Valid future expiry date is required");
    }

    // Generate unique code
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substr(2, 4).toUpperCase();
    const code = `WEEZ-${adminName.slice(0, 3).toUpperCase()}${timestamp.slice(-4)}${random}`;

    const offer = {
      code,
      adminName,
      discount: discountValue,
      createdAt: new Date().toISOString(),
      expiresAt: expiryDate.toISOString(),
      used: false,
      usedBy: null,
      usedAt: null,
      maxUses: 1,
      currentUses: 0
    };

    this.data.offerCodes.push(offer);
    this.logAction("GENERATE_OFFER", { code, discount: discountValue, adminName });
    this.saveData();
    return offer;
  }

  getOffer(code) {
    return this.data.offerCodes.find(o => o.code === code);
  }

  getOfferCodes() {
    return [...this.data.offerCodes].sort((a, b) => 
      new Date(b.createdAt) - new Date(a.createdAt)
    );
  }

  // ===== Order Management =====
  createOrder({
    customerName,
    itemId,
    quantity,
    offerCode,
    paymentMethod
  }) {
    // Validate input
    if (!customerName || customerName.trim().length < 2) {
      throw new Error("Valid customer name is required");
    }

    quantity = Math.max(1, Math.floor(Number(quantity) || 1));
    if (!Number.isInteger(quantity)) {
      throw new Error("Quantity must be a whole number");
    }

    // Find item
    const item = this.getItem(itemId);
    if (!item) {
      throw new Error("Item not found");
    }

    if (item.quantity < quantity) {
      throw new Error(`Insufficient stock. Only ${item.quantity} items available`);
    }

    // Calculate base price
    const subtotal = item.price * quantity;
    let discountAmount = 0;
    let appliedOffer = null;

    // Apply offer code if provided
    if (offerCode) {
      const offer = this.getOffer(offerCode);
      if (offer) {
        if (offer.used || offer.currentUses >= offer.maxUses) {
          throw new Error("This offer code has already been used");
        }
        
        if (new Date(offer.expiresAt) <= new Date()) {
          throw new Error("This offer code has expired");
        }

        discountAmount = subtotal * (offer.discount / 100);
        appliedOffer = offer;
      }
    }

    const totalPrice = Math.max(0, subtotal - discountAmount);
    const totalCost = item.cost * quantity;
    const profit = totalPrice - totalCost;

    // Update item stock
    item.quantity -= quantity;
    item.updatedAt = new Date().toISOString();

    // Generate order ID
    const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;

    const order = {
      id: orderId,
      status: "Pending",
      customerName: customerName.trim(),
      itemId,
      itemCode: item.code,
      itemName: item.name,
      itemEmoji: item.emoji,
      quantity,
      unitPrice: item.price,
      unitCost: item.cost,
      subtotal,
      discountAmount,
      totalPrice,
      totalCost,
      profit,
      paymentMethod: paymentMethod || "Cash",
      offerCode: appliedOffer ? appliedOffer.code : null,
      createdAt: new Date().toISOString(),
      acceptedAt: null,
      deliveredAt: null
    };

    this.data.orders.push(order);

    // Mark offer as used
    if (appliedOffer) {
      appliedOffer.used = true;
      appliedOffer.currentUses += 1;
      appliedOffer.usedBy = customerName;
      appliedOffer.usedAt = new Date().toISOString();
    }

    // Update customer stats if customer exists
    this.updateCustomerStats(customerName.trim(), totalPrice);

    // Distribute profit among admins
    this.addProfitToAdmins(profit);

    this.logAction("CREATE_ORDER", {
      orderId,
      customerName,
      itemCode: item.code,
      totalPrice
    });

    this.saveData();
    return order;
  }

  updateOrderStatus(orderId, status) {
    const order = this.data.orders.find(o => o.id === orderId);
    if (!order) {
      throw new Error("Order not found");
    }

    const validStatuses = ["Pending", "Accepted", "Delivered"];
    if (!validStatuses.includes(status)) {
      throw new Error("Invalid order status");
    }

    // Check if transition is valid
    const statusOrder = ["Pending", "Accepted", "Delivered"];
    const currentIndex = statusOrder.indexOf(order.status);
    const newIndex = statusOrder.indexOf(status);
    
    if (newIndex < currentIndex) {
      throw new Error(`Cannot change status from ${order.status} to ${status}`);
    }

    order.status = status;
    order.updatedAt = new Date().toISOString();

    if (status === "Accepted") {
      order.acceptedAt = new Date().toISOString();
    } else if (status === "Delivered") {
      order.deliveredAt = new Date().toISOString();
    }

    this.logAction("UPDATE_ORDER_STATUS", { orderId, from: order.status, to: status });
    this.saveData();
    return order;
  }

  getOrders() {
    return [...this.data.orders].sort((a, b) => 
      new Date(b.createdAt) - new Date(a.createdAt)
    );
  }

  getCustomerOrders(customerName) {
    return this.data.orders
      .filter(o => o.customerName.toLowerCase() === customerName.toLowerCase())
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  // ===== CRM =====
  updateCustomerStats(username, amount) {
    const user = this.data.users.find(u => u.username.toLowerCase() === username.toLowerCase());
    if (!user) return;

    user.totalSpent += Number(amount) || 0;
    user.purchases += 1;
    user.lastPurchase = new Date().toISOString();

    // Update tier based on total spent
    if (user.totalSpent >= this.TIER_THRESHOLDS.diamond) {
      user.tier = "diamond";
    } else if (user.totalSpent >= this.TIER_THRESHOLDS.platinum) {
      user.tier = "platinum";
    } else if (user.totalSpent >= this.TIER_THRESHOLDS.gold) {
      user.tier = "gold";
    } else {
      user.tier = "silver";
    }
  }

  getCustomers() {
    return this.data.users.map(user => ({
      username: user.username,
      totalSpent: user.totalSpent,
      totalSpentFormatted: this.formatCurrency(user.totalSpent),
      tier: user.tier,
      purchases: user.purchases,
      lastPurchase: user.lastPurchase,
      createdAt: user.createdAt
    })).sort((a, b) => b.totalSpent - a.totalSpent);
  }

  // ===== Admin Salaries =====
  addProfitToAdmins(profit) {
    const adminCount = this.data.admins.length;
    if (adminCount === 0) return;

    const sharePerAdmin = profit / adminCount;
    
    this.data.admins.forEach(admin => {
      admin.profitShare = (admin.profitShare || 0) + sharePerAdmin;
    });
  }

  setAdminAdvance(username, advanceAmount) {
    const admin = this.data.admins.find(a => a.username === username);
    if (!admin) {
      throw new Error("Admin not found");
    }

    // Check if it's a default admin (these should not receive advances)
    

    const amount = Math.max(0, Number(advanceAmount) || 0);
    
    // No longer check if advance exceeds profit share - allow setting any amount
    // but we'll track it separately for display purposes
    admin.advance = amount;
    admin.updatedAt = new Date().toISOString();
    
    this.logAction("SET_ADVANCE", { username, amount });
    this.saveData();
    return true;
  }

  getAdminSalaries() {
    const nextPayday = this.getNextPayday();
    
    return this.data.admins.map(admin => {
      const profitShare = admin.profitShare || 0;
      const advance = admin.advance || 0;
      // Allow negative final salary if advance exceeds profit share
      const finalSalary = profitShare - advance;

      return {
        username: admin.username,
        isDefault: admin.isDefault || false,
        profitShareRaw: profitShare,
        advanceRaw: advance,
        finalSalaryRaw: finalSalary,
        profitShare: this.formatCurrency(profitShare),
        advance: this.formatCurrency(advance),
        finalSalary: this.formatCurrency(finalSalary),
        nextPayday: nextPayday.toLocaleDateString()
      };
    });
  }

  getNextPayday() {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return nextMonth;
  }

  // ===== Dashboard Data =====
  getFinancialSummary() {
    const orders = this.data.orders.filter(o => o.status === "Delivered");
    
    const totalCost = orders.reduce((sum, order) => sum + (order.totalCost || 0), 0);
    const totalEarnings = orders.reduce((sum, order) => sum + (order.totalPrice || 0), 0);
    const netProfit = totalEarnings - totalCost;
    const totalOrders = this.data.orders.length;
    const pendingOrders = this.data.orders.filter(o => o.status === "Pending").length;
    const deliveredOrders = orders.length;

    return {
      totalCost,
      totalEarnings,
      netProfit,
      totalOrders,
      pendingOrders,
      deliveredOrders,
      totalCostFormatted: this.formatCurrency(totalCost),
      totalEarningsFormatted: this.formatCurrency(totalEarnings),
      netProfitFormatted: this.formatCurrency(netProfit)
    };
  }

  getDashboardItemStatus() {
    return this.data.items.map(item => ({
      id: item.id,
      name: item.name,
      code: item.code,
      quantity: item.quantity,
      status: item.quantity > 0 ? "In stock" : "Out of stock",
      price: item.price,
      priceFormatted: this.formatCurrency(item.price),
      category: item.category
    })).sort((a, b) => a.quantity - b.quantity);
  }

  // ===== Utility Methods =====
  formatCurrency(amount) {
    const num = Number(amount) || 0;
    return `LKR ${num.toLocaleString('en-LK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  logAction(action, details) {
    const logEntry = {
      action,
      details,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent
    };
    
    this.data.logs.unshift(logEntry); // Add to beginning
    
    // Keep only last 1000 logs
    if (this.data.logs.length > 1000) {
      this.data.logs = this.data.logs.slice(0, 1000);
    }
  }

  // ===== System Methods =====
  clearAllData() {
    if (!confirm("WARNING: This will delete ALL data including orders, users, and inventory. This action cannot be undone. Are you sure?")) {
      return false;
    }
    
    localStorage.removeItem(this.STORAGE_KEY);
    this.initFreshData();
    this.saveData();
    
    this.logAction("CLEAR_ALL_DATA", {});
    return true;
  }

  exportData() {
    const dataStr = JSON.stringify(this.data, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    
    const exportFileDefaultName = `weezgg-backup-${new Date().toISOString().split('T')[0]}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
    
    this.logAction("EXPORT_DATA", {});
    return true;
  }

  importData(jsonData) {
    try {
      const importedData = JSON.parse(jsonData);
      
      // Validate imported data structure
      if (!importedData.admins || !importedData.users || !importedData.items) {
        throw new Error("Invalid data format");
      }
      
      this.data = importedData;
      this.saveData();
      
      this.logAction("IMPORT_DATA", {});
      return true;
    } catch (error) {
      throw new Error("Failed to import data: " + error.message);
    }
  }
}

// Initialize global data store
window.dataStore = new DataStore();

// Cross-tab synchronization
window.addEventListener('storage', (event) => {
  if (event.key === "weezgg_business_data_v3") {
    window.dataStore.loadData();
    if (window.app && window.app.currentUser) {
      window.app.renderCurrentPage();
    }
  }
});

// Listen for custom storage update events
window.addEventListener('storageUpdated', () => {
  if (window.app && window.app.currentUser) {
    window.app.renderCurrentPage();
  }
});
