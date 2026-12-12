const token = localStorage.getItem('st_token');
const user = JSON.parse(localStorage.getItem('st_user') || 'null');
if (!token || !user) window.location.href = '/index.html';

document.getElementById('userName').textContent = user ? `${user.name} · customer` : '';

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

async function submitTicket() {
  const subject = document.getElementById('subject').value.trim();
  const description = document.getElementById('description').value.trim();
  if (!subject || !description) return alert('Please fill in both subject and description');
  const ticket = await api('/api/tickets', { method: 'POST', body: JSON.stringify({ subject, description }) });
  if (ticket.error) return alert(ticket.error);
  document.getElementById('subject').value = '';
  document.getElementById('description').value = '';
  loadTickets();
}

function timeAgo(iso) {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

function starRow(ticketId, current) {
  let html = `<div class="stars" data-ticket="${ticketId}">`;
  for (let i = 1; i <= 5; i++) {
    html += `<span class="${current >= i ? 'active' : ''}" onclick="rate(${ticketId}, ${i})">★</span>`;
  }
  html += '</div>';
  return html;
}

async function rate(ticketId, stars) {
  await api(`/api/tickets/${ticketId}/rate`, { method: 'POST', body: JSON.stringify({ rating: stars }) });
  loadTickets();
}

async function loadTickets() {
  const tickets = await api('/api/tickets/mine');
  const list = document.getElementById('ticketList');
  if (!tickets.length) {
    list.innerHTML = '<div class="empty">No tickets yet — raise one above.</div>';
    return;
  }
  list.innerHTML = tickets.map(t => `
    <div class="ticket-row">
      <div class="info">
        <div class="subj">#${t.id} · ${t.subject}</div>
        <div class="meta">
          <span class="badge ${t.priority}">${t.priority}</span>
          <span>${t.category}</span>
          <span class="status-pill ${t.status === 'resolved' ? 'resolved' : ''}">${t.status.replace('-', ' ')}</span>
          <span>assigned to ${t.assignedToName || '—'}</span>
          <span>${timeAgo(t.createdAt)}</span>
        </div>
      </div>
      ${t.status === 'resolved' ? starRow(t.id, t.rating || 0) : ''}
    </div>
  `).join('');
}

loadTickets();
setInterval(loadTickets, 8000);
