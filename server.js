const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');

const JWT_SECRET = 'support-ticketing-secret-key';
const adapter = new FileSync('db.json');
const db = low(adapter);

db.defaults({
  users: [
    { id: 1, name: 'Admin', email: 'admin@support.com', password: bcrypt.hashSync('admin123', 8), role: 'admin' },
    { id: 2, name: 'Asha (Agent)', email: 'asha@support.com', password: bcrypt.hashSync('agent123', 8), role: 'agent' },
    { id: 3, name: 'Ravi (Agent)', email: 'ravi@support.com', password: bcrypt.hashSync('agent123', 8), role: 'agent' },
    { id: 4, name: 'Demo Customer', email: 'customer@demo.com', password: bcrypt.hashSync('demo123', 8), role: 'customer' }
  ],
  tickets: [],
  nextTicketId: 1,
  nextAssignIndex: 0
}).write();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Auth ----------
function auth(...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ error: 'No token provided' });
    try {
      const payload = jwt.verify(header.split(' ')[1], JWT_SECRET);
      if (roles.length && !roles.includes(payload.role)) {
        return res.status(403).json({ error: 'Not authorized for this action' });
      }
      req.user = payload;
      next();
    } catch (e) {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.get('users').find({ email }).value();
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = jwt.sign({ id: user.id, name: user.name, role: user.role }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

// ---------- "AI" classification (lightweight keyword-based NLP) ----------
// Stands in for the Python/HuggingFace microservice described in the brief.
// Swap this function's body for a real model call and the rest of the app
// (routing, SLA, dashboards) keeps working unchanged.
const CATEGORY_KEYWORDS = {
  billing: ['invoice', 'payment', 'charge', 'refund', 'bill', 'subscription', 'price', 'card'],
  technical: ['error', 'bug', 'crash', 'not working', 'down', 'broken', 'login', 'password', 'load', 'slow'],
  account: ['account', 'profile', 'email change', 'delete my account', 'access', 'locked'],
};
const URGENT_WORDS = ['urgent', 'asap', 'immediately', 'down', 'crash', 'not working', 'critical', 'lost money'];

function classifyTicket(subject, description) {
  const text = `${subject} ${description}`.toLowerCase();
  let bestCategory = 'general';
  let bestScore = 0;
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    const score = words.reduce((s, w) => s + (text.includes(w) ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; bestCategory = cat; }
  }
  const isUrgent = URGENT_WORDS.some(w => text.includes(w));
  const priority = isUrgent ? 'high' : (bestCategory === 'billing' ? 'medium' : 'low');
  return { category: bestCategory, priority, confidence: bestScore > 0 ? Math.min(0.6 + bestScore * 0.1, 0.97) : 0.4 };
}

const SLA_HOURS = { high: 4, medium: 24, low: 72 };

function nextAgent() {
  const agents = db.get('users').filter({ role: 'agent' }).value();
  const idx = db.get('nextAssignIndex').value() % agents.length;
  db.set('nextAssignIndex', db.get('nextAssignIndex').value() + 1).write();
  return agents[idx];
}

// ---------- Tickets ----------
app.post('/api/tickets', auth('customer', 'admin'), (req, res) => {
  const { subject, description } = req.body;
  if (!subject || !description) return res.status(400).json({ error: 'Subject and description are required' });

  const { category, priority, confidence } = classifyTicket(subject, description);
  const agent = nextAgent();
  const id = db.get('nextTicketId').value();
  const now = new Date();
  const dueAt = new Date(now.getTime() + SLA_HOURS[priority] * 3600 * 1000);

  const ticket = {
    id,
    subject,
    description,
    category,
    priority,
    confidence,
    status: 'open',
    customerId: req.user.id,
    customerName: req.user.name,
    assignedTo: agent ? agent.id : null,
    assignedToName: agent ? agent.name : null,
    createdAt: now.toISOString(),
    dueAt: dueAt.toISOString(),
    resolvedAt: null,
    rating: null,
    log: [{ at: now.toISOString(), note: `Ticket created and auto-routed to ${category} queue (assigned to ${agent ? agent.name : 'unassigned'})` }]
  };
  db.get('tickets').push(ticket).write();
  db.set('nextTicketId', id + 1).write();
  res.json(ticket);
});

app.get('/api/tickets/mine', auth('customer'), (req, res) => {
  res.json(db.get('tickets').filter({ customerId: req.user.id }).sortBy('id').reverse().value());
});

app.get('/api/tickets', auth('agent', 'admin'), (req, res) => {
  let tickets = db.get('tickets');
  if (req.user.role === 'agent' && req.query.mine === 'true') {
    tickets = tickets.filter({ assignedTo: req.user.id });
  }
  res.json(tickets.sortBy('id').reverse().value());
});

app.patch('/api/tickets/:id', auth('agent', 'admin'), (req, res) => {
  const ticket = db.get('tickets').find({ id: Number(req.params.id) });
  if (!ticket.value()) return res.status(404).json({ error: 'Ticket not found' });

  const { status, note } = req.body;
  const now = new Date().toISOString();
  const updates = {};
  if (status) {
    updates.status = status;
    if (status === 'resolved') updates.resolvedAt = now;
  }
  ticket.assign(updates).write();
  if (note || status) {
    db.get('tickets').find({ id: Number(req.params.id) })
      .get('log').push({ at: now, note: note || `Status changed to ${status}` }).write();
  }
  res.json(ticket.value());
});

app.post('/api/tickets/:id/rate', auth('customer'), (req, res) => {
  const { rating } = req.body;
  if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating must be 1-5' });
  const ticket = db.get('tickets').find({ id: Number(req.params.id), customerId: req.user.id });
  if (!ticket.value()) return res.status(404).json({ error: 'Ticket not found' });
  ticket.assign({ rating }).write();
  res.json(ticket.value());
});

// ---------- Analytics ----------
app.get('/api/analytics', auth('agent', 'admin'), (req, res) => {
  const tickets = db.get('tickets').value();
  const total = tickets.length;
  const resolved = tickets.filter(t => t.status === 'resolved');
  const avgResolutionHrs = resolved.length
    ? (resolved.reduce((s, t) => s + (new Date(t.resolvedAt) - new Date(t.createdAt)), 0) / resolved.length / 3600000).toFixed(1)
    : 0;
  const byCategory = {};
  tickets.forEach(t => { byCategory[t.category] = (byCategory[t.category] || 0) + 1; });

  const now = Date.now();
  const slaBreaches = tickets.filter(t => t.status !== 'resolved' && new Date(t.dueAt).getTime() < now).length;

  const rated = tickets.filter(t => t.rating);
  const avgCsat = rated.length ? (rated.reduce((s, t) => s + t.rating, 0) / rated.length).toFixed(1) : 0;

  const agents = db.get('users').filter({ role: 'agent' }).value();
  const agentStats = agents.map(a => {
    const assigned = tickets.filter(t => t.assignedTo === a.id);
    const agentResolved = assigned.filter(t => t.status === 'resolved');
    return {
      name: a.name,
      assigned: assigned.length,
      resolved: agentResolved.length,
      avgResolutionHrs: agentResolved.length
        ? (agentResolved.reduce((s, t) => s + (new Date(t.resolvedAt) - new Date(t.createdAt)), 0) / agentResolved.length / 3600000).toFixed(1)
        : 0
    };
  });

  res.json({ total, openCount: total - resolved.length, resolvedCount: resolved.length, avgResolutionHrs, byCategory, slaBreaches, avgCsat, agentStats });
});

app.listen(4001, () => {
  console.log('Support Ticketing server running: http://localhost:4001');
  console.log('Customer login: customer@demo.com / demo123');
  console.log('Agent login:    asha@support.com / agent123');
});
