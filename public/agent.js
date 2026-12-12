const token = localStorage.getItem('st_token');
const user = JSON.parse(localStorage.getItem('st_user') || 'null');
if (!token || !user || user.role === 'customer') window.location.href = '/index.html';

document.getElementById('userName').textContent = user ? `${user.name} · ${user.role}` : '';

function logout() {
  localStorage.removeItem('st_token');
  localStorage.removeItem('st_user');
  window.location.href = '/index.html';
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}), Authorization: `Bearer ${token}` }
  });
  if (res.status === 401) { logout(); return; }
  return res.json();
}

let currentFilter = 'all';
function setFilter(f, el) {
  currentFilter = f;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  loadTickets();
}

function timeAgo(iso) {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

async function loadKpis() {
  const a = await api('/api/analytics');
  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card"><div class="label">Open tickets</div><div class="value">${a.openCount}</div></div>
    <div class="kpi-card"><div class="label">Resolved</div><div class="value">${a.resolvedCount}</div></div>
    <div class="kpi-card"><div class="label">Avg resolution time</div><div class="value">${a.avgResolutionHrs}h</div></div>
    <div class="kpi-card"><div class="label">SLA breaches</div><div class="value">${a.slaBreaches}</div></div>
  `;
  document.getElementById('agentStats').innerHTML = a.agentStats.map(s => `
    <div class="ticket-row">
      <div class="info">
        <div class="subj">${s.name}</div>
        <div class="meta"><span>${s.assigned} assigned</span><span>${s.resolved} resolved</span><span>avg ${s.avgResolutionHrs}h</span></div>
      </div>
    </div>
  `).join('') + (a.avgCsat > 0 ? `<div class="meta" style="margin-top:8px;">Average CSAT rating: ${a.avgCsat} / 5</div>` : '');
}

async function loadTickets() {
  let tickets = await api('/api/tickets');
  if (currentFilter === 'open') tickets = tickets.filter(t => t.status !== 'resolved');
  if (currentFilter === 'resolved') tickets = tickets.filter(t => t.status === 'resolved');

  const list = document.getElementById('ticketList');
  if (!tickets.length) {
    list.innerHTML = '<div class="empty">No tickets in this view.</div>';
    return;
  }
  list.innerHTML = tickets.map(t => `
    <div class="ticket-row">
      <div class="info">
        <div class="subj">#${t.id} · ${t.subject}</div>
        <div class="meta">
          <span class="badge ${t.priority}">${t.priority}</span>
          <span>${t.category}</span>
          <span>from ${t.customerName}</span>
          <span>assigned: ${t.assignedToName || '—'}</span>
          <span>${timeAgo(t.createdAt)}</span>
          ${t.rating ? `<span>★ ${t.rating}/5</span>` : ''}
        </div>
      </div>
      <select onchange="updateStatus(${t.id}, this.value)">
        <option value="open" ${t.status === 'open' ? 'selected' : ''}>Open</option>
        <option value="in-progress" ${t.status === 'in-progress' ? 'selected' : ''}>In progress</option>
        <option value="resolved" ${t.status === 'resolved' ? 'selected' : ''}>Resolved</option>
      </select>
    </div>
  `).join('');
}

async function updateStatus(id, status) {
  await api(`/api/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
  loadKpis();
  loadTickets();
}

loadKpis();
loadTickets();
setInterval(() => { loadKpis(); loadTickets(); }, 10000);
