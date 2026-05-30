// CONFIGURATION CONSTANTS
const REFILL_PRICE = 35.00;
const NEW_CONTAINER_PRICE = 150.00;

// TODO: PALITAN MO ITO NG PROPYONG CREDENTIALS MULA SA SUPABASE MO!
const SUPABASE_URL = "https://ysejqndxrddqslgknvom.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZWpxbmR4cmRkcXNsZ2tudm9tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAxMTk3OTAsImV4cCI6MjA5NTY5NTc5MH0.bf1jYN-duRQvArNow0M-i9zDMULfRFdpAxov5sg7Koo";

// I-initialize ang koneksyon sa Supabase Database (Gamit ang kakaibang variable name)
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Gagamit tayo ng live cache sa code para sa UI rendering
let localOrders = [];
let localLedger = {};

function switchTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    
    const indexMap = { 'customer-tab': 0, 'rider-tab': 1, 'admin-tab': 2 };
    document.querySelectorAll('.tab-btn')[indexMap[tabId]].classList.add('active');

    // Kapag lumipat ng tab, kumuha ulit ng sariwang data mula sa Database
    fetchDataFromDatabase();
}

// KUMUHA NG DATA MULA SA SUPABASE DATABASE SERVER
async function fetchDataFromDatabase() {
    // 1. Kuhanin ang lahat ng orders
    let { data: orders, error: err1 } = await supabaseClient
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
    
    // 2. Kuhanin ang gallon ledger account balances
    let { data: ledger, error: err2 } = await supabaseClient
        .from('ledger')
        .select('*');

    if (!err1) localOrders = orders || [];
    
    if (!err2 && ledger) {
        localLedger = {};
        ledger.forEach(row => {
            localLedger[row.customer_name] = row.balance;
        });
    }

    // I-refresh ang UI views
    renderApp();
}

// MAGSULAT NG BAGONG ORDER PAPUNTA SA DATABASE (INSERT)
async function handleOrderSubmit(event) {
    event.preventDefault();

    const name = document.getElementById('custName').value.trim();
    const address = document.getElementById('custAddress').value.trim();
    const contact = document.getElementById('custContact').value.trim();
    const orderType = document.getElementById('orderType').value;
    const gallonType = document.getElementById('gallonType').value;
    const qty = parseInt(document.getElementById('orderQty').value) || 1;
    const payment = document.getElementById('paymentMethod').value;
    const returned = parseInt(document.getElementById('returnQty').value) || 0;

    const orderData = {
        id: 'ORD-' + Date.now(),
        customer_name: name,
        address: address,
        contact: contact,
        order_type: orderType,
        gallon_type: gallonType,
        quantity: qty,
        payment_method: payment,
        returned_empties: returned,
        status: 'Pending'
    };

    // Database Insert Command
    const { error } = await supabaseClient
        .from('orders')
        .insert([orderData]);

    if (error) {
        alert("❌ Error connecting to Database: " + error.message);
    } else {
        document.getElementById('orderForm').reset();
        alert("🎉 Order successfully saved into the Cloud Database!");
        await fetchDataFromDatabase();
    }
}

// I-UPDATE ANG ORDER STATUS SA SERVER AT SURYIN ANG UTANG NA CONTAINER
async function markAsDelivered(orderId) {
    const order = localOrders.find(o => o.id === orderId);
    if (!order) return;

    // 1. I-update ang status ng order sa database table
    const { error: orderErr } = await supabaseClient
        .from('orders')
        .update({ status: 'Delivered' })
        .eq('id', orderId);

    if (orderErr) return alert("Database Error: " + orderErr.message);

    // 2. Ledger computation kung "Refill Only"
    if (order.order_type === 'Refill') {
        const balanceChange = order.quantity - order.returned_empties;
        const currentBalance = localLedger[order.customer_name] || 0;
        const newBalance = currentBalance + balanceChange;

        // I-save o i-update sa ledger table ng database (Upsert)
        await supabaseClient
            .from('ledger')
            .upsert({ customer_name: order.customer_name, balance: newBalance });
    }

    await fetchDataFromDatabase();
}

// I-UPDATE ANG STATUS PARA SA CANCELLED ORDER
async function cancelOrder(orderId) {
    if (confirm("Are you sure you want to cancel this order?")) {
        await supabaseClient
            .from('orders')
            .update({ status: 'Cancelled' })
            .eq('id', orderId);
        
        await fetchDataFromDatabase();
    }
}

// BURAHIN ANG BUONG LAMAN NG DATABASE (RESET)
async function resetAllOrders() {
    if (confirm("⚠️ WARNING: This will permanently purge the Cloud Database. Proceed?")) {
        await supabaseClient.from('orders').delete().neq('status', 'complete_garbage_string');
        await supabaseClient.from('ledger').delete().neq('balance', 999999);
        await fetchDataFromDatabase();
    }
}

// MAG-SETTLE NG UTANG SA LEDGER TABLE
async function clearCustomerLedger(customerName) {
    if (confirm(`Settle all container accounts for ${customerName}?`)) {
        await supabaseClient
            .from('ledger')
            .update({ balance: 0 })
            .eq('customer_name', customerName);
        
        await fetchDataFromDatabase();
    }
}

// RENDERING PIPELINES (UI CONTROLLERS)
function renderApp() {
    renderRiderDashboard();
    renderAdminLogistics();
    renderGallonLedger();
    renderFinancialMetrics();
}

function renderRiderDashboard() {
    const container = document.getElementById('riderOrderList');
    const pendingOrders = localOrders.filter(o => o.status === 'Pending');

    if (pendingOrders.length === 0) {
        container.innerHTML = `<p class="no-data">✨ Great job! Database has no pending active entries.</p>`;
        return;
    }

    container.innerHTML = pendingOrders.map(order => `
        <div class="rider-card-item">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
                <strong>📍 ${order.address}</strong>
                <span class="status-badge pending">Active</span>
            </div>
            <p><strong>Client:</strong> ${order.customer_name} (${order.contact})</p>
            <p style="font-size: 0.95rem; color: #0f766e; font-weight: 500;">
                📦 Service: ${order.order_type} (${order.quantity}x ${order.gallon_type})<br>
                💵 Collect via: <span class="status-badge ${order.payment_method.toLowerCase()}">${order.payment_method}</span><br>
                🪹 Expected Empty Pickup: ${order.order_type === 'NewGallon' ? '0' : order.returned_empties}
            </p>
            <button class="btn btn-success" style="margin-top: 0.8rem; padding: 0.5rem;" onclick="markAsDelivered('${order.id}')">
                ✓ Confirm Drop-off
            </button>
        </div>
    `).join('');
}

function renderAdminLogistics() {
    const tbody = document.getElementById('adminOrderTable');
    if (localOrders.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="no-data">No data found in Supabase server.</td></tr>`;
        return;
    }

    tbody.innerHTML = localOrders.map(order => `
        <tr>
            <td><strong>${order.customer_name}</strong><br><small>${order.contact}</small></td>
            <td>${order.address}</td>
            <td>${order.quantity}x ${order.gallon_type} (${order.order_type})</td>
            <td><span class="status-badge ${order.payment_method.toLowerCase()}">${order.payment_method}</span></td>
            <td><span class="status-badge ${order.status.toLowerCase()}">${order.status}</span></td>
            <td>
                ${order.status === 'Pending' ? `<button class="btn-danger-small" onclick="cancelOrder('${order.id}')">Cancel</button>` : '—'}
            </td>
        </tr>
    `).join('');
}

function renderGallonLedger() {
    const tbody = document.getElementById('adminLedgerTable');
    const searchVal = document.getElementById('ledgerSearch').value.toLowerCase();
    const customers = Object.keys(localLedger).filter(name => name.toLowerCase().includes(searchVal));

    if (customers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="no-data">No records on server ledger.</td></tr>`;
        return;
    }

    tbody.innerHTML = customers.map(customer => {
        const balance = localLedger[customer];
        let badgeClass = 'settled';
        let statusText = 'All Clear (0)';

        if (balance > 0) { badgeClass = 'debt'; statusText = `Owes ${balance} Empty(s)`; }
        else if (balance < 0) { badgeClass = 'delivered'; statusText = `Advanced (${Math.abs(balance)})`; }

        return `
            <tr>
                <td><strong>${customer}</strong></td>
                <td><span class="status-badge ${badgeClass}">${statusText}</span></td>
                <td>
                    ${balance !== 0 ? `<button style="padding:2px 6px; font-size:0.75rem;" onclick="clearCustomerLedger('${customer}')">Settle</button>` : '—'}
                </td>
            </tr>
        `;
    }).join('');
}

function renderFinancialMetrics() {
    const deliveredOrders = localOrders.filter(o => o.status === 'Delivered');
    const totalGallons = deliveredOrders.reduce((sum, order) => sum + order.quantity, 0);
    
    const totalRevenue = deliveredOrders.reduce((sum, order) => {
        return sum + (order.order_type === 'NewGallon' 
            ? (order.quantity * (REFILL_PRICE + NEW_CONTAINER_PRICE))
            : (order.quantity * REFILL_PRICE));
    }, 0);

    document.getElementById('metricGallons').innerText = totalGallons;
    document.getElementById('metricRevenue').innerText = '₱' + totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Unang pag-load ng app, humatak agad ng data sa server
window.onload = function() {
    fetchDataFromDatabase();
};